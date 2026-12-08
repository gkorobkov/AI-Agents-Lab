(() => {
  const element = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function button(text, action) {
    const item = element('button', text, 'cfg-btn');
    item.type = 'button';
    item.onclick = action;
    return item;
  }
  function host(id) {
    const node = element('div', undefined, 'management-panel');
    document.querySelector('[data-panel="'+id+'"] .workspace-panel-content').append(node);
    return node;
  }
  function table(parent, headings) {
    const view = element('table'), head = view.createTHead().insertRow();
    headings.forEach(label => head.append(element('th', label)));
    parent.append(view);
    return view.createTBody();
  }
  function cells(body, values) {
    const row = body.insertRow();
    for (const value of values) {
      const cell = row.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    }
  }
  const providers = host('providers');
  const list = table(providers, ['Provider', 'Base URL', 'Proxy']);
  const form = element('form', undefined, 'connection-panel');
  const grid = element('div', undefined, 'settings-field-grid');
  function field(caption, type) {
    const label = element('label', caption, 'api-field');
    const input = element('input', undefined, 'api-input');
    input.type = type; label.append(input); grid.append(label);
    return input;
  }
  const name = field('Название', 'text'), url = field('Base URL', 'url');
  const key = field('API Key', 'password'), proxy = field('Proxy', 'checkbox');
  name.required = url.required = true;
  const status = element('div'); status.setAttribute('role','status');
  let selected = OpenAIProviderProfiles.active();
  function edit(id) {
    selected = id;
    const profile = allOpenAIProfiles().find(item => item.id === id);
    name.value = profile?.name || ''; url.value = profile?.baseUrl || '';
    key.value = providerApiKey(id); proxy.checked = !!profile?.useProxy;
    remove.disabled = !id || !OpenAIProviderProfiles.canDelete(id);
    status.textContent = '';
    form.dispatchEvent(new Event('providerchange'));
  }
  function refreshProviders() {
    list.replaceChildren();
    allOpenAIProfiles().forEach(p => cells(list,[button(p.name,()=>edit(p.id)),p.baseUrl,p.useProxy?'✓':'—']));
  }
  const save = element('button','Сохранить','cfg-btn');
  const remove = button('🗑 Удалить', () => {
    if (!selected || !confirm('Удалить провайдера «'+name.value+'»?')) return;
    OpenAIProviderProfiles.change(selected,'delete');
    refreshProviders(); edit(OpenAIProviderProfiles.active());
  });
  form.onsubmit = event => {
    event.preventDefault();
    try {
      const next = new URL(url.value);
      if (!['https:','http:'].includes(next.protocol) || next.username || next.password || next.search || next.hash) throw Error('Проверьте Base URL.');
      const values = {name:name.value.trim(),baseUrl:next.href.replace(/\/$/,''),useProxy:proxy.checked};
      if (!selected) {
        if (allOpenAIProfiles().length >= 15 || !values.name || allOpenAIProfiles().some(p=>p.name.toLowerCase()===values.name.toLowerCase())) throw Error('Проверьте имя и количество провайдеров.');
        selected='profile_'+crypto.randomUUID();
        openAIProfiles.push({...values,id:selected});
      }
      OpenAIProviderProfiles.change(selected,'update',values);
      OpenAIProviderProfiles.setKey(key.value,selected);
      refreshProviders(); edit(selected); status.textContent='Сохранено';
    } catch (error) {status.textContent=error.message;}
  };
  form.append(grid,save,button('+ Добавить',()=>{edit('');name.focus();}),remove,status);
  providers.append(form);
  const limits = element('details'), summary = element('summary','API Limits · NeuralDeep');
  const raw = element('pre'), result = element('div'); result.setAttribute('role','status');
  let pendingLimits;
  const fetchLimits = button('Получить лимиты', async () => {
    pendingLimits?.abort();
    const controller = new AbortController();
    pendingLimits = controller; raw.replaceChildren(); result.textContent='Загрузка…';
    try {
      const endpoint = new URL('/v1/limits',url.value);
      if (endpoint.origin !== new URL(CFG_OPENAI_PROVIDERS.find(p=>p.id==='profile_neuraldeep').baseUrl).origin) throw Error('Выберите NeuralDeep.');
      const response = await LocalProxyTransport.fetch(endpoint.href,{method:'GET',headers:{Authorization:'Bearer '+providerApiKey(selected)},credentials:'omit',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])},proxy.checked);
      const data = await response.json();
      if (controller.signal.aborted) return;
      JsonViewer.renderTree(raw,JSON.stringify(safeRequestLogValue(data)));
      result.textContent='HTTP '+response.status;
    } catch (error) {if (!controller.signal.aborted) result.textContent=error.message;}
  });
  form.addEventListener('providerchange',()=>{
    pendingLimits?.abort(); raw.replaceChildren(); result.textContent='';
    limits.hidden = url.value.replace(/\/$/,'') !== CFG_OPENAI_PROVIDERS.find(p=>p.id==='profile_neuraldeep').baseUrl;
  });
  limits.append(summary,fetchLimits,result,raw); providers.append(limits);
  refreshProviders(); edit(selected);
  document.addEventListener('app:pagechange',refreshProviders);
  const agents = host('agents');
  const agentList = table(agents,['AI Agent','Provider','Model','Tools','MCP','RAG','Дочерние агенты','History','Structured Output']);
  function editAgent(id) {
    OpenAIAgents.activate(id); appWorkspace.openSettings('openai');
    document.getElementById('openai-agent-panel').scrollIntoView({block:'nearest'});
  }
  function refreshAgents() {
    agentList.replaceChildren();
    for (const agent of OpenAIAgents.profiles) {
      const config = agent.config, tools = config.toolsEnabled ? config.tools || [] : [];
      const flags = [tools.length,tools.some(t=>t.mcp || t.handler?.type==='mcp'),tools.some(t=>t.handler?.type==='rag'),tools.some(t=>t.handler?.type==='agent'),config.includeContext,config.structuredOutput];
      cells(agentList,[button(agent.name,()=>editAgent(agent.id)),allOpenAIProfiles().find(p=>p.id===agent.providerId)?.name,config.model,...flags.map(value=>value?'✓':'—')]);
    }
  }
  agents.append(button('+ Добавить агента',()=>{editAgent(OpenAIAgents.active);document.querySelector('#openai-agent-panel [title="Добавить агента"]').click();}));
  document.addEventListener('app:pagechange',refreshAgents);
  window.addEventListener('agentchange',refreshAgents);
  refreshAgents();
  const destination = element('select',undefined,'api-input');
  destination.id='chat-destination'; destination.setAttribute('aria-label','AI Agent / Webhook');
  document.getElementById('header-transport-toggle').after(destination);
  function refreshDestinations(){
    const group = label => {const node=element('optgroup');node.label=label;destination.append(node);return node;};
    destination.replaceChildren();
    const ai=group('AI Agents'),hooks=group('Webhooks');
    for(const agent of OpenAIAgents.profiles){
      const provider=allOpenAIProfiles().find(p=>p.id===agent.providerId);
      ai.append(new Option([agent.name,provider?.name,agent.config.model].filter(Boolean).join(' · '),'agent/'+agent.id));
    }
    const current=webhookHistory.find(entry=>entry.url===webhookUrl);
    if(!current)hooks.append(new Option(webhookUrl||'Настроить Webhook','webhook'));
    for(const entry of webhookHistory)hooks.append(new Option(entry.method.toUpperCase()+' · '+entry.name,'hook/'+entry.id));
    group('Лаборатория').append(new Option('Stub','demo'));
    destination.value=transportMode==='openai'?'agent/'+OpenAIAgents.active:transportMode==='demo'?'demo':current?'hook/'+current.id:'webhook';
  }
  destination.onchange=()=>{
    const [kind,id]=destination.value.split('/');
    if(kind==='agent'){setTransport('openai');OpenAIAgents.activate(id);}
    else if(kind==='demo')setTransport('demo');
    else {setTransport('webhook');if(id)selectHistoryUrl(webhookHistory.find(entry=>entry.id===id));else if(!webhookUrl)appWorkspace.openSettings('webhook');}
    refreshDestinations();
  };
  window.addEventListener('agentchange',refreshDestinations);
  window.addEventListener('destinationchange',refreshDestinations);
  refreshDestinations();
  window.ProviderManager={open(id){appWorkspace.open('providers');edit(id || OpenAIProviderProfiles.active());}};
})();
