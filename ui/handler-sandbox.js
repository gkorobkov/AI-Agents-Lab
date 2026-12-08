// Only the trusted relay runs in the opaque frame. User code runs in its worker.
(() => {
  function relay() {
    addEventListener('message',event=>{
      if(event.source!==parent || !event.ports[0])return;
      const port=event.ports[0];
      const url=URL.createObjectURL(new Blob([event.data.source],{type:'text/javascript'}));
      const worker=new Worker(url);
      worker.onmessage=e=>port.postMessage(e.data);
      worker.onerror=e=>port.postMessage({kind:'error',message:e.message});
      port.onmessage=e=>worker.postMessage(e.data);
      worker.postMessage({start:true,input:event.data.input});
    },{once:true});
  }
  function workerMain(handler) {
    const pending=new Map();let sequence=0;
    function http(url) {
      return new Promise((resolve,reject)=>{
        const id=++sequence;pending.set(id,{resolve,reject});postMessage({kind:'http',id,url});
      });
    }
    const log=value=>postMessage({kind:'log',value});
    onmessage=async({data})=>{
      if(data.start){
        try{postMessage({kind:'done',value:await handler(data.input,http,log)});}
        catch(error){postMessage({kind:'error',message:String(error.message||error)});}
      }else{
        const slot=pending.get(data.id);if(!slot)return;
        pending.delete(data.id);if(data.error)slot.reject(Error(data.error));else slot.resolve(data.value);
      }
    };
  }
  function run(handler,input,ctx,exchange,record) {
    ctx.signal.throwIfAborted();
    const allowed=new Set((handler.urls||[]).map(raw=>{
      const url=new URL(raw);
      if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('Разрешены только полные HTTPS URL без учётных данных.');
      return url.href;
    }));
    return new Promise((resolve,reject)=>{
      const frame=document.createElement('iframe'),channel=new MessageChannel(),controller=new AbortController();
      const signal=AbortSignal.any([ctx.signal,controller.signal]);
      const nonce=crypto.randomUUID().replaceAll('-','');
      frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
      frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'+nonce+'\'; worker-src blob:; connect-src \'none\'"><script nonce="'+nonce+'">('+relay.toString()+')();<\/script>';
      let finished=false,calls=0;
      function finish(error,value) {
        if(finished)return;
        finished=true;ctx.signal.removeEventListener('abort',abort);controller.abort();channel.port1.close();frame.remove();
        if(error)reject(error);else resolve(value);
      }
      const abort=()=>finish(ctx.signal.reason||Error('Остановлено'));
      ctx.signal.addEventListener('abort',abort,{once:true});
      channel.port1.onmessage=async({data})=>{
        if(finished||!data)return;
        if(++calls>CFG_TRACE_LIMIT){finish(Error('Лимит сообщений JavaScript.'));return;}
        switch(data.kind){
          case 'done':finish(null,data.value);break;
          case 'error':finish(Error(String(data.message)));break;
          case 'log':record(ctx,'JavaScript log',data.value);break;
          case 'http':
            try{
              const url=new URL(data.url);
              if(!allowed.has(url.href))throw Error('URL отсутствует в списке разрешённых.');
              const value=await exchange({url:url.href,method:'GET'},{...ctx,signal});
              if(!finished)channel.port1.postMessage({id:data.id,value});
            }catch(error){if(!finished)channel.port1.postMessage({id:data.id,error:error.message});}
            break;
        }
      };
      frame.onload=()=>{
        if(finished)return;
        const source='('+workerMain.toString()+')(async function(input,http,log){\n'+handler.code+'\n});';
        frame.contentWindow.postMessage({source,input},'*',[channel.port2]);
      };
      document.body.append(frame);
    });
  }
  window.HandlerSandbox={run};
})();
