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
      tool.libraryBase=clone(tool);
      tool.libraryOverrides=tool.name !== originalName ? ['name:0'] : [];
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
    const enabled=document.getElementById('openai-tools-enabled').checked;
    document.querySelectorAll('.library-override').forEach(toggle => {
      toggle.disabled=!enabled;
      toggle.controlField.disabled=!enabled || !toggle.checked;
    });
    document.querySelectorAll('.library-editor .tool-http-mapping > button, .library-editor .tool-http > .cfg-btn').forEach(button => {button.disabled=true;});
    syncOpenAIPresetReadonly();
  };
  window.decorateLibraryTool = (row,tool) => {
    if (!tool.libraryId) return;
    const base=tool.libraryBase || clone(tool);
    row.libraryMetadata.libraryBase=base;
    const overrides=new Set(tool.libraryOverrides || []);
    const body=row.querySelector('.tool-definition-body');
    const fields=[...body.querySelectorAll('[data-tool-field], [data-http-field]')];
    fields.forEach((field,index) => {
      const key=(field.dataset.toolField || field.dataset.httpField)+':'+index;
      let inherited;
      if(field.dataset.toolField) inherited=base[field.dataset.toolField];
      else if(field.closest('.tool-http-mapping')) {
        const mappingIndex=[...row.querySelectorAll('.tool-http-mapping')].indexOf(field.closest('.tool-http-mapping'));
        inherited=base.http?.mappings?.[mappingIndex]?.[field.dataset.httpField];
      } else inherited=base.http?.[field.dataset.httpField];
      const label=document.createElement('label'); label.className='library-override-label';
      const toggle=document.createElement('input'); toggle.type='checkbox'; toggle.className='library-override'; toggle.checked=overrides.has(key); toggle.controlField=field;
      const caption=document.createElement('span'); caption.textContent=text('Переопределить','Override');
      label.append(caption,toggle);
      styleToolSwitch(toggle);
      // Separate labels avoid nesting interactive labels in the field label.
      const host=field.closest('.api-field') || field.closest('.api-toggle-row');
      const group=document.createElement('div');
      group.className='library-field';
      host.before(group);
      group.append(host,label);
      const fieldName=host.querySelector('span')?.textContent || field.dataset.toolField || field.dataset.httpField;
      toggle.setAttribute('aria-label',text('Переопределить: ','Override: ')+fieldName);
      toggle.addEventListener('change',()=>{
        if(toggle.checked) overrides.add(key);
        else { overrides.delete(key); if(field.type==='checkbox')field.checked=Boolean(inherited);else field.value=inherited ?? ''; field.dispatchEvent(new Event('input',{bubbles:true})); }
        row.libraryMetadata.libraryOverrides=[...overrides]; syncLibraryOverrides(); onOpenAIToolDraftChange(); commitOpenAISettings();
      });
    });
    const editor=document.createElement('details'); editor.className='library-editor';
    const summary=document.createElement('summary'); summary.textContent=text('Посмотреть поля / переопределить выбранные','Inspect fields / override selected values');
    body.before(editor); editor.append(summary,body);
    const intro=document.createElement('div'); intro.className='library-tool-intro';
    const title=document.createElement('strong'); title.textContent=tool.libraryTitle || tool.libraryId;
    const info=document.createElement('p'); info.textContent=text('Связь с инструментом из библиотеки. Изменения в библиотеке применяются автоматически. Для локального изменения поля включите «Переопределить».','Linked library tool. Library changes are applied automatically. Enable Override to change a field locally.');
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
    const endpoint=document.createElement('code'); endpoint.textContent=(tool.http?.method || 'GET')+' '+ToolLibrary.resolveHttpUrl(tool.http);
    const detach=document.createElement('button'); detach.type='button'; detach.className='library-detach-action'; detach.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0"/></svg>'; detach.append(document.createTextNode(text('Сделать редактируемую копию','Make editable copy')));
    detach.onclick=()=>{
      const tools=readOpenAIForm().tools, index=[...document.querySelectorAll('.tool-definition')].indexOf(row);
      for(const key of ['libraryId','libraryTitle','libraryBase','libraryOverrides']) delete tools[index][key];
      renderOpenAITools(tools); onOpenAIToolDraftChange(); commitOpenAISettings();
    };
    if (!ToolLibrary.get(tool.libraryId)) { const warning=document.createElement('p'); warning.textContent=text('Инструмент отсутствует в библиотеке. Используются последние сохранённые значения.','Library tool missing. Last saved values are used.'); intro.append(warning); }
    intro.append(title,description,endpoint); editor.before(intro); editor.after(detach);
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
    const resolved=tools.map(ToolLibrary.resolveBinding);
    if (tools.some(tool=>tool.libraryId)) { renderOpenAITools(resolved); onOpenAIToolDraftChange(); }
  }
  window.addEventListener('storage',event=>{if(event.key==='ai_tool_library_v1')refreshBindings();});
  window.addEventListener('tool-library:change',refreshBindings);
  new MutationObserver(refreshPicker).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
