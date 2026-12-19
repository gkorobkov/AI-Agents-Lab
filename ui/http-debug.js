// Shared HTTP request/response presentation for chat, logs and tools.
(() => {
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const credentialName=name=>/^(?:authorization|proxyauthorization|cookie|setcookie|(?:x|openai|qdrant)?apikey|(?:x)?(?:access|refresh|id|auth|bearer|session|csrf|xsrf|authenticity)?token|(?:client|apikey)?secret|password|passwd|privatekey|sessionid|xproxytargeturl)$/i.test(name.replace(/[-_]/g,''));
  // Only Chat Completions probability entries use token as generated text.
  function probabilityEntries(body) {
    const entries = new WeakSet();
    const add = item => {
      if (typeof item?.token === 'string' && Number.isFinite(item.logprob)) entries.add(item);
    };
    if (Array.isArray(body?.choices)) for (const choice of body.choices) {
      const content = choice?.logprobs?.content;
      if (!Array.isArray(content)) continue;
      for (const item of content) {
        add(item);
        if (Array.isArray(item?.top_logprobs)) item.top_logprobs.forEach(add);
      }
    }
    return entries;
  }
  const clean=(value,entries)=>{
    if(Array.isArray(value))return value.map(item=>clean(item,entries));
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,credentialName(k) && !(k==='token' && entries?.has(value))?'[REDACTED]':clean(v,entries)]));
    return typeof value==='string'?value.replace(/([?&])([^=&#\s]+)=([^&#\s]*)/g,(part,separator,key)=>{
      let name=key;
      try{name=decodeURIComponent(name);}catch(_){}
      return credentialName(name)?separator+key+'=[REDACTED]':part;
    }):value;
  };
  const text=value=>typeof value==='string'?value:JSON.stringify(value,null,2);
  function section({kind,request={},response={},data,language=()=> 'ru',showChatSessionId=false}){
    const ru=language()==='ru',root=el('details',null,'http-debug-section');root.dataset.section=kind;root.open=true;
    const heading=el('summary',null,'http-debug-heading'),caption=el('span',null,'http-debug-caption'),copy=el('button','⧉','http-debug-copy');
    if(kind==='request'){
      const url=clean(request.endpoint||request.url)||'—';
      const address=el('strong',url,'http-debug-url');address.title=url;
      caption.append(el('strong',request.method?.toUpperCase()||'—'),address);
    } else caption.textContent='Response';
    copy.type='button';copy.title=ru?'Копировать':'Copy';copy.setAttribute('aria-label',copy.title+' '+(kind==='request'?(ru?'запрос':'request'):'Response'));
    heading.append(caption,copy);root.append(heading);
    const pair=(host,key,value)=>{if(value==null||value==='')return;const row=el('div',null,'debug-summary-field');row.append(el('span',key+': ','debug-field-name'),el('span',String(value),'debug-field-value'));host.append(row);};
    const headers=clean(kind==='request'?request.headers||{}:response.headers||{});
    const headerToggle=el('button',ru?'HTTP-заголовки '+(kind==='request'?'запроса':'ответа'):'HTTP '+kind+' headers','debug-response-headers-toggle');headerToggle.type='button';headerToggle.setAttribute('aria-expanded','false');
    const headerBlock=el('div',null,'debug-response-headers');headerBlock.hidden=true;
    for(const [key,value] of Object.entries(headers))pair(headerBlock,key,value);
    if(!headerBlock.childElementCount)headerBlock.append(el('span',ru?'Нет доступных заголовков.':'No exposed headers.'));
    headerToggle.onclick=event=>{event.preventDefault();event.stopPropagation();headerBlock.hidden=!headerBlock.hidden;headerToggle.setAttribute('aria-expanded',String(!headerBlock.hidden));};heading.insertBefore(headerToggle,copy);root.append(headerBlock);
    let body=kind==='request'?(request.body??request.body_text):data;
    if(typeof body==='string'&&/^\s*[{\[]/.test(body)){
      try{body=JSON.parse(body);}catch(_){}
    }
    const hasBody=kind==='response'?body!==undefined&&body!=='':!['GET','HEAD'].includes(String(request.method).toUpperCase())&&body!=null;
    const safeBody=hasBody?clean(body??null,kind==='response'?probabilityEntries(body):undefined):null;
    if(hasBody&&kind==='request'&&showChatSessionId&&typeof body?.sessionId==='string'&&Object.hasOwn(body,'sessionId')){
      safeBody.sessionId=body.sessionId;
    }
    const content=hasBody?text(safeBody):'';
    if(hasBody){const pre=el('pre');root.append(pre);JsonViewer.create({pre,heading,before:copy,language}).update(content);}
    else if(kind==='response')root.append(el('p','N/A','http-debug-unavailable'));
    copy.onclick=event=>{event.preventDefault();event.stopPropagation();navigator.clipboard.writeText((kind==='request'?[request.method,clean(request.endpoint||request.url)].filter(Boolean).join(' ')+'\n':'')+text(headers)+(hasBody?'\n'+content:'')).catch(()=>{});};
    return root;
  }
  function record(entry,language=()=> 'ru',{open=true,showChatSessionId=false}={}){
    const ru=language()==='ru',root=el('details',null,'http-debug-record');
    const summary=el('summary',null,'http-debug-record-heading');
    const status=el('span',entry.status??(ru?'Ожидание':'Pending'),'http-debug-record-status');
    if(entry.clientIssue){
      const warning=el('span','⚠','http-debug-record-warning');
      warning.title=entry.clientIssue;warning.setAttribute('aria-label',entry.clientIssue);
      status.append(' ',warning);
    }
    const url=clean(entry.request.url||entry.request.endpoint)||'—';
    const address=el('span',url,'http-debug-record-url');
    address.title=url;
    try {
      const absolute=new URL(url);
      if (['http:','https:'].includes(absolute.protocol) && !absolute.username && !absolute.password) {
        const link=el('a',url);
        link.href=absolute.href;link.target='_blank';link.rel='noopener noreferrer';
        address.replaceChildren(link);
      }
    } catch (_) {}
    if(entry.action){
      const characters=Array.from(entry.action.short||entry.action.label||'');
      const action=el('span',characters.length>8?characters.slice(0,7).join('')+'…':characters.join(''),'http-debug-record-action');
      action.title=entry.action.label;
      summary.append(action);
    }
    summary.append(el('strong',entry.request.method?.toUpperCase()||'—'),address,status);
    if(entry.ms!=null)summary.append(el('span',entry.ms+' ms','http-debug-record-duration'));
    const started=new Date(entry.startedAt??NaN);
    if (!Number.isNaN(started.valueOf())) {
      const locale=ru?'ru-RU':'en-GB';
      const stamp=el('time',null,'http-debug-record-time');
      stamp.append(el('span',started.toLocaleDateString(locale)+' ','http-debug-record-date'),started.toLocaleTimeString(locale));
      stamp.dateTime=started.toISOString();stamp.title=started.toLocaleString(locale);
      summary.append(stamp);
    }
    root.append(summary);
    function mountDetails() {
      if (root.children.length>1) return;
      const exchange=el('div',null,'http-debug-exchange');
      exchange.append(section({kind:'request',request:entry.request,language,showChatSessionId}));
      if(entry.response)exchange.append(section({kind:'response',response:entry.response,data:entry.response.body,language}));
      if(entry.clientIssue)exchange.append(el('p',(ru?'Проверка приложения · ':'Application validation · ')+entry.clientIssue,'http-debug-client-issue'));
      root.append(exchange);
    }
    root.open=open;
    if (open) mountDetails();
    else root.addEventListener('toggle',()=>{if(root.open)mountDetails();});
    return root;
  }
  function attachLog(trigger,{anchor,entries,language=()=> 'ru',initialFilter=()=>''}){
    let host,list,filter,clear;
    const open=()=>Boolean(host?.isConnected && trigger.getAttribute('aria-expanded')==='true');
    const expanded=new Set();
    const tr=(ru,en)=>language()==='ru'?ru:en;
    function refresh(){
      if(!open()) return;
      clear.disabled = !filter.value;
      const scoped=entries(),query=filter.value.trim().toLowerCase();
      const visible=scoped.filter(entry=>String(clean(entry.request.url||entry.request.endpoint)||'').toLowerCase().includes(query));
      for(const entry of expanded) if(!scoped.includes(entry)) expanded.delete(entry);
      list.replaceChildren(...visible.map(entry=>{
        const row=record(entry,language,{open:expanded.has(entry)});
        row.addEventListener('toggle',()=>{
          if(!row.isConnected) return;
          if(row.open)expanded.add(entry);else expanded.delete(entry);
        });
        return row;
      }));
      if(!visible.length) list.append(el('p',scoped.length
        ?tr('Запросы с таким URL не найдены.','No requests match this URL.')
        :tr('Запросов пока нет.','No requests yet.'),'hint'));
    }
    function reset(){
      expanded.clear();
      if(open()) {filter.value='';refresh();}
    }
    function button(label,className,icon,action){
      const control=el('button',null,'cfg-btn '+className);control.type='button';
      control.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icon+'</svg>';
      control.title=label;control.setAttribute('aria-label',label);control.onclick=action;
      return control;
    }
    trigger.classList.add('http-debug-log-link');
    trigger.setAttribute('aria-label',tr('Журнал запросов','Request log'));
    FieldHelp.attach(trigger,()=>{
      expanded.clear();
      host=el('div',null,'http-debug-log');
      const heading=el('div',null,'http-debug-log-heading');
      const label=el('label',null,'http-debug-filter');
      label.append(el('span','View logs','http-debug-log-caption'));
      filter=el('input',null,'api-input');filter.type='search';filter.placeholder=tr('Фильтр по URL','Filter by URL');
      filter.setAttribute('aria-label',filter.placeholder);filter.value=initialFilter();
      filter.addEventListener('input',refresh);
      label.append(filter);
      clear=button(tr('Очистить фильтр URL','Clear URL filter'),'http-debug-log-clear','<circle cx="12" cy="12" r="8"/><path d="m9.5 9.5 5 5m0-5-5 5"/>',()=>{
        filter.value='';refresh();filter.focus();
      });
      const close=button(tr('Закрыть журнал','Close log'),'http-debug-log-close','<path d="m6 6 12 12M18 6 6 18"/>',()=>{
        FieldHelp.hide();trigger.focus({preventScroll:true});
      });
      list=el('div',null,'http-debug-log-list');
      heading.append(label,clear,close);host.append(heading,list);
      queueMicrotask(refresh);
      return host;
    },anchor,{openOnHover:false,persistOnScroll:true});
    return {refresh,reset,open};
  }
  window.HttpDebug={record,clean,attachLog,probabilityEntries};
})();
