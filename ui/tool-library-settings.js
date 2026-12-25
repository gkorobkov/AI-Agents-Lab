(() => {
  const text = (ru,en) => lang === 'ru' ? ru : en;
  const clone = value => JSON.parse(JSON.stringify(value));
  function refreshPicker() {
    const select = document.getElementById('tool-library-select'), previous = select.value;
    select.replaceChildren();
    ToolLibrary.list().forEach(record => { const option = document.createElement('option'); option.value=record.id; option.textContent=record.title; select.append(option); });
    if ([...select.options].some(option => option.value === previous)) select.value=previous;
  }
  window.addLibraryTool = id => {
    if (localStorage.getItem('n8n_consent') !== '1') return false;
    try {
      appWorkspace.openSettings('openai');
      if (isReadonlyOpenAIPreset()) cloneOpenAIProfile();
      const tool = ToolLibrary.snapshot(id), tools = readOpenAIForm().tools;
      // Keep existing definitions intact; a second copy gets a unique model name.
      const originalName = tool.name;
      let suffix=2;
      while (tools.some(item => item.name === tool.name)) tool.name=originalName.slice(0,58)+'_'+suffix++;
      tools.push(tool); document.getElementById('openai-tools-enabled').checked=true;
      renderOpenAITools(tools); onOpenAIToolDraftChange(); commitOpenAISettings();
      document.getElementById('openai-tool-builder').open=true;
      const row=document.querySelector('.tool-definition:last-child'); row.open=true;
      row.scrollIntoView({block:'nearest'});
      refreshPicker();
      toast(text('Инструмент подключён: ','Tool connected: ')+tool.name);
      return true;
    } catch(error) { toast(ToolLibrary.redact(error.message)); return false; }
  };
  window.testLibraryTool = async (id, prompt, onRequest) => {
    const tool = ToolLibrary.snapshot(id), config = activeOpenAIRequestConfig();
    if (!config.baseUrl || !config.model || (!isServerOpenAIProfile(config) && !config.apiKey)) throw new Error(text('Заполните настройки LLM: адрес, LLM модель и ключ доступа.', 'Set the LLM endpoint, model and API key.'));
    const requestConfig = {...config, systemPrompt:'', toolsEnabled:true, tools:[tool], toolChoice:'function', forcedTool:tool.name, parallelToolCalls:false, n:1};
    const payload = buildOpenAIRequest(requestConfig, [], prompt);
    const headers = isServerOpenAIProfile(config) ? {'Content-Type':'application/json'} : {'Content-Type':'application/json',Authorization:'Bearer ' + config.apiKey};
    onRequest?.({method:'POST',url:openAIRequestEndpoint(requestConfig),headers:isServerOpenAIProfile(config) ? {'Content-Type':'application/json'} : {'Content-Type':'application/json',Authorization:'Bearer [REDACTED]'},body:clone(payload)});
    const response = await LocalProxyTransport.fetch(openAIRequestEndpoint(requestConfig), {method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(60000)},requestConfig.useProxy);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'HTTP ' + response.status);
    return data;
  };
  window.syncLibraryOverrides = () => {
    document.querySelectorAll('.library-editor').forEach(editor=>{
      editor.querySelectorAll('input,select,textarea,button').forEach(field=>{field.disabled=true;});
    });
    syncOpenAIPresetReadonly();
  };
  window.decorateLibraryTool = (row,tool) => {
    if (!tool.libraryId) {
      if (!tool.librarySourceId) return;
      const source=ToolLibrary.get(tool.librarySourceId);
      const sourceTitle=source?.title || tool.librarySourceTitle || tool.librarySourceId;
      const origin=document.createElement('div'); origin.className='api-note';
      origin.textContent=text('Название в библиотеке: ','Library title: ')+sourceTitle;
      row.querySelector('.tool-definition-body').prepend(origin);
      const restore=document.createElement('button'); restore.type='button'; restore.className='library-detach-action';
      restore.textContent=text('Удалить копию и восстановить «'+sourceTitle+'» из библиотеки','Delete copy and restore “'+sourceTitle+'” from library');
      restore.title=restore.textContent;
      restore.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 3 6.7M3 4v8h8"/></svg>';
      restore.append(document.createTextNode(restore.title));
      restore.disabled=!source;
      restore.onclick=async()=>{
        if(!await AppDialog.remove(text('Удалить локальные изменения и восстановить инструмент из библиотеки?','Discard local changes and restore the library tool?')) || !row.isConnected) return;
        const record=ToolLibrary.get(tool.librarySourceId);
        if(!record) { toast(text('Инструмент отсутствует в библиотеке','Library tool missing')); return; }
        const tools=readOpenAIForm().tools,index=[...document.querySelectorAll('.tool-definition')].indexOf(row);
        tools[index]=ToolLibrary.snapshot(record.id);
        renderOpenAITools(tools); onOpenAIToolDraftChange(); commitOpenAISettings();
      };
      const actionScroll=document.createElement('div'); actionScroll.className='library-action-scroll'; actionScroll.tabIndex=0; actionScroll.append(restore);
      row.querySelector('.tool-definition-body').append(actionScroll);
      return;
    }
    const body=row.querySelector('.tool-definition-body');
    const editor=document.createElement('details'); editor.className='library-editor';
    const summary=document.createElement('summary'); summary.textContent=text('Посмотреть поля','Inspect fields');
    body.before(editor); editor.append(summary,body);
    const intro=document.createElement('div'); intro.className='library-tool-intro';
    const title=document.createElement('strong'); title.textContent=text('Название в библиотеке: ','Library title: ')+(ToolLibrary.get(tool.libraryId)?.title || tool.libraryTitle || tool.libraryId);
    const info=document.createElement('p'); info.textContent=text('Связь с инструментом из библиотеки. Изменения применяются автоматически. Для редактирования создайте копию.','Linked library tool. Changes apply automatically. Create a copy to edit.');
    const description=document.createElement('div');
    description.className='library-description';
    const source=body.querySelector('[data-tool-field="description"]');
    function updateDescription() {
      const chars=Array.from(source.value);
      const expanded=description.querySelector('details')?.open;
      if (chars.length<=200) { description.textContent=source.value; return; }
      const details=document.createElement('details');
      details.open=!!expanded;
      const summary=document.createElement('summary');
      const preview=document.createElement('span');
      preview.textContent=chars.slice(0,200).join('')+'…';
      const action=document.createElement('span');
      action.className='description-action';
      const sync=()=>{ action.textContent=details.open ? text('Свернуть описание','Collapse description') : text('Показать полностью','Show full description'); };
      sync();
      details.addEventListener('toggle',sync);
      summary.append(preview,action);
      const full=document.createElement('p');
      full.textContent=source.value;
      details.append(summary,full);
      description.replaceChildren(details);
    }
    source.addEventListener('input',updateDescription);
    updateDescription();
    const endpoint=document.createElement('code'); endpoint.textContent=(tool.http?.method || 'GET')+' '+((tool.http?.useAlternativeUrl ? tool.http?.alternativeUrl : tool.http?.url) || text('HTTP URL не задан','HTTP URL not set'));
    const detach=document.createElement('button'); detach.type='button'; detach.className='library-detach-action'; detach.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0"/></svg>'; detach.append(document.createTextNode(text('Сделать редактируемую копию','Make editable copy')));
    detach.title=detach.textContent;
    detach.onclick=()=>{
      const tools=readOpenAIForm().tools, index=[...document.querySelectorAll('.tool-definition')].indexOf(row);
      tools[index].librarySourceId=tool.libraryId;
      tools[index].librarySourceTitle=ToolLibrary.get(tool.libraryId)?.title || tool.libraryTitle || tool.libraryId;
      for(const key of ['libraryId','libraryTitle','libraryBase','libraryOverrides']) delete tools[index][key];
      renderOpenAITools(tools); onOpenAIToolDraftChange(); commitOpenAISettings();
    };
    if (!ToolLibrary.get(tool.libraryId)) { const warning=document.createElement('p'); warning.textContent=text('Инструмент отсутствует в библиотеке. Используются последние сохранённые значения.','Library tool missing. Last saved values are used.'); intro.append(warning); }
    intro.append(title,description,endpoint); editor.before(intro); const actionScroll=document.createElement('div'); actionScroll.className='library-action-scroll'; actionScroll.tabIndex=0; actionScroll.append(detach); editor.after(actionScroll);
    summary.after(info);
    if(tool.http?.auth && tool.http.auth.placement!=='none') {
      const label=document.createElement('label');label.className='api-field ym-hide-content';
      const caption=document.createElement('span');caption.textContent=text('API key инструмента · только в этой вкладке','Tool API key · this tab only');
      const input=document.createElement('input');input.type='text';input.autocomplete='off';input.spellcheck=false;input.setAttribute('data-lpignore','true');input.setAttribute('data-1p-ignore','');input.className='api-input credential-input';
      input.placeholder=ToolLibrary.getSecret(tool.http.auth.secretId)?text('Ключ задан','Key is set'):text('Введите ключ','Enter key');
      const saveKey=()=>{if(!input.value)return;try{ToolLibrary.setSecret(tool.http.auth.secretId,input.value,new URL(ToolLibrary.resolveHttpUrl(readToolHttpEditor(row))).origin);input.placeholder=text('Ключ задан','Key is set');}catch(error){toast(ToolLibrary.redact(error.message));}};
      input.addEventListener('input',saveKey);
      input.addEventListener('change',()=>{saveKey();input.value='';});
      const clear=document.createElement('button');clear.type='button';clear.className='cfg-btn';
      clear.title=text('Удалить ключ','Delete key');clear.setAttribute('aria-label',clear.title);
      clear.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
      clear.onclick=()=>{ToolLibrary.clearSecret(tool.http.auth.secretId);input.value='';input.placeholder=text('Введите ключ','Enter key');};
      label.append(caption,input); intro.append(label,clear);
    }
    syncLibraryOverrides();
  };
  refreshPicker();
  document.querySelectorAll('.tool-definition').forEach((row,index)=>decorateLibraryTool(row,readOpenAIForm().tools[index]));
  function refreshBindings() {
    refreshPicker();
    const tools=readOpenAIForm().tools;
    const resolved=ToolLibrary.resolveBindings(tools);
    if (tools.some(tool=>tool.libraryId || tool.librarySourceId)) { renderOpenAITools(resolved); onOpenAIToolDraftChange(); }
  }
  window.addEventListener('storage',event=>{if(event.key==='ai_tool_library_v1')refreshBindings();});
  window.addEventListener('tool-library:change',refreshBindings);
  new MutationObserver(refreshPicker).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
