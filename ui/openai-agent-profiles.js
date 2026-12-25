// Agent behavior is independent of the selected OpenAI connection.
(() => {
  const $=id=>document.getElementById(id),copy=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
  if(!openAIFormInitialized)populateOpenAIForm();
  const {baseUrl: _connection, ...fields} = CFG_OPENAI_PARAMETER_FIELDS;
  const keys=[...Object.keys(fields),'tools'];
  const pick=config=>({...Object.fromEntries(keys.map(key=>[key,copy(config[key])])),parameterDefaults:Object.fromEntries(Object.keys(fields).filter(key=>config.parameterDefaults?.[key]!==undefined).map(key=>[key,copy(config.parameterDefaults[key])])),parameterOverrides:Object.fromEntries(Object.keys(fields).filter(key=>config.parameterOverrides?.[key]!==undefined).map(key=>[key,copy(config.parameterOverrides[key])]))});
  let agents=[];
  try{const saved=JSON.parse(localStorage.getItem('ai_openai_agents')||'null');if(Array.isArray(saved))agents=saved.filter(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&item.config); }catch(_){}
  const builtIn = CFG_OPENAI_DEFAULT_AGENT;
  // Recover request fields from provider storage created before agents were separate.
  if (!agents.length) {
    agents = legacyOpenAIProfiles.filter(profile=>allOpenAIProfiles().some(item=>item.id===profile.id))
      .filter(profile=>Object.keys(fields).some(key=>profile[key]!==undefined))
      .map(profile=>({id:'agent_'+profile.id,name:profile.name,providerId:profile.id,
        model:profile.model ?? profile.catalogModel,config:pick(normalizeOpenAIConfig(profile))}));
  }
  if (!agents.some(agent=>agent.id===builtIn.id)) {
    agents.unshift({...copy(builtIn),config:pick(normalizeOpenAIConfig(builtIn.config))});
  }
  let active=localStorage.getItem('ai_openai_active_agent');
  if (!agents.some(item=>item.id===active)) active=builtIn.id;
  const connection=$('openai-settings').querySelector('.openai-credentials');connection.classList.add('connection-panel');
  const grid=connection.querySelector('.openai-credential-row');grid.classList.add('connection-fields');
  grid.querySelector('.openai-provider-field').classList.add('connection-provider');
  $('openai-model').closest('label').classList.add('connection-list');
  const modelRow=document.createElement('div');modelRow.className='connection-resource';
  const connect=document.createElement('button');connect.type='button';connect.className='cfg-btn connection-connect';connect.dataset.i18n='openaiConnect';connect.textContent=t('openaiConnect');connect.onclick=()=>{
    ModelPicker.check($('openai-model'));
    window.OpenAIProviderManager?.refreshLimits();
  };
  const modelHost=$('openai-model').closest('.model-picker');modelHost.before(modelRow);modelRow.append(connect,modelHost);
  const copyIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
  $('openai-profile-clone').innerHTML=copyIcon;
  $('openai-profile-clone').title=t('openaiProviderCopy');
  $('openai-profile-clone').setAttribute('aria-label',t('openaiProviderCopy'));
  const rows=$('openai-agent-rows'), nameInput=$('openai-agent-name'), provider=$('openai-agent-provider');
  const model=$('openai-agent-model'), url=$('openai-agent-url'), nameStatus=$('openai-agent-name-status');
  const defaultProvider = activeOpenAIProviderId() || allOpenAIProfiles()[0]?.id || '';
  const providerProfile = id => allOpenAIProfiles().find(profile=>profile.id===id);
  for (const agent of agents) {
    // Older agents shared the active provider and its model.
    agent.providerId ??= defaultProvider;
    const legacyProvider = legacyOpenAIProfiles.find(profile=>profile.id===agent.providerId);
    agent.model ??= legacyProvider?.model ?? legacyProvider?.catalogModel ?? (agent.providerId===builtIn.providerId ? builtIn.model : '');
    agent.config = pick({...normalizeOpenAIConfig(providerProfile(agent.providerId)), ...agent.config});
    const defaults = agent.id===builtIn.id ? builtIn : agent.defaults ?? agent;
    agent.defaults = {name:defaults.name,providerId:defaults.providerId,model:defaults.model};
    agent.custom ??= Object.fromEntries(Object.keys(agent.defaults).filter(key=>agent[key]!==agent.defaults[key]).map(key=>[key,agent[key]]));
  }
  const activeAgent = () => agents.find(agent=>agent.id===active);
  const tr = toolHttpText;
  const byId = id => agents.find(agent=>agent.id===id);
  const store = () => {
    localStorage.setItem('ai_openai_agents',JSON.stringify(agents));
    localStorage.setItem('ai_openai_active_agent',active);
    refreshChatAgentChoices();
  };
  function requestConfig(draft) {
    const profile = providerProfile(provider.value);
    return {
      ...draft, id:profile?.id, serverProfile:profile?.serverProfile,
      baseUrl:profile?.baseUrl ?? '', apiKey:profile ? OpenAIProviderProfiles.key(profile.id) : '',
      useProxy:profile?.useProxy === true, model:model.value.trim()
    };
  }
  const providerControl = CompactSelect.attach(provider,{label:t('openaiProviderName')});
  let previousProviders, previousRows;
  function syncProviders() {
    const profileId = activeAgent().providerId;
    const profiles = allOpenAIProfiles().map(({id,name})=>[id,name]);
    const current = activeAgent();
    for (const id of new Set([profileId,current.defaults.providerId,current.custom.providerId])) {
      if (id && !profiles.some(([key])=>key===id)) profiles.unshift([id,current.missingName || t('openaiAgentMissingProvider')]);
    }
    const options = JSON.stringify(profiles);
    if (options !== previousProviders) {
      previousProviders = options;
      provider.replaceChildren(...profiles.map(([id,name])=>new Option(name,id)));
    }
    provider.value = profileId;
    providerControl.sync();
    const baseUrl = providerProfile(profileId)?.baseUrl ?? '';
    if (url.textContent !== baseUrl) {
      url.textContent = baseUrl;
      updateComposerDestination();
      updateOpenAIRequestPreview();
    }
    renderInventory();
    for (const update of updates) update();
    ModelPicker.refreshReference($('openai-model'));
    refreshChatAgentChoices();
  }
  function capture() {
    const agent = activeAgent();
    agent.config = pick(readOpenAIForm());
    agent.providerId = provider.value;
    agent.model = model.value.trim();
    store();
  }
  function apply() {
    const agent = activeAgent();
    const config = copy(agent.config);
    const defaults = {...openAIConfig.parameterDefaults};
    const overrides = {...openAIConfig.parameterOverrides};
    for (const key of Object.keys(fields)) { delete defaults[key]; delete overrides[key]; }
    openAIConfig = {...openAIConfig,...config,parameterDefaults:{...defaults,...config.parameterDefaults},parameterOverrides:{...overrides,...config.parameterOverrides}};
    for (const [key,id] of Object.entries(fields)) {
      const field = $(id);
      if (field.type==='checkbox') field.checked=!!config[key];
      else field.value=config[key]??'';
    }
    nameInput.value = agent.name;
    model.value = agent.model;
    renderOpenAITools(config.tools||[]);
    syncProviders();
    syncOpenAIParameterToggles();
  }
  const originalCommit = commitOpenAISettings, originalLoad = loadOpenAIProfile;
  commitOpenAISettings = function() {
    const result = originalCommit();
    capture();
    syncProviders();
    return result;
  };
  loadOpenAIProfile = function(id) {
    capture();
    originalLoad(id);
    apply();
    originalCommit();
    syncProviders();
  };

  function renderInventory() {
    const items = agents.map(agent=>{
      const profile = providerProfile(agent.providerId);
      return [agent.id,agent.name,profile?.baseUrl ?? '',agent.model,profile?.name ?? agent.missingName ?? t('openaiAgentMissingProvider'),InventoryTable.isRemovalPending(rows,agent.id)];
    });
    const state = JSON.stringify([lang,active,items]);
    if (state === previousRows) return;
    previousRows = state;
    InventoryTable.render(rows,items.map(([id,name,baseUrl,modelName,providerName])=>{
      const providerLabel = document.createElement('span');
      providerLabel.title = providerLabel.textContent = providerName;
      return {id,name,active:id===active,select:()=>activate(id),cells:[
        baseUrl || '—', modelName || '—', {className:'agent-inventory-provider',content:providerLabel}
      ],actions:[
        {action:'clone',label:t('openaiAgentCopy'),icon:$('openai-profile-clone').querySelector('svg'),run:()=>createAgent(byId(id))},
        {action:'delete',label:t(id===builtIn.id?'openaiAgentDeleteProtected':'openaiAgentDelete'),icon:$('openai-profile-delete').querySelector('svg'),disabled:id===builtIn.id,run:()=>confirmRemoveAgent(id)}
      ]};
    }));
    fitProviderNames();
  }
  function fitProviderNames() {
    for (const cell of rows.querySelectorAll('.agent-inventory-provider > span')) {
      const name = cell.title;
      cell.textContent = name;
      const letters = Array.from(name);
      if (cell.clientWidth && cell.scrollWidth>cell.clientWidth && letters.length>15) {
        cell.textContent = letters.slice(0,8).join('')+'…'+letters.slice(-6).join('');
      }
    }
  }
  new ResizeObserver(fitProviderNames).observe(rows.closest('.inventory-scroll'));
  function activate(id, saveCurrent = true) {
    if (id===active || !byId(id)) return;
    if (saveCurrent) capture();
    stopToolChain('',true);
    resetOpenAIToolTurn();
    clearTimeout(openAIAutosaveTimer);
    ModelPicker.close(model);
    for (const key of Object.keys(fields)) ParameterToggle.cancelUndo($('openai-default-'+key));
    active = id;
    openAIConversationId = id;
    sessionStorage.setItem('ai_openai_conversation',id);
    apply();
    store();
    originalCommit();
  }
  function uniqueName(base) {
    let candidate = base.slice(0,64), number = 1;
    while (agents.some(agent=>agent.name.toLowerCase()===candidate.toLowerCase())) {
      const suffix = ' '+(++number);
      candidate = base.slice(0,64-suffix.length)+suffix;
    }
    return candidate;
  }
  function createAgent(source) {
    capture();
    const providerId = source?.providerId ?? activeAgent().providerId;
    const agent = {
      id:'agent_'+crypto.randomUUID(),
      name:uniqueName(source ? source.name+tr(' Копия',' Copy') : CFG_OPENAI_AGENT_NAME),
      providerId,model:source ? source.model : providerId===builtIn.providerId ? builtIn.model : '',
      config:source ? copy(source.config) : pick(normalizeOpenAIConfig(CFG_OPENAI_PROVIDERS[0]))
    };
    if (source?.missingName) agent.missingName = source.missingName;
    agent.defaults = {name:agent.name,providerId:agent.providerId,model:agent.model};
    agent.custom = {};
    agents.push(agent);
    activate(agent.id,false);
    nameInput.focus();
    nameInput.select();
  }
  $('agent-export').onclick = () => {
    try {
      capture();
      const agent = activeAgent();
      const providerName = providerProfile(agent.providerId)?.name || agent.missingName || t('openaiAgentMissingProvider');
      const data = AgentJSON.serialize(agent.name,providerName,requestConfig(readOpenAIForm()));
      AgentJSON.parse(data);
      const json = JSON.stringify(data,null,2);
      const blob = new Blob([json],{type:'application/json'});
      if (blob.size > CFG_AGENT_FILE_MAX_BYTES) throw new Error(tr('Файл агента слишком большой.','Agent file too large.'));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = agent.name.replace(/[^\p{L}\p{N}_. -]/gu,'_')+'.agent.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    } catch (error) { showPopup(error.message,{type:'warn'}); }
  };
  $('agent-import').onclick = () => $('agent-file').click();
  $('agent-file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > CFG_AGENT_FILE_MAX_BYTES) throw new Error(tr('Файл агента слишком большой.','Agent file too large.'));
      const data = AgentJSON.parse(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
      const targets = data.config.tools.filter(tool=>tool.http?.url || tool.mcp || tool.adapter);
      if (targets.length && !await AppDialog.ask(tr('В файле есть подключения инструментов. Импортируйте только доверенный файл. Продолжить?', 'This file contains tool connections. Import only trusted files. Continue?')+'\n'+targets.map(x=>x.name+' · '+(x.http?.url||x.adapter||'MCP')).join('\n'))) return;
      const profile = allOpenAIProfiles().find(p=>p.name===data.provider);
      const providerId = profile?.id ?? 'missing_'+crypto.randomUUID();
      const name = uniqueName(data.name);
      const agent = {id:'agent_'+crypto.randomUUID(),name,providerId,model:data.model,config:pick(data.config),
        defaults:{name,providerId,model:data.model},custom:{}};
      if (!profile) agent.missingName = data.provider;
      capture();
      const previous = active;
      agents.push(agent);
      try {
        activate(agent.id,false);
      } catch (error) {
        agents.pop();
        activate(previous,false);
        throw error;
      }
      appWorkspace.highlightField(profile ? 'openai-agent-name' : 'openai-agent-provider',{error:!profile});
      showPopup(tr('Импортирован агент ','Imported agent ')+name);
    } catch (error) { showPopup(error instanceof SyntaxError ? tr('Некорректный JSON.','Invalid JSON.') : error.message,{type:'warn'}); }
  };
  function confirmRemoveAgent(id) {
    const agent = byId(id);
    if (id===builtIn.id || !agent) return;
    InventoryTable.requestRemoval(rows,{
      id,name:agent.name,language:()=>lang,icon:$('openai-profile-delete').querySelector('svg'),
      title:tr('Удалить агента «','Delete agent “')+agent.name+tr('»?','”?'),
      message:tr('Настройки этого агента будут удалены из браузера.','This agent’s settings will be removed from the browser.'),
      run:()=>{
        agents = agents.filter(item=>item.id!==id);
        if (active===id) activate(agents[0].id,false);
        else store();
      },
      onChange:renderInventory,feedback:toast
    });
  }

  $('openai-agent-add').onclick = () => createAgent();
  function remember(key,value) {
    const agent = activeAgent();
    if (value!==agent.defaults[key]) agent.custom[key] = value;
  }
  nameInput.addEventListener('change',()=>{
    const agent = activeAgent(), name = nameInput.value.trim();
    if (!name || agents.some(item=>item!==agent && item.name.toLowerCase()===name.toLowerCase())) {
      nameInput.value = agent.name;
      nameStatus.textContent = t('openaiAgentNameInvalid');
      return;
    }
    nameStatus.textContent = '';
    agent.name = name;
    remember('name',name);
    store();
    renderInventory();
    updateComposerDestination();
    for (const update of updates) update();
  });
  nameInput.addEventListener('keydown',event=>{
    if (event.key==='Escape') nameInput.value=activeAgent().name;
    if (event.key==='Escape' || event.key==='Enter') { event.preventDefault(); nameInput.blur(); }
  });
  provider.addEventListener('change',()=>{
    if (provider.value===activeAgent().providerId) return;
    remember('providerId',provider.value);
    if (providerProfile(activeAgent().providerId) || !activeAgent().missingName) model.value = provider.value===activeAgent().defaults.providerId ? activeAgent().defaults.model : '';
    capture();
    syncProviders();
    originalCommit();
  });
  model.addEventListener('change',()=>{
    remember('model',model.value.trim());
    commitOpenAISettings();
  });
  const updates = [
    ['name',nameInput,'openai-agent-name-label','openaiAgentSingular'],
    ['providerId',provider,'openai-agent-provider-label','openaiProviderName'],
    ['model',model,'openai-agent-model-label','openaiModel']
  ].map(([key,field,caption,label])=>ProviderPanel.fieldToggle($(caption),{
    state:()=>{
      const agent=activeAgent();
      return {defaultValue:agent.defaults[key],customValue:agent.custom[key],value:agent[key],scope:agent.id,visible:key!=='name'||agent.id===builtIn.id};
    },
    apply:mode=>{
      const agent=activeAgent();
      const previous = agent[key], custom = agent.custom[key], previousModel = agent.model;
      field.value = mode==='custom' ? custom : agent.defaults[key];
      field.dispatchEvent(new Event('change',{bubbles:true}));
      if (mode!=='remove' || agent[key]!==agent.defaults[key]) return;
      const resetModel = agent.model;
      delete agent.custom[key];
      store();
      for (const update of updates) update();
      return ()=>{
        if (activeAgent()!==agent || agent[key]!==agent.defaults[key] || agent.custom[key]!==undefined) return;
        if (key==='name' && agents.some(item=>item!==agent && item.name.toLowerCase()===previous.toLowerCase())) {
          nameStatus.textContent = t('openaiAgentNameInvalid');
          return;
        }
        agent[key] = previous;
        agent.custom[key] = custom;
        if (key==='providerId' && agent.model===resetModel) agent.model = previousModel;
        nameInput.value = agent.name;
        model.value = agent.model;
        syncProviders();
        store();
        originalCommit();
      };
    },
    label:()=>t(label),language:()=>lang
  }));
  ModelPicker.attach(model,{
    language:()=>lang, timeout:CFG_REQUEST_TIMEOUT_MS, sources:[provider],
    connection:()=>{
      const config=requestConfig(readOpenAIForm());
      if (!config.apiKey && !isServerOpenAIProfile(config)) throw new Error(t('openaiMissingKey'));
      return {id:config.id,baseUrl:config.baseUrl,headers:openAIRequestHeaders(config),useProxy:config.useProxy};
    },
    onRequest:entry=>window.OpenAIProviderManager?.beginLog(entry)
  });
  window.OpenAIAgents = {requestConfig,syncProviders,activate,get active(){return active;},get activeProvider(){return activeAgent().providerId;},get activeModel(){return activeAgent().model;},get activeName(){return activeAgent().name;},get profiles(){return copy(agents);}};
  apply();
  store();
  localStorage.removeItem('ai_openai_config');
  legacyOpenAIProfiles.length = 0;
  originalCommit();
})();
