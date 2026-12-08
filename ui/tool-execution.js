(() => {
  function handlerOf(tool) {
    return tool.handler || (tool.mcp ? {type:'mcp'} : {type:tool.http?.url?'http':'manual'});
  }
  function context(signal,rootAgent) {
    const trace=[];
    return {signal:AbortSignal.any([signal,AbortSignal.timeout(CFG_HANDLER_TIMEOUT_MS)]),path:rootAgent?[rootAgent]:[],budget:{steps:0},trace};
  }
  function record(ctx,kind,data) {
    ctx.trace.push({time:new Date().toISOString(),path:[...ctx.path],kind,data:safeRequestLogValue(data)});
  }
  async function exchange(request,ctx,proxy=false) {
    record(ctx,'HTTP Request',request);
    const response=await LocalProxyTransport.fetch(request.url,{method:request.method,headers:request.headers,body:request.body,credentials:'omit',redirect:'error',signal:ctx.signal},proxy);
    const text=await response.text();
    let body=text;
    try{body=JSON.parse(text);}catch(_){}
    record(ctx,'HTTP Response',{status:response.status,headers:Object.fromEntries(response.headers),body});
    if(!response.ok)throw Error('HTTP '+response.status);
    return body;
  }
  async function execute(tool,input,ctx) {
    ctx.signal.throwIfAborted();
    if(++ctx.budget.steps>CFG_AGENT_MAX_STEPS)throw Error('Превышен лимит шагов.');
    const handler=handlerOf(tool),start=performance.now();
    record(ctx,'Input',{tool:tool.name,handler:handler.type,input});
    try {
      createMcpRuntime().validate(JSON.parse(tool.parameters),input);
      let value;
      switch(handler.type) {
        case 'http': {
          if(tool.adapter==='gdelt'){value=await GdeltTool.execute(tool,input,{signal:ctx.signal});break;}
          const request=ToolLibrary.buildRequest(tool,input);
          value=await exchange(ToolLibrary.authorizeRequest(request,tool.http),ctx,tool.http.useProxy);
          break;
        }
        case 'manual': {
          value=window.prompt('Manual Response · '+tool.name);
          if(value===null)throw Error('Ввод отменён.');
          break;
        }
        case 'webhook': {
          const url=new URL(handler.target);
          if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Проверьте URL Webhook.');
          value=await exchange({url:url.href,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)},ctx);
          break;
        }
        case 'mcp': {
          const [id,name]=String(handler.target||'').split('/').map(s=>s.trim());
          const server=tool.mcp?.server || McpLibrary.list().find(s=>s.id===id);
          if(!server)throw Error('MCP server ID не найден.');
          const client=new McpClient(server);
          try{value=await client.call(tool.mcp?.toolName||name,input,ctx.signal);}finally{await client.close();}
          if(value.isError)throw Error(value.content?.[0]?.text||'MCP error');
          break;
        }
        case 'rag': {
          const frame=document.querySelector('[data-panel="rag"] iframe');
          if(!frame?.contentWindow.RagWorkbench)throw Error('Откройте RAG и настройте поиск.');
          value=await frame.contentWindow.RagWorkbench.retrieve(handler.target,input,ctx.signal);break;
        }
        case 'javascript':value=await HandlerSandbox.run(handler,input,ctx,exchange,record);break;
        case 'agent':value=await ToolExecution.agent(handler.target,input,ctx);break;
        default:throw Error('Неизвестный handler.');
      }
      ctx.signal.throwIfAborted();
      record(ctx,'Handler Output',value);
      const result=typeof value==='string'?value:JSON.stringify(value??null);
      record(ctx,'Tool Result',{result,elapsedMs:Math.round(performance.now()-start)});
      return result;
    } catch(error){record(ctx,'Error',{message:error.message,elapsedMs:Math.round(performance.now()-start)});throw error;}
  }
  function attach(row,input,call,turn,tool) {
    const box=document.createElement('div');box.className='tool-http-runner';
    const run=document.createElement('button'),stop=document.createElement('button'),status=document.createElement('span');
    run.className=stop.className='cfg-btn'; run.textContent='Выполнить · '+handlerOf(tool).type;stop.textContent='Остановить';stop.hidden=true;
    run.onclick=async()=>{
      if(pendingOpenAIToolTurn!==turn||run.disabled)return;
      const controller=new AbortController(),ctx=context(controller.signal,OpenAIAgents.active);
      turn.controllers.add(controller);run.disabled=true;stop.hidden=false;status.textContent='';
      turn.results.delete(call.id);syncToolReturnButtons(turn);
      stop.onclick=()=>controller.abort();
      try{
        const result=await execute(tool,JSON.parse(call.function.arguments||'{}'),ctx);
        if(pendingOpenAIToolTurn===turn){input.value=result;input.dispatchEvent(new Event('input',{bubbles:true}));}
      }catch(error){status.textContent=safeRequestLogValue(error.message);if(toolChain.active)stopToolChain(status.textContent);}
      finally{turn.controllers.delete(controller);stop.hidden=true;run.disabled=false;window.AgentTrace?.publish(ctx.trace);}
    };
    box.append(run,stop,status);row.append(box);
  }
  window.ToolExecution={execute,context,record,exchange,attach};
})();
