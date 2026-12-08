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
  refreshProviders(); edit(selected);
  document.addEventListener('app:pagechange',refreshProviders);
  window.ProviderManager={open(id){appWorkspace.open('providers');edit(id || OpenAIProviderProfiles.active());}};
})();
