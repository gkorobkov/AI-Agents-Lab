(() => {
  'use strict';
  if (window === window.parent) return;
  const cfg = parent.ragDefaults;
  Object.entries(parent.settingsFontSizes || {}).forEach(([role, size]) =>
    document.documentElement.style.setProperty('--settings-font-' + role, size + 'px'));
  if (!cfg) return;
  const $ = id => document.getElementById('rag-' + id);
  const node = (tag, text) => { const item = document.createElement(tag); if (text !== undefined) item.textContent = text; return item; };
  const fields = { provider:'provider', qdrantUrl:'qdrant-url', neuraldeepUrl:'neuraldeep-url', dimensions:'dimensions', collection:'collection', topK:'top-k' };
  let saved = {}, busy = false, nextOffset = null, controller = null, activeReceipt = null;
  let documentPage = 0, documentOffsets = [null], documentTotal = null;
  const settingsSlot = 'ai_rag_settings:' + location.hostname;
  try { saved = JSON.parse(sessionStorage.getItem(settingsSlot) || localStorage.getItem('ai_rag_settings') || '{}'); } catch (_) {}
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const operationSettings={...saved.operations};
  Object.entries(fields).forEach(([name, id]) => { $(id).value = typeof saved[name] === typeof cfg[name] ? saved[name] : cfg[name]; });
  const qdrantProxy = ProxyControls.mount($('qdrant-url'), {onChange:() => { persist(); window.RagConsole?.transportChanged(); }});
  const embeddingProxy = ProxyControls.mount($('neuraldeep-url'), {onChange:() => {
    if (providerSelect.value) parent.OpenAIProviderProfiles.change(providerSelect.value, 'update', {useProxy:embeddingProxy.read()});
    persist();
  }});
  qdrantProxy.set(saved.qdrantUseProxy);
  embeddingProxy.set(saved.embeddingUseProxy);
  const proxyAddressChanged = () => { if (qdrantProxy.read()) window.RagConsole?.transportChanged(); };
  window.addEventListener('ai-proxy:url-change', proxyAddressChanged);
  window.addEventListener('storage', event => { if (event.key === LocalProxyTransport.storageKey) proxyAddressChanged(); });
  const providerSelect = $('embedding-provider');
  const embeddingUrl = $('neuraldeep-url');
  const embeddingKeyField = $('neuraldeep-key');
  const embeddingStatus = $('embedding-status');
  let customEmbeddingUrl = embeddingUrl.value;
  const profileValues = saved.embeddingProfiles && typeof saved.embeddingProfiles === 'object' ? saved.embeddingProfiles : {};
  let activeProfile = saved.embeddingProfileId || '';
  function embeddingDefault(key){
    const legacyKey={model:'model',documentPrefix:'document-prefix',queryPrefix:'query-prefix'}[key];
    const value=profileValues[providerSelect.value||'custom']?.[legacyKey];
    return typeof value==='string'?value:typeof saved[key]==='string'?saved[key]:cfg[key];
  }
  function embeddingBaseUrl() {
    return urlValue('neuraldeep-url').replace(/\/(?:chat\/completions|embeddings|models)$/, '');
  }
  let modelRequest;
  function embeddingConnectionStatus(state = '', message = '', models = []) {
    if (!state) modelRequest?.abort();
    embeddingStatus.dataset.state = state;
    embeddingStatus.textContent = state === 'loading' ? 'загрузка...' : message;
    embeddingStatus.title = message;
    document.dispatchEvent(new CustomEvent('rag:models', {detail:{state, models}}));
  }
  function embeddingKey() {
    if (!providerSelect.value) return embeddingKeyField.value.trim();
    return parent.OpenAIProviderProfiles.key(providerSelect.value);
  }
  function syncEmbeddingKeyDisplay() {
    embeddingKeyField.placeholder = providerSelect.value && embeddingKey() ? '••••••••' : '';
  }
  function updateEmbeddingProvider() {
    const selected = providerSelect.selectedOptions[0];
    const url = selected.value ? selected.dataset.baseUrl : customEmbeddingUrl;
    const managed = Boolean(selected.value);
    const changed = embeddingUrl.value !== url || activeProfile !== selected.value;
    activeProfile=selected.value;
    if (managed) {
      embeddingKeyField.value = embeddingKey();
      embeddingProxy.set(selected.dataset.useProxy === 'true');
    }
    syncEmbeddingKeyDisplay();
    if (changed) {
      embeddingUrl.value = url;
      embeddingUrl.dispatchEvent(new Event('input', {bubbles:true}));
    }
  }
  function refreshEmbeddingProviders(selected) {
    const profiles = parent.allOpenAIProfiles();
    providerSelect.replaceChildren(...profiles.map(profile => {
      const option = new Option(profile.name, profile.id);
      option.dataset.baseUrl = profile.baseUrl;
      option.dataset.useProxy = String(!!profile.useProxy);
      return option;
    }));
    const fallback = parent.OpenAIProviderProfiles.active();
    providerSelect.value = [selected, fallback].find(id => profiles.some(profile => profile.id === id)) ?? profiles[0]?.id ?? '';
    updateEmbeddingProvider();
  }
  providerSelect.addEventListener('change', () => { updateEmbeddingProvider(); persist(); });
  embeddingUrl.addEventListener('input', () => { if (!providerSelect.value) customEmbeddingUrl = embeddingUrl.value; });
  embeddingUrl.addEventListener('change', () => {
    if (providerSelect.value) parent.OpenAIProviderProfiles.change(providerSelect.value, 'update', {baseUrl:embeddingUrl.value.trim().replace(/\/+$/, '')});
  });
  embeddingKeyField.addEventListener('change', () => {
    if (providerSelect.value) parent.OpenAIProviderProfiles.setKey(embeddingKeyField.value,providerSelect.value);
  });
  const embeddingSources = [providerSelect, embeddingUrl, embeddingKeyField, embeddingProxy.input];
  for (const source of embeddingSources) {
    source.addEventListener('input', () => embeddingConnectionStatus());
    source.addEventListener('change', () => embeddingConnectionStatus());
  }
  window.addEventListener('ai-proxy:url-change', () => { if (embeddingProxy.read()) embeddingConnectionStatus(); });
  window.addEventListener('storage', event => {
    if (event.key === 'ai_openai_profiles') { refreshEmbeddingProviders(providerSelect.value); persist(); }
    if (event.key === 'ai_openai_provider_keys' && providerSelect.value) {
      embeddingKeyField.value = embeddingKey();
      syncEmbeddingKeyDisplay();
      embeddingConnectionStatus();
    }
    if (event.key === LocalProxyTransport.storageKey && embeddingProxy.read()) embeddingConnectionStatus();
  });
  async function loadModels(collection) {
    modelRequest?.abort();
    const pending = modelRequest = new AbortController();
    const timer = setTimeout(() => pending.abort(), cfg.timeoutMs);
    embeddingConnectionStatus('loading', 'Загрузка моделей…');
    try {
      const key = embeddingKey();
      if (providerSelect.value && !key) throw fieldError('neuraldeep-key', 'Укажите API-ключ в настройках OpenAI API.');
      const data = await request(embeddingBaseUrl(), '/models', 'GET', undefined, key ? {Authorization:'Bearer ' + key} : {}, embeddingProxy.read(), pending.signal, 'models',{collection});
      if (modelRequest !== pending || pending.signal.aborted) return;
      const rows = Array.isArray(data) ? data : data?.data ?? data?.models;
      if (!Array.isArray(rows)) throw new Error('API вернул некорректный список моделей.');
      const byId = new Map();
      for (const row of rows) {
        const model = typeof row === 'string' ? {id:row} : row;
        if (typeof model?.id === 'string' && model.id.trim()) byId.set(model.id, model);
      }
      const models = [...byId.values()].sort((a,b) => a.id.localeCompare(b.id));
      embeddingConnectionStatus('ready', '', models);
    } catch (error) {
      if (modelRequest === pending && embeddingStatus.dataset.state === 'loading') embeddingConnectionStatus('error', error.message);
    } finally {
      clearTimeout(timer);
      if (modelRequest === pending) modelRequest = null;
    }
  }
  $('metadata').value = cfg.metadata;
  const status = (message, error = false) => {
    if (!activeReceipt) {
      $('status').textContent = message; $('status').title = message; $('status').classList.toggle('error', error);
    }
    if (activeReceipt) { activeReceipt.textContent = message; activeReceipt.title = message; activeReceipt.dataset.state = error ? 'error' : busy ? 'loading' : 'done'; }
    document.dispatchEvent(new CustomEvent('rag:operation', {detail:{phase:error ? 'error' : busy ? 'progress' : 'done', message}}));
  };
  function recordsNotice(message) {
    $('records-notice').textContent = $('records-notice').title = message;
  }
  async function refreshAfterMutation(ctx, message, reveal = true) {
    clearSearchResults();
    const warnings = [];
    try { await browse(ctx, null); } catch (error) { warnings.push('Список документов не обновлён: ' + error.message); }
    try { await window.RagConsole?.afterMutation(); } catch (error) { warnings.push('Статистика не обновлена: ' + error.message); }
    const result = message + (warnings.length ? ' Данные уже сохранены. ' + warnings.join(' ') + ' Нажмите «Обновить документы»; повторно загружать файл не нужно.' : ' Список документов и статистика обновлены.');
    if (!$('records-notice').textContent||warnings.length) recordsNotice(result);
    status(result, false);
    if (reveal) window.RagConsole?.revealDocuments();
    document.dispatchEvent(new CustomEvent('rag:operation', {detail:{phase:'saved', message:result, collection:ctx.collection}}));
  }
  const persist = () => {
    const settings = {qdrantUseProxy:qdrantProxy.read(), embeddingUseProxy:embeddingProxy.read()};
    Object.entries(fields).forEach(([name, id]) => { settings[name] = typeof cfg[name] === 'number' ? Number($(id).value) : $(id).value; });
    settings.embeddingProfileId = providerSelect.value;
    settings.neuraldeepUrl = customEmbeddingUrl;
    settings.embeddingProfiles = profileValues;
    for(const input of document.querySelectorAll('[data-rag-operation-setting]')){
      if(input.tagName==='SELECT'&&((input.disabled&&input.id!=='rag-embedding-rate-unit')||input.selectedIndex<0))continue;
      operationSettings[input.id]=input.value;
    }
    settings.operations=operationSettings;
    try { sessionStorage.setItem(settingsSlot, JSON.stringify(settings)); localStorage.removeItem('ai_rag_settings'); } catch (_) {}
  };
  const fieldError = (id, message) => Object.assign(new Error(message), { fieldId:id });
  function clearFieldError(field) {
    if (!field?.hasAttribute('data-rag-invalid')) return;
    (field.closest('.model-picker') || field)._helpAnimation?.cancel();
    document.getElementById(field.id + '-error')?.remove();
    field.removeAttribute('data-rag-invalid');
    field.removeAttribute('aria-invalid');
    const described = (field.getAttribute('aria-describedby') || '').split(' ').filter(id => id && id !== field.id + '-error');
    if (described.length) field.setAttribute('aria-describedby', described.join(' '));
    else field.removeAttribute('aria-describedby');
  }
  function showFieldError(error, {scroll = true} = {}) {
    const field = error.fieldId && $(error.fieldId);
    if (!field) return status(error.message, true);
    clearFieldError(field);
    document.documentElement.style.setProperty('--error', parent.getComputedStyle(parent.document.documentElement).getPropertyValue('--error'));
    window.RagConsole?.revealField(field);
    for (let ancestor = field.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS') ancestor.open = true;
    }
    const message = node('span', error.message); message.id = field.id + '-error';
    message.className = 'sr-only';
    document.body.append(message);
    field.setAttribute('data-rag-invalid', '');
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), message.id].filter(Boolean).join(' '));
    status(error.message, true);
    if (scroll) field.scrollIntoView({block:'nearest', behavior:'smooth'});
    const picker = field.closest('.model-picker');
    if (picker) field.focus({preventScroll:true});
    parent.appWorkspace?.highlightField(picker || field, {error:true, scroll:false, focus:!picker});
  }
  document.addEventListener('input', event => clearFieldError(event.target));
  document.addEventListener('change', event => clearFieldError(event.target));
  function resetRecords() {
    observedPayloads = [];
    clearSearchResults();
    nextOffset = null; documentPage = 0; documentOffsets = [null]; documentTotal = null;
    $('prev').hidden = $('next').hidden = true;
    recordsNotice('');
    $('records').replaceChildren(node('p', 'Документы ещё не загружены.'));
    clearSearchResults();
  }
  function clearSearchResults() {
    $('results').hidden=true;
    $('results').replaceChildren();
  }
  function clearLookupResult() {
    $('text').value='';
    $('metadata').value=cfg.metadata;
    $('edit-document').hidden=true;
    $('delete-import').hidden=true;
    $('raw-point').value='{}';
    $('payload-only').value='{}';
  }
  function clearEditor() { $('id').value=''; clearLookupResult(); }
  let newDocumentId;
  function clearCreateDocument() {
    newDocumentId=undefined;
    $('new-text').value = ''; $('new-metadata').value = cfg.metadata;
    $('create-status').textContent = $('create-status').title = '';
    $('files-status').textContent = $('files-status').title = '';
  }
  Object.values(fields).forEach(id => $(id).addEventListener('change', () => {
    persist();
    if (['qdrant-url', 'collection', 'neuraldeep-url'].includes(id)) {
      resetRecords();
      if (id === 'qdrant-url' || id === 'collection') clearEditor();
      if (id === 'qdrant-url') $('collections').replaceChildren();
      status('Настройки изменены. Повторите запрос к выбранной коллекции.');
    }
  }));
  refreshEmbeddingProviders(saved.embeddingProfileId);
  function urlValue(id) {
    let url;
    try { url = new URL($(id).value.trim()); } catch (_) { throw fieldError(id, 'Укажите корректный URL в поле «' + (id === 'qdrant-url' ? 'REST URL кластера Qdrant' : 'Base URL OpenAI API') + '».'); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw fieldError(id, 'URL должен использовать HTTP(S) и не содержать логин, пароль, параметры или якорь.');
    if (url.hostname === 'cloud.qdrant.io') throw fieldError(id, 'Укажите REST URL вашего кластера из Qdrant Cloud, а не адрес панели cloud.qdrant.io.');
    return url.href.replace(/\/+$/, '');
  }
  function context(needsCollection = true) {
    const collection = $('collection').value.trim();
    if (needsCollection && !collection) throw new Error('Укажите имя коллекции.');
    const key = $('qdrant-key').value.trim();
    return { base:urlValue('qdrant-url'), useProxy:qdrantProxy.read(), key, collection, path:'/collections/' + encodeURIComponent(collection) };
  }
  const defaultPayload = {content:cfg.textField, metadata:cfg.metadataField};
  const payloadFields = {content:$('payload-content'), metadata:$('payload-metadata')};
  const payloadSlot = 'ai_rag_payload:' + location.hostname;
  const payloadSettings = new Map();
  let payloadCustom = {};
  try {
    for (const [scope, entry] of Object.entries(JSON.parse(localStorage.getItem(payloadSlot) || '{}'))) {
      const current = RagPayload.validate(entry?.current);
      if (current.valid) payloadSettings.set(scope, {
        current:current.config, custom:entry.custom,
        history:(Array.isArray(entry.history) ? entry.history : []).map(RagPayload.validate).filter(result=>result.valid).map(result=>result.config)
      });
    }
  } catch (_) {}
  const payloadScope = ctx => RagPayload.scope(ctx.base, ctx.collection);
  const knownPayloads = ctx => {
    const entry = payloadSettings.get(payloadScope(ctx));
    return [entry?.current, ...(entry?.history || []), defaultPayload].filter(Boolean);
  };
  const normalizePayload = (ctx, payload) => RagPayload.normalize(payload, knownPayloads(ctx), cfg.textField);
  function storePayload(ctx, config, used = false) {
    const scope = payloadScope(ctx), previous = payloadSettings.get(scope);
    const history = [...(previous?.history || []), ...(used ? [config] : [])];
    const entries = new Map(history.map(item => [JSON.stringify(item), item]));
    payloadSettings.set(scope, {current:config, custom:{...payloadCustom}, history:[...entries.values()]});
    try { localStorage.setItem(payloadSlot, JSON.stringify(Object.fromEntries(payloadSettings))); } catch (_) {}
  }
  function payloadValues() {
    return RagPayload.validate(Object.fromEntries(Object.entries(payloadFields).map(([name, input]) => [name, input.value])));
  }
  function requirePayloadConfig() {
    const {config, errors, valid} = payloadValues();
    if (!valid) {
      const [name, message] = Object.entries(errors)[0];
      syncPayloadPreview();
      payloadFields[name].focus();
      throw Error(message);
    }
    return config;
  }
  let observedPayloads = [];
  function incompatiblePayload(payload, config) {
    return RagPayload.normalize(payload, [config], cfg.textField).kind !== 'nested';
  }
  async function confirmPayloadLayout(ctx, config) {
    const fields = [config.content, config.metadata];
    const result = await qdrant(ctx, '/points/scroll', 'POST', {
      limit:1, with_payload:true, with_vector:false,
      filter:{should:fields.map(key=>({is_empty:{key}}))}
    });
    if (!Array.isArray(result.points)) throw Error('Не удалось проверить структуру Payload коллекции.');
    const mixed = result.points.length || observedPayloads.some(payload=>incompatiblePayload(payload, config));
    return !mixed || confirm('В коллекции есть записи с другой структурой Payload. Смешанные структуры могут повлиять на поиск в n8n. Продолжить запись с выбранными ключами?');
  }
  function integer(id, name, max = Number.MAX_SAFE_INTEGER) {
    const n = Number($(id).value);
    if (!Number.isSafeInteger(n) || n < 1 || n > max) throw fieldError(id, name + ': введите целое число от 1 до ' + max + '.');
    return n;
  }
  function pointId(field = 'id') {
    const value = $(field).value.trim();
    if (/^\d+$/.test(value)) {
      const id = Number(value);
      if (!Number.isSafeInteger(id) || id < 0) throw fieldError(field, 'Числовой ID должен быть безопасным целым числом JavaScript. Для больших ID используйте UUID.');
      return id;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return value;
    throw fieldError(field, 'Укажите UUID или неотрицательное целое число.');
  }
  let activeOperation;
  function describeRequest(path,method,signal){
    const endpoint=path.split('?')[0];
    const step=endpoint.endsWith('/embeddings')?['Эмбед.','Получение эмбеддинга']:
      endpoint.endsWith('/models')?['Модели','Получение списка моделей']:
      endpoint.endsWith('/points')&&method==='POST'?['Проверка','Чтение точки по ID']:
      endpoint.endsWith('/points/scroll')?['Список','Загрузка списка документов']:
      endpoint.endsWith('/points/count')?['Подсчёт','Подсчёт документов']:
      method==='PUT'&&/^\/collections\/[^/]+\/vectors\/[^/]+$/.test(endpoint)?['Вектор','Создание именованного вектора']:
      /\/snapshots(?:\/|$)/.test(endpoint)?['Снимки','Операция со снимками']:
      endpoint==='/collections'?['Список','Загрузка списка коллекций']:
      method==='GET'&&/^\/collections\/[^/]+$/.test(endpoint)?['Схема','Чтение конфигурации коллекции']:
      endpoint==='/readyz'?['Проверка','Проверка готовности кластера']:
      endpoint==='/'?['Версия','Чтение версии Qdrant']:
      method==='DELETE'?['Удалить','Удаление']:method==='GET'?['Чтение','Чтение данных']:['Запрос','Операция с данными'];
    const origin=signal&&signal===controller?.signal?activeOperation:null;
    return {short:origin?.short||step[0],label:origin&&origin.label!==step[1]?origin.label+' · '+step[1]:step[1]};
  }
  async function request(base, path, method, body, headers, useProxy, signal = controller?.signal, channel, {collection, raw=false, verify, download}={}) {
    const secrets=[$('qdrant-key').value.trim(),embeddingKey()].filter(Boolean);
    const redact=value=>{let text=JSON.stringify(value);for(const key of secrets)text=text.split(JSON.stringify(key).slice(1,-1)).join('[ключ скрыт]');return JSON.parse(text);};
    const requestHeaders = Object.fromEntries(Object.entries(headers).filter(([name, value]) => name !== 'api-key' || value));
    requestHeaders.Accept=download?'text/*, application/json, application/jsonl, application/x-ndjson, application/octet-stream':'application/json';
    const multipart=body instanceof FormData;
    const loggedBody=multipart?Object.fromEntries([...body].map(([name,value])=>[name,value instanceof File?{name:value.name,size:value.size,type:value.type}:value])):body;
    if(body!==undefined&&!multipart)requestHeaders['Content-Type']='application/json';
    const record={method,channel,collection,action:describeRequest(path,method,signal),startedAt:new Date().toISOString(),url:base+(download?path.split('?')[0]:path),request:redact({headers:HttpDebug.clean(requestHeaders),...(loggedBody===undefined?{}:{body:loggedBody}),proxy:useProxy})};
    document.dispatchEvent(new CustomEvent('rag:http',{detail:record}));
    const started=performance.now();
    let response;
    try {
      response = await LocalProxyTransport.fetch(base + path, { method, headers:requestHeaders, body:multipart?body:JSON.stringify(body), signal, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer' }, useProxy);
    } catch (error) {
      record.complete?.({status:'Ошибка сети',ms:Math.round(performance.now()-started),response:redact({error:error.message})});
      if (signal?.aborted) throw new Error('Превышено время ожидания запроса. Проверьте доступность сервисов и повторите операцию.');
      if (download) throw fieldError('file-url','Не удалось скачать файл. Проверьте прямой URL и разрешение CORS на сервере.');
      if (useProxy) throw error;
      const proxy = Object.prototype.hasOwnProperty.call(headers, 'api-key') ? qdrantProxy : embeddingProxy;
      throw Object.assign(new Error('Не удалось связаться с сервисом. Возможна блокировка CORS. Включите «use Proxy» в настройках соответствующего сервиса и повторите запрос. Также проверьте URL и сеть.'), {proxyInput:proxy.input});
    }
    const exchange={status:response.status,headers:HttpDebug.clean(Object.fromEntries(response.headers.entries()))};
    try {
      let value;
      if(!download&&(!raw||!response.ok||multipart)){
        const text=await response.clone().text();
        if(text){try{value=JSON.parse(text);}catch(_){value={text};}}
      }
      if(value!==undefined)exchange.response=redact(value);
    } catch(_) { exchange.response={error:'Не удалось прочитать ответ.'}; }
    exchange.ms=Math.round(performance.now()-started);
    try{
      if(download) {
        try {
          if(!response.ok) {
            await response.body?.cancel();
            throw new Error('HTTP '+response.status+': не удалось скачать файл.');
          }
          return await download(response);
        } catch(error) {
          exchange.clientIssue=redact(String(error.message||error));
          throw fieldError('file-url',error.message);
        } finally { exchange.ms=Math.round(performance.now()-started); }
      }
      if(raw){
        if(!response.ok) throw new Error('HTTP '+response.status+': операция со снимком недоступна.');
        return response;
      }
      if (path === '/readyz') {
        if (!response.ok) throw new Error('Кластер не готов. HTTP ' + response.status + '.');
        await response.text();
        return true;
      }
      let data;
      try { data = await response.json(); } catch (_) { throw new Error('Сервис вернул не JSON (HTTP ' + response.status + '). Проверьте REST URL.'); }
      if (!response.ok || data.status?.error) {
        const detail = data.status?.error || data.error?.message || (typeof data.error === 'string' ? data.error : 'Проверьте ключ, права и параметры.');
        throw new Error('HTTP ' + response.status + ': ' + redact(String(detail)));
      }
      const result=data.result===undefined?data:data.result;
      if(!verify)return result;
      try{return verify(result);}
      catch(error){exchange.clientIssue=redact(String(error.message||error));throw error;}
    }finally{record.complete?.(exchange);}
  }
  const qdrant = (ctx, suffix, method = 'GET', body, signal = controller?.signal, channel, raw=false) => {
    const path=suffix.startsWith('/collections')||suffix==='/aliases'||suffix==='/cluster'?suffix:ctx.path+suffix;
    const name=path.match(/^\/collections\/([^/?]+)(?:[/?]|$)/)?.[1];
    const collection=name&&suffix!=='/collections/aliases'?decodeURIComponent(name):undefined;
    return request(ctx.base,path,method,body,{'api-key':ctx.key},ctx.useProxy,signal,channel,{collection,raw});
  };
  async function collectionVector(ctx,field,signal) {
    const info = await qdrant(ctx, '', 'GET', undefined, signal);
    const vectors = info.config?.params?.vectors;
    const name = $(field).value.trim();
    const unnamed = Number.isInteger(vectors?.size);
    const definition = name ? (!unnamed&&vectors&&Object.hasOwn(vectors,name)?vectors[name]:null) : (unnamed ? vectors : null);
    if (!definition || !Number.isInteger(definition.size)) {
      throw fieldError(field,'Выберите существующий плотный вектор. Если схема коллекции изменилась, обновите список коллекций.');
    }
    if (definition.multivector_config) throw fieldError(field, 'Для multivector используйте редактор точки JSON.');
    return { name, size:definition.size };
  }
  function operationValue(id,fallback){
    const savedValue=operationSettings['rag-'+id];
    if(typeof savedValue==='string')return savedValue;
    const imported=id.startsWith('new-')?operationSettings['rag-file-'+id.slice(4)]:undefined;
    return typeof imported==='string'?imported:fallback;
  }
  const embeddingIdentity = modelField => JSON.stringify([providerSelect.value, $('neuraldeep-url').value, $(modelField).value.trim(),embeddingProxy.read()]);
  let lastEmbeddingStart = -Infinity;
  let embeddingQueue = Promise.resolve();
  function waitEmbedding(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(new Error('Операция отменена или истекло время ожидания.')); return; }
      const abort = () => { clearTimeout(timer); reject(new Error('Операция отменена или истекло время ожидания.')); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
      signal?.addEventListener('abort', abort, {once:true});
    });
  }
  function scheduleEmbedding(action, signal) {
    const enabled = $('embedding-rate-enabled').value === 'true';
    const interval = enabled ? Math.ceil(($('embedding-rate-unit').value === 'second' ? 1000 : 60000) / integer('embedding-rate-limit', 'Лимит запросов', 60000)) : 0;
    const task = embeddingQueue.then(async () => {
      signal?.throwIfAborted();
      const delay = Math.max(0, lastEmbeddingStart + interval - performance.now());
      if (enabled && delay > 0) await waitEmbedding(delay, signal);
      signal?.throwIfAborted();
      lastEmbeddingStart = performance.now();
      return action();
    });
    embeddingQueue = task.catch(() => {});
    return task;
  }
  async function embedTexts(texts, vector, {modelField, channel, signal=controller?.signal, prefix = $(modelField.replace(/-model$/,'-prefix'))?.value ?? ''}) {
    const key = embeddingKey(), model = $(modelField).value.trim();
    const identity = embeddingIdentity(modelField);
    if (providerSelect.value && !key) throw fieldError('neuraldeep-key', 'Укажите API-ключ в настройках OpenAI API.');
    if (!key) throw fieldError('neuraldeep-key', 'Укажите API Key.');
    if (!model) throw fieldError(modelField, 'Укажите модель эмбеддингов.');
    const verify=data=>{
      if (!Array.isArray(data?.data) || data.data.length !== texts.length) throw new Error('Сервис вернул неполный набор эмбеддингов.');
      const ordered=[...data.data].sort((a,b)=>a?.index-b?.index);
      return ordered.map((item,index)=>{
        if (texts.length>1 && item?.index!==index) throw new Error('Сервис вернул некорректный порядок эмбеддингов.');
        const embedding=item?.embedding;
        if (!Array.isArray(embedding) || !embedding.length || !embedding.every(Number.isFinite)) throw new Error('Сервис вернул некорректный эмбеддинг.');
        if (index===0 && identity===embeddingIdentity(modelField)) document.dispatchEvent(new CustomEvent('rag:embedding-dimension',{detail:{identity,size:embedding.length}}));
        if (vector && embedding.length!==vector.size) throw fieldError(modelField,'Размерность эмбеддинга '+embedding.length+' не совпадает с размерностью коллекции '+vector.size+'. Выберите совместимую модель.');
        return embedding;
      });
    };
    const base = embeddingBaseUrl(), proxy = embeddingProxy.read();
    const collection = channel ? undefined : $('collection').value.trim();
    return scheduleEmbedding(() => request(base, '/embeddings', 'POST', {model, input:texts.map(text => prefix + text)}, {Authorization:'Bearer ' + key}, proxy, signal, channel, {collection,verify}), signal);
  }

  const fileQueue = [];
  const fileExtension = name => name.includes('.') ? name.slice(name.lastIndexOf('.')+1).toLowerCase() : '';
  const queuedBytes = () => fileQueue.reduce((sum,entry)=>sum+entry.file.size,0);
  $('files').accept = cfg.fileExtensions.map(ext => '.' + ext).join(',');
  $('files-hint').textContent = cfg.fileExtensions.map(ext => ext.toUpperCase()).join(', ') + ' · UTF-8 · до ' + cfg.fileMaxCount + ' файлов, ' + (cfg.fileMaxBytes / 1024) + ' КБ на файл и ' + (cfg.fileTotalMaxBytes / 1024) + ' КБ суммарно.';
  const showFiles = () => {
    const list=$('file-list');
    list.replaceChildren(...fileQueue.map((entry,index)=>{
      const {file}=entry, row=node('li'), remove=node('button');
      remove.type='button';remove.className='rag-file-remove danger';
      remove.title='Убрать файл '+file.name;remove.setAttribute('aria-label',remove.title);
      remove.append($('clear-files').querySelector('svg').cloneNode(true));
      remove.onclick=()=>{
        fileQueue.splice(index,1);
        updateFileQueue();
        $('files-status').textContent='';
        (list.children[Math.min(index,list.children.length-1)]?.querySelector('button') || $('pick-files')).focus();
      };
      row.append(remove,node('span',file.name+' · '+Math.ceil(file.size/1024)+' КБ'));
      return row;
    }));
    list.hidden=$('upload').disabled=$('clear-files').disabled=!fileQueue.length;
  };
  function updateFileQueue() {
    showFiles();
    syncPayloadPreview();
  }
  function checkQueueCapacity(count, bytes) {
    if(fileQueue.length+count>cfg.fileMaxCount) throw Error('В очереди может быть до '+cfg.fileMaxCount+' файлов.');
    if(queuedBytes()+bytes>cfg.fileTotalMaxBytes) throw Error('Суммарный размер файлов превышает '+cfg.fileTotalMaxBytes/1024+' КБ.');
  }
  function enqueueFiles(entries) {
    checkQueueCapacity(entries.length,entries.reduce((sum,entry)=>sum+entry.file.size,0));
    for (const {file} of entries) {
      if(!cfg.fileExtensions.includes(fileExtension(file.name))) throw Error('Файл «'+file.name+'»: неподдерживаемый формат.');
      if(file.size>cfg.fileMaxBytes) throw Error('Файл «'+file.name+'» превышает '+cfg.fileMaxBytes/1024+' КБ.');
    }
    fileQueue.push(...entries);
    updateFileQueue();
  }
  $('pick-files').addEventListener('click', () => $('files').click());
  $('files').addEventListener('change',event=>{
    const files=[...event.target.files];
    event.target.value='';
    if(files.length) run('Добавление файлов…',async()=>{
      enqueueFiles(files.map(file=>({file})));
      status('Файлов в очереди: '+fileQueue.length+'.');
    },cfg.timeoutMs,$('pick-files'));
  });
  $('clear-files').addEventListener('click', () => { fileQueue.length=0;updateFileQueue();$('files-status').textContent='';$('pick-files').focus(); });
  function splitDocumentText(text, length, overlap) {
    const chars = Array.from(text), chunks = [], step = length - overlap;
    for (let start = 0; start < chars.length; start += step) {
      const chunk = chars.slice(start, start + length).join('').trim();
      if (chunk) chunks.push(chunk);
      if (start + length >= chars.length) break;
    }
    return chunks;
  }
  const fileTexts = new WeakMap();
  function fileText(file) {
    if (!fileTexts.has(file)) fileTexts.set(file, (async()=>{
      let text;
      try { text = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()); }
      catch (_) { throw new Error('Файл «' + file.name + '» не удалось прочитать как UTF-8.'); }
      if (text.includes('\u0000')) throw new Error('Файл «' + file.name + '» содержит двоичные данные.');
      return text;
    })());
    return fileTexts.get(file);
  }
  async function downloadFile(response, url, limit) {
    const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    const segment=url.pathname.split('/').pop();
    let name=segment || 'document';
    try { name=decodeURIComponent(name).replace(/[\\/\u0000-\u001f]/g,'_'); } catch (_) {}
    const extension=cfg.fileMimeExtensions[type];
    if (!cfg.fileExtensions.includes(fileExtension(name)) && extension) name+='.'+extension;
    if (!cfg.fileExtensions.includes(fileExtension(name)) || (type && type!=='application/octet-stream' && !extension)) {
      await response.body?.cancel();
      throw Error('Укажите прямой URL поддерживаемого текстового файла, например .txt или .md.');
    }
    const sizeError=()=>Error('Файл превышает доступный лимит '+Math.floor(limit/1024)+' КБ.');
    if (Number(response.headers.get('content-length'))>limit) {
      await response.body?.cancel();
      throw sizeError();
    }
    const reader=response.body?.getReader(), parts=[];
    let size=0;
    if(reader) {
      try {
        while(true) {
          const {value,done}=await reader.read();
          if(done) break;
          size+=value.byteLength;
          if(size>limit) {await reader.cancel();throw sizeError();}
          parts.push(value);
        }
      } finally {reader.releaseLock();}
    }
    const file=new File(parts,name,{type});
    if (!(await fileText(file)).trim()) throw Error('Файл пуст или содержит только пробелы.');
    return file;
  }
  const addFileUrl=$('add-file-url'), fileUrlField=$('file-url');
  addFileUrl.onclick=()=>run('Скачивание файла…',async()=>{
    let url;
    try {url=new URL(fileUrlField.value.trim());} catch (_) {}
    if(!url || !['http:','https:'].includes(url.protocol) || url.username || url.password) {
      throw fieldError('file-url','Укажите прямой HTTP(S) URL файла без логина и пароля.');
    }
    checkQueueCapacity(1,0);
    const limit=Math.min(cfg.fileMaxBytes,cfg.fileTotalMaxBytes-queuedBytes());
    if(limit<=0) throw fieldError('file-url','Очередь достигла суммарного лимита.');
    const file=await request(url.origin,url.pathname+url.search,'GET',undefined,{},false,controller.signal,undefined,{
      collection:$('collection').value.trim(), download:response=>downloadFile(response,url,limit)
    });
    controller.signal.throwIfAborted();
    enqueueFiles([{file,sourceUrl:url.origin+url.pathname}]);
    fileUrlField.value='';
    status('Файлов в очереди: '+fileQueue.length+'.');
  },cfg.timeoutMs,addFileUrl);
  fileUrlField.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();addFileUrl.click();}
  });
  const fileMetadata = ({file,sourceUrl}, index, count, importId) => ({
    source_name:file.name, source_type:file.type || file.name.split('.').pop().toLowerCase(),
    ...(sourceUrl ? {source_url:sourceUrl} : {}),
    chunk_index:index+1, chunk_count:count, import_id:importId
  });
  const previewPre = $('payload-preview');
  const preview = JsonViewer.create({pre:previewPre, heading:previewPre.previousElementSibling});
  const payloadFeedback = $('payload-feedback');
  const previewImportId = 'example-import-id';
  let previewGeneration = 0, previewJson, displayedPayloadScope;
  async function copyJson(value, feedback) {
    try {
      await navigator.clipboard.writeText(value);
      feedback.textContent = 'Скопировано.';
      return true;
    } catch (_) {
      feedback.textContent = 'Не удалось скопировать в буфер обмена.';
      return false;
    }
  }
  function metadataValue(id) {
    let value;
    try { value = JSON.parse($(id).value); } catch (_) {}
    if (!value || Array.isArray(value) || typeof value !== 'object') throw fieldError(id, 'Метаданные должны содержать корректный JSON-объект.');
    return value;
  }
  async function syncPayloadPreview() {
    const generation = ++previewGeneration;
    const {config, errors, valid} = payloadValues();
    for (const [name, input] of Object.entries(payloadFields)) {
      $('payload-' + name + '-error').textContent = errors[name] || '';
      input.setAttribute('aria-invalid', String(Boolean(errors[name])));
    }
    $('copy-preview').disabled = !valid;
    let text = 'Текст фрагмента документа…';
    let metadata = {source_name:'example.txt', source_type:'text/plain', chunk_index:1, chunk_count:5, import_id:previewImportId};
    if (valid) {
      try {
        const {length,overlap} = chunkSettings('new');
        const entry = !$('add-files').hidden && fileQueue[0], file = entry?.file;
        if (file && file.size <= cfg.fileMaxBytes) {
          const chunks = splitDocumentText(await fileText(file),length,overlap);
          if (chunks.length) {
            text = chunks[0];
            metadata = fileMetadata(entry,0,chunks.length,previewImportId);
          }
        } else if ($('add-files').hidden && $('new-text').value.trim()) {
          const original = $('new-text').value;
          const chunks = splitDocumentText(original,length,overlap);
          text = chunks.length === 1 ? original : chunks[0];
          metadata = metadataValue('new-metadata');
          if (chunks.length > 1) metadata = {...metadata, document_id:'example-document-id', chunk_index:1, chunk_count:chunks.length};
        }
      } catch (_) { /* The write action reports invalid files and chunk settings. */ }
    }
    if (generation !== previewGeneration) return;
    previewJson = valid ? JSON.stringify(RagPayload.build(text,metadata,config),null,2) : '';
    preview.update(previewJson || 'Исправьте имена полей.');
    const mixed = valid && observedPayloads.some(payload=>incompatiblePayload(payload,config));
    const warning = $('payload-warning');
    warning.textContent = mixed ? 'Разные структуры Payload' : '';
    warning.title = mixed ? 'В коллекции есть записи с другой структурой Payload. Согласуйте ключи с настройками n8n.' : '';
  }
  function loadPayloadSettings() {
    let scope;
    try { scope = payloadScope(context()); } catch (_) {}
    if (scope === displayedPayloadScope) return;
    displayedPayloadScope = scope;
    const saved = payloadSettings.get(scope);
    const config = saved?.current || defaultPayload;
    payloadCustom = {};
    for (const [name,input] of Object.entries(payloadFields)) {
      input.value = config[name];
      payloadCustom[name] = config[name] !== defaultPayload[name] ? config[name]
        : typeof saved?.custom?.[name] === 'string' ? saved.custom[name] : defaultPayload[name];
    }
    syncPayloadToggles();
    syncPayloadPreview();
  }
  function changePayloadSettings() {
    const {config, valid} = payloadValues();
    if (valid) { try { storePayload(context(),config); } catch (_) {} }
    syncPayloadToggles();
    syncPayloadPreview();
  }
  const payloadToggles = {};
  function syncPayloadToggles() {
    for (const [name,input] of Object.entries(payloadFields)) {
      ParameterToggle.update(payloadToggles[name], {
        custom:input.value.trim() !== defaultPayload[name],
        disabled:(payloadCustom[name] ?? defaultPayload[name]) === defaultPayload[name],
        label:'Выбор значения: ' + (name === 'content' ? 'Content Payload Key' : 'Metadata Payload Key'),
        title:'Переключить на исходное или изменённое значение'
      });
    }
  }
  for (const [name,input] of Object.entries(payloadFields)) {
    input.value = input.placeholder = defaultPayload[name];
    const toggle=payloadToggles[name]=ParameterToggle.create();
    input.before(toggle);
    toggle.addEventListener('click',event=>{
      const choice=event.target.closest('button');
      if (!choice || choice.disabled) return;
      event.preventDefault();
      if (choice.hasAttribute('data-remove-custom')) payloadCustom[name]=defaultPayload[name];
      input.value=choice.dataset.mode==='custom' ? payloadCustom[name] : defaultPayload[name];
      changePayloadSettings();
    });
    input.addEventListener('input',()=>{
      payloadCustom[name]=input.value.trim();
      changePayloadSettings();
    });
    input.addEventListener('blur',()=>{input.value=input.value.trim();});
  }
  syncPayloadToggles();
  async function copyPayloadConfig(text) {
    await copyJson(text,payloadFeedback);
    parent.toast?.(payloadFeedback.textContent);
  }
  $('copy-preview').onclick = () => copyPayloadConfig(previewJson);
  document.addEventListener('rag:collection-selected',loadPayloadSettings);
  document.addEventListener('rag:add-source',syncPayloadPreview);
  document.addEventListener('input',event=>{
    if (['new-text','new-metadata','new-chunk','new-overlap','new-batch'].some(id=>event.target === $(id))) syncPayloadPreview();
  });
  function chunkSettings(operation){
    const length=integer(operation+'-chunk','Длина фрагмента'), batchSize=integer(operation+'-batch','Фрагментов за запрос');
    const overlapField=operation+'-overlap', overlap=$(overlapField).valueAsNumber;
    if (!Number.isSafeInteger(overlap) || overlap < 0 || overlap >= length) throw fieldError(overlapField,'Укажите целое перекрытие от нуля до длины фрагмента, не включая её.');
    return {length,overlap,batchSize};
  }
  async function embedBatches(chunks,vector,batchSize,modelField,onBatch){
    const result=[];
    for(let start=0;start<chunks.length;start+=batchSize){
      controller.signal.throwIfAborted();
      onBatch?.(start);
      for(const embedding of await embedTexts(chunks.slice(start,start+batchSize),vector,{modelField})) result.push(embedding);
    }
    return result;
  }
  async function uploadFiles(renewDeadline) {
    const config = requirePayloadConfig();
    const {length,overlap,batchSize}=chunkSettings('new');
    const files = [...fileQueue];
    if (!files.length) throw new Error('Выберите файлы для загрузки.');
    const prepared = [];
    for (const entry of files) {
      const {file}=entry;
      const chunks = splitDocumentText(await fileText(file),length,overlap);
      if (!chunks.length) throw new Error('Файл «' + file.name + '» пуст или содержит только пробелы.');
      prepared.push({entry, chunks});
    }
    const ctx = context();
    if (!await confirmPayloadLayout(ctx,config)) return status('Импорт отменён.');
    const vector = await collectionVector(ctx,'new-document-vector'), importId = crypto.randomUUID(), points = [];
    const total = prepared.reduce((sum, entry) => sum + entry.chunks.length, 0);
    try {
      for (const {entry, chunks} of prepared) {
        const embeddings=await embedBatches(chunks,vector,batchSize,'new-model',start=>{
          status('Векторизация файлов: ' + (points.length+start) + ' / ' + total + ' фрагментов. Файл: ' + entry.file.name + '.');
        });
        chunks.forEach((text, index) => points.push({
          id:crypto.randomUUID(), vector:vector.name ? {[vector.name]:embeddings[index]} : embeddings[index],
          payload:RagPayload.build(text,fileMetadata(entry,index,chunks.length,importId),config)
        }));
      }
    } catch (error) { error.message += ' Фрагменты не записаны в Qdrant.'; throw error; }
    if (controller.signal.aborted) throw new Error('Время загрузки истекло. Фрагменты не записаны в Qdrant.');
    status('Сохранение в коллекцию «' + ctx.collection + '»: ' + total + ' фрагментов.');
    try { await qdrant(ctx, '/points?wait=true', 'PUT', {points}); }
    catch (error) { throw new Error(error.message + ' Проверьте коллекцию перед повторной загрузкой. ID импорта: ' + importId + '.'); }
    storePayload(ctx,config,true);
    fileQueue.length=0;updateFileQueue();
    renewDeadline(cfg.timeoutMs);
    status('Импорт завершён. Обновление документов…');
    await refreshAfterMutation(ctx, 'Файлов загружено: ' + files.length + '. Фрагментов: ' + total + '. Результат можно посмотреть во вкладке «Документы».', false);
  }
  $('upload').addEventListener('click', () => run('Чтение файлов…', uploadFiles, cfg.fileUploadTimeoutMs, $('upload')));

  async function read(ctx, id, withVector=false, signal, shardKey) {
    const points = await qdrant(ctx, '/points', 'POST', {ids:[id], with_payload:true, with_vector:withVector, ...(shardKey == null ? {} : {shard_key:shardKey})},signal);
    if (!Array.isArray(points)) throw new Error('Qdrant вернул неожиданный ответ при чтении документа.');
    return points[0];
  }
  function createPointJson(point, ctx) {
    const details=node('details'), heading=node('summary','Point JSON'), pre=node('pre');
    const actions=node('div'), feedback=node('div'), copyActions=node('span'), copyFeedback=node('span');
    details.className='debug-section rag-json-panel rag-point-json';
    actions.className='actions';
    copyActions.className='rag-point-copy-actions';
    copyFeedback.className='rag-point-copy-feedback';copyFeedback.setAttribute('role','status');
    feedback.className='rag-payload-message hint'; feedback.setAttribute('role','status');
    details.append(heading,pre,actions,feedback);
    const viewer=JsonViewer.create({pre,heading,arrayPreview:cfg.pointArrayPreview});
    const idCopy=node('button');idCopy.type='button';idCopy.className='rag-point-id-copy';
    idCopy.title='Копировать ID';idCopy.setAttribute('aria-label',idCopy.title);
    idCopy.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
    const idFeedback=node('span');idFeedback.className='sr-only';idFeedback.setAttribute('role','status');
    idCopy.onclick=async()=>{try{await copyJson(String(point.id),idFeedback);parent.toast?.(idFeedback.textContent);}catch(error){idFeedback.textContent='Ошибка копирования: '+error.message;parent.toast?.(idFeedback.textContent);}};
    let full, pending, shown=false;
    async function load(signal) {
      if (full) return full;
      if (!pending) pending=(async()=>{
        const result=await read(ctx,point.id,true,signal || AbortSignal.timeout(cfg.timeoutMs),point.shard_key);
        if (!result) throw Error('Точка больше не существует.');
        return full={...point,...result,...(Object.hasOwn(point,'score') ? {score:point.score} : {})};
      })().finally(()=>{pending=null;});
      return pending;
    }
    async function show() {
      if (shown) return;
      feedback.textContent='Загрузка точки…';
      retry.hidden=true;
      try {
        const result=await load();
        if (!shown) viewer.update(JSON.stringify(result,null,2));
        shown=true;
        feedback.textContent='';
      } catch (error) {
        feedback.textContent='Не удалось загрузить точку. ' + error.message;
        retry.hidden=false;
      }
    }
    for (const [label,getText] of [
      ['Copy Point JSON',async()=>JSON.stringify(await load(),null,2)],
      ['Copy Payload JSON',async()=>JSON.stringify(full?.payload ?? point.payload ?? (await load()).payload,null,2)],
      ['Copy Vector',async()=>JSON.stringify((await load()).vector,null,2)]
    ]) {
      const copy=node('button',label);copy.type='button';
      copy.onclick=async event=>{
        event.preventDefault();event.stopPropagation();
        copyFeedback.title='';
        try {
          const text=await getText();
          if (text === undefined) throw Error('Qdrant не вернул это поле.');
          await copyJson(text,copyFeedback);
        } catch (error) {
          copyFeedback.textContent='Ошибка копирования';
          copyFeedback.title=error.message;
        }
      };
      copyActions.append(copy);
    }
    copyActions.append(copyFeedback);
    heading.insertBefore(copyActions,heading.querySelector('.debug-view-toggle'));
    const retry=node('button','Повторить загрузку');retry.type='button';retry.hidden=true;retry.onclick=show;actions.append(retry);
    details.addEventListener('toggle',()=>{if(details.open && details.isConnected) show();});
    viewer.update('');
    return {details,load,idCopy,idFeedback};
  }
  function loadPoint(point, full=false) {
    clearLookupResult();
    $('edit-document').hidden = false;
    $('id').value = point.id;
    const payload = point.payload || {};
    const {text,metadata,kind} = normalizePayload(context(),payload);
    $('text').value = text ?? '';
    $('metadata').value = JSON.stringify(metadata, null, 2);
    $('payload-editor-warning').textContent = kind === 'unknown' ? 'Структура неизвестна. Исходный Payload доступен в режиме «Точка · JSON».' : '';
    $('save-payload').disabled = $('update').disabled = kind === 'unknown';
    $('delete-import').hidden = typeof metadata.import_id !== 'string' || !metadata.import_id;
    if(full){
      $('raw-point').value=JSON.stringify(point,null,2);
      $('payload-only').value=JSON.stringify(payload,null,2);
    }
  }
  function renderPoints(host, points, empty, ctx) {
    host.replaceChildren();host.tabIndex=0;host.setAttribute('role','region');host.setAttribute('aria-label',host===$('records')?'Документы коллекции':'Результаты поиска');
    if (!points.length) { host.append(node('p', empty)); return; }
    points.forEach(point => {
      const article=node('article');article.className='rag-record';
      const head=node('div');head.className='rag-section-head';
      const {metadata,text} = normalizePayload(ctx,point.payload);
      const fragment = Number.isSafeInteger(metadata.chunk_index) ? ' · фрагмент ' + metadata.chunk_index + (Number.isSafeInteger(metadata.chunk_count) ? '/' + metadata.chunk_count : '') : '';
      const caption=node('span',(typeof metadata.source_name==='string'?metadata.source_name:'Документ')+fragment+(typeof point.score==='number'?' · score '+point.score.toFixed(4):''));
      const load=node('button','В редактор');load.type='button';load.className='small';
      const pointJson = createPointJson(point,ctx);
      load.addEventListener('click',()=>run('Чтение точки…',async()=>{
        const full=await pointJson.load(controller.signal);
        if (!pointJson.details.isConnected) return;
        loadPoint(full,true);window.RagConsole?.revealEditor();
        $('id').scrollIntoView({behavior:'smooth',block:'center'});$('text').focus({preventScroll:true});status('Документ '+point.id+' загружен в редактор.');
      },cfg.timeoutMs,load));
      const full=node('details');full.className='rag-record-text';
      full.append(node('summary',text ?? 'Структура Payload неизвестна. Откройте Point JSON.'));
      const identity=node('span');identity.className='debug-summary-text';const key=node('span','ID: '),value=node('span',String(point.id));key.className='debug-field-name';value.className='debug-field-value';identity.append(key,value);
      identity.append(pointJson.idCopy,pointJson.idFeedback);
      head.append(identity,caption,load);
      article.append(head,full,pointJson.details);host.append(article);
    });
  }
  async function browse(ctx, offset, page = 0, restart = true, channel) {
    const requestPage = (path,body) => qdrant(ctx,path,'POST',body,controller?.signal,channel);
    const result = await requestPage('/points/scroll', {limit:cfg.pageSize, with_payload:true, with_vector:false, ...(offset === null ? {} : {offset})});
    if (!Array.isArray(result.points)) throw new Error('Qdrant вернул неожиданный список документов.');
    observedPayloads = result.points.map(point=>point.payload);
    syncPayloadPreview();
    renderPoints($('records'), result.points, 'Документов нет. Загрузите текстовый файл или создайте документ.',ctx);
    if (restart) {
      documentOffsets = [null];
      documentTotal = null;
      try {
        const result = await requestPage('/points/count', {exact:true});
        if (Number.isSafeInteger(result.count)) {
          documentTotal = result.count;
          document.dispatchEvent(new CustomEvent('rag:document-count',{detail:{collection:ctx.collection,count:documentTotal}}));
        }
      } catch (_) { /* Cursor navigation still works if the total is unavailable. */ }
    }
    documentPage = page;
    nextOffset = result.next_page_offset ?? null;
    if (nextOffset !== null) documentOffsets[page + 1] = nextOffset;
    $('prev').hidden = page === 0;
    $('next').hidden = nextOffset === null;
    const first = page * cfg.pageSize + 1;
    const totalPages = documentTotal === null ? '' : ' из ' + Math.max(page+1,Math.ceil(documentTotal/cfg.pageSize),1);
    recordsNotice('Страница ' + (page+1) + totalPages + '. ' +
      (result.points.length ? 'На странице: с ' + first + ' по ' + (first+result.points.length-1) + '.' : 'На странице нет документов.'));
    return result.points.length;
  }
  async function run(message, action, timeoutMs = cfg.timeoutMs, trigger = document.activeElement) {
    if (busy) return;
    document.querySelectorAll('[data-rag-invalid]').forEach(clearFieldError);
    activeReceipt = null;
    if (trigger?.id === 'rag-connect' || trigger?.id === 'rag-check-cluster') {
      activeReceipt = $(trigger.id === 'rag-connect' ? 'collections-status' : 'cluster-status');
    }
    if (!activeReceipt && trigger?.dataset.ragStatus) activeReceipt=$(trigger.dataset.ragStatus);
    if (activeReceipt) {
      $('status').textContent = '';
      $('status').title = '';
    }
    busy = true; $('workbench').disabled = true; $('workbench').setAttribute('aria-busy', 'true');
    const label=trigger?.getAttribute('aria-label')||trigger?.title||trigger?.textContent.trim()||message.replace(/…$/,'');
    const short={ 'rag-create':'Создать', 'rag-read':'По ID', 'rag-update':'Сохран.', 'rag-upload':'Импорт', 'rag-add-file-url':'Файл URL', 'rag-search':'Поиск', 'rag-connect':'Список', 'rag-browse':'Обновить' }[trigger?.id];
    activeOperation={label,short:short||label};
    controller = new AbortController();
    const generation=window.RagConsole?.epoch;
    let timeout;
    const renewDeadline = ms => {
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(),ms);
    };
    renewDeadline(timeoutMs);
    let failure;
    status(message);
    try { await action(renewDeadline); } catch (error) { failure = error; }
    finally { clearTimeout(timeout); busy = false; $('workbench').disabled = false; $('workbench').removeAttribute('aria-busy'); controller = null; activeOperation=undefined; }
    if(generation!==window.RagConsole?.epoch){activeReceipt=null;return false;}
    if (failure) {
      showFieldError(failure, {scroll:trigger?.id !== 'rag-create'});
      if (failure.proxyInput && !failure.proxyInput.checked) {
        window.RagConsole?.revealField(failure.proxyInput);
        parent.appWorkspace?.highlightField(failure.proxyInput.closest('label'), {focus:false});
      }
    } else if (activeReceipt) activeReceipt.dataset.state = 'done';
    document.dispatchEvent(new CustomEvent('rag:operation', {detail:{phase:failure ? 'error' : 'done', message:failure?.message || activeReceipt?.textContent || $('status').textContent}}));
    activeReceipt = null;
    return !failure;
  }
  const on = (id, message, action, timeout=cfg.timeoutMs) => $(id).addEventListener('click', () => run(message, action, timeout, $(id)));
  clearCreateDocument();
  $('id').addEventListener('input',clearLookupResult);
  $('clear-id').addEventListener('click',()=>{
    clearEditor();clearFieldError($('id'));status('');$('id').focus();
  });
  $('clear-search').addEventListener('click',()=>{
    $('query').value='';clearSearchResults();clearFieldError($('query'));status('');$('query').focus();
  });
  const fetchCollections = (trigger=$('connect')) => run('Получение коллекций…', async () => {
    const generation=window.RagConsole?.epoch,signal=controller.signal;
    const channel='collections-refresh';
    document.dispatchEvent(new CustomEvent('rag:logs-reset',{detail:channel}));
    window.RagConsole?.connecting();
    try {
      const ctx = context(false), result = await qdrant(ctx, '/collections','GET',undefined,signal,channel);
      if(generation!==window.RagConsole?.epoch)return;
      if (!Array.isArray(result.collections)) throw new Error('Qdrant вернул неожиданный список коллекций.');
      $('collections').replaceChildren(...result.collections.map(item => { const option = node('option'); option.value = item.name; return option; }));
      await window.RagConsole?.connected(ctx, result, channel);
      if(generation!==window.RagConsole?.epoch)return;
      status('');
    } catch (error) {
      if(generation!==window.RagConsole?.epoch)return;
      window.RagConsole?.connectionFailed();
      throw error;
    }
  }, cfg.timeoutMs, trigger);
  $('connect').addEventListener('click',()=>fetchCollections());
  on('create-collection', 'Создание коллекции…', async () => {
    const ctx = context(), size = integer('dimensions', 'Размерность'), name = $('new-vector-name').value.trim();
    const distance = document.getElementById('rag-distance')?.value || cfg.distance;
    await qdrant(ctx, '', 'PUT', {vectors:name ? {[name]:{size, distance}} : {size, distance}});
    await window.RagConsole?.refresh(ctx.collection);
    if (![...$('collections').options].some(option => option.value === ctx.collection)) {
      const option = node('option'); option.value = ctx.collection; $('collections').append(option);
    }
    resetRecords(); status('Коллекция «' + ctx.collection + '» создана. Размерность: ' + size + '.');
  });
  on('read', 'Чтение документа…', async () => {
    clearLookupResult();
    const point = await read(context(), pointId(),true);
    if (!point) throw new Error('Документ с этим ID не найден.');
    loadPoint(point,true); status('Документ ' + point.id + ' прочитан.');
  });
  $('id').addEventListener('keydown', event => { if(event.key==='Enter'){event.preventDefault();$('read').click();} });
  async function write(update) {
    const prefix=update?'':'new-', textField=prefix+'text', metadataField=prefix+'metadata';
    const ctx = context(), config = update ? null : requirePayloadConfig(), text = $(textField).value;
    if (!text.trim()) throw fieldError(textField, 'Введите текст документа.');
    const operation=update?'edit':'new';
    const {length,overlap,batchSize}=chunkSettings(operation);
    const chunks=splitDocumentText(text,length,overlap);
    const metadata = metadataValue(metadataField);
    if (!update && !await confirmPayloadLayout(ctx,config)) return status('Создание отменено.');
    const id=update?pointId():(newDocumentId??=crypto.randomUUID());
    const existing = await read(ctx, id, update);
    if (update && !existing) throw new Error('Документ не найден. Для создания откройте вкладку «Добавить».');
    if (!update && existing) throw new Error('Документ с этим ID уже есть в коллекции. Откройте «Документы», чтобы проверить результат предыдущей попытки.');
    const original = update && normalizePayload(ctx,existing.payload);
    if (update && original.kind === 'unknown') throw Error('Структура Payload неизвестна. Используйте редактор «Точка · JSON».');
    if(update&&chunks.length>1&&!confirm('Сохранить первый фрагмент под прежним ID и добавить отдельных точек: '+(chunks.length-1)+'?')){
      status('Редактирование отменено.');
      return;
    }
    const vector = await collectionVector(ctx,update?'edit-vector':'new-document-vector');
    if(vector.name&&existing?.vector&&Array.isArray(existing.vector)) throw Error('Qdrant вернул векторы точки без имён. Проверьте конфигурацию коллекции.');
    const embeddings=await embedBatches(chunks,vector,batchSize,operation+'-model');
    const points=chunks.map((fragment,index)=>{
      const content = chunks.length===1 ? text : fragment;
      const attributes = {...metadata,...(chunks.length>1?{document_id:id,chunk_index:index+1,chunk_count:chunks.length}:{})};
      return {
        id:index===0?id:crypto.randomUUID(),
        vector:vector.name?{...(index===0?existing?.vector:{}),[vector.name]:embeddings[index]}:embeddings[index],
        payload:update ? RagPayload.edit(original,content,attributes,cfg.textField) : RagPayload.build(content,attributes,config)
      };
    });
    await qdrant(ctx, '/points?wait=true', 'PUT', {points});
    if (!update) {storePayload(ctx,config,true);clearCreateDocument();syncPayloadPreview();}
    else loadPoint(points[0],true);
    await refreshAfterMutation(ctx, 'Документ ' + id + (update ? ' обновлён.' : ' создан.') + (points.length>1?' Фрагментов: '+points.length+'.':''));
  }
  on('create', 'Векторизация и создание документа…', () => write(false), cfg.fileUploadTimeoutMs);
  on('update', 'Векторизация и обновление документа…', () => write(true), cfg.fileUploadTimeoutMs);
  on('save-payload', 'Сохранение Payload…', async()=>{
    const ctx=context(), id=pointId(), text=$('text').value, metadata=metadataValue('metadata');
    const point=await read(ctx,id);
    if (!point) throw Error('Документ с этим ID не найден.');
    const original=normalizePayload(ctx,point.payload);
    const payload=RagPayload.edit(original,text,metadata,cfg.textField);
    if (text !== original.text && !confirm('Сохранить изменённый текст с прежним вектором? Результаты поиска будут опираться на старый эмбеддинг.')) return status('Сохранение отменено.');
    await qdrant(ctx,'/points/payload?wait=true','PUT',{points:[id],payload});
    try {
      if ($('id').value === String(id)) loadPoint(await read(ctx,id,true) || {...point,payload},true);
    } finally { await refreshAfterMutation(ctx,'Payload сохранён. Вектор остался прежним.',false); }
  });
  on('delete-import', 'Проверка импорта…', async()=>{
    const ctx=context(), id=pointId(), point=await read(ctx,id);
    const metadata=normalizePayload(ctx,point?.payload).metadata;
    if (typeof metadata.import_id !== 'string' || !metadata.import_id) throw Error('Импорт для этой точки не определён.');
    const filter=RagPayload.metadataFilter('import_id',metadata.import_id,knownPayloads(ctx));
    const shard=point.shard_key == null ? {} : {shard_key:point.shard_key};
    const ids=[];
    let offset;
    do {
      const page=await qdrant(ctx,'/points/scroll','POST',{filter,limit:cfg.pageSize,with_payload:true,with_vector:false,...shard,...(offset == null ? {} : {offset})});
      if (!Array.isArray(page.points)) throw Error('Не удалось проверить состав импорта.');
      for (const candidate of page.points) {
        if (candidate.shard_key !== point.shard_key || normalizePayload(ctx,candidate.payload).metadata.import_id !== metadata.import_id) throw Error('Принадлежность точек импорту неоднозначна. Удалите нужные точки по ID.');
        ids.push(candidate.id);
      }
      offset=page.next_page_offset;
    } while (offset != null);
    if (!ids.includes(id)) throw Error('Точка отсутствует среди записей импорта.');
    if (!confirm('Удалить все точки импорта «' + metadata.import_id + '» (' + ids.length + ')? Действие нельзя отменить.')) return status('Удаление отменено.');
    await qdrant(ctx,'/points/delete?wait=true','POST',{points:ids,...shard});
    clearEditor();
    await refreshAfterMutation(ctx,'Точки импорта удалены.');
  });
  on('delete', 'Проверка документа…', async () => {
    const ctx = context(), id = pointId();
    if (!await read(ctx, id)) throw new Error('Документ с этим ID не найден.');
    if (!confirm('Удалить документ ' + id + ' из коллекции «' + ctx.collection + '»? Действие нельзя отменить.')) { status('Удаление отменено.'); return; }
    await qdrant(ctx, '/points/delete?wait=true', 'POST', {points:[id]});
    clearEditor(); await refreshAfterMutation(ctx, 'Документ ' + id + ' удалён из коллекции «' + ctx.collection + '».');
  });
  on('browse', 'Загрузка документов…', async () => { const count = await browse(context(), null); status('Загружено документов: ' + count + '.'); });
  async function navigateDocuments(page) {
    await browse(context(), documentOffsets[page], page, false);
    status('Загружена страница ' + (page+1) + '.');
  }
  on('next', 'Загрузка следующей страницы…', () => navigateDocuments(documentPage+1));
  on('prev', 'Загрузка предыдущей страницы…', () => navigateDocuments(documentPage-1));
  on('search', 'Векторизация запроса и поиск…', async () => {
    const ctx = context(), query = $('query').value.trim(), limit = integer('top-k', 'Top K', 100);
    if (!query) throw fieldError('query', 'Введите поисковый запрос.');
    const vector = await collectionVector(ctx,'search-vector'), [embedding] = await embedTexts([query],vector,{modelField:'search-model'});
    const result = await qdrant(ctx, '/points/query', 'POST', {query:embedding, limit, with_payload:true, with_vector:false, ...(vector.name ? {using:vector.name} : {})});
    if (!Array.isArray(result.points)) throw new Error('Qdrant вернул неожиданный результат поиска.');
    renderPoints($('results'), result.points, 'По этому запросу документов не найдено.',ctx);
    $('results').hidden=false;
    status('Поиск по всей коллекции «' + ctx.collection + '» завершён. Найдено: ' + result.points.length + '.');
  });
  const checkCluster = () => run('Проверка готовности кластера…', async () => {
    const generation=window.RagConsole?.epoch,signal=controller.signal;
    window.RagConsole?.connecting();
    try {
      const ctx=context(false);
      await request(ctx.base, '/readyz', 'GET', undefined, {'api-key':ctx.key}, ctx.useProxy,signal);
      if(generation!==window.RagConsole?.epoch)return;
      let version;
      try{
        version=await request(ctx.base,'/','GET',undefined,{'api-key':ctx.key},ctx.useProxy,signal,undefined,{
          verify:data=>{
            const value=typeof data?.version==='string'?data.version.trim():'';
            if(!value)throw Error('В ответе Qdrant отсутствует версия.');
            return value;
          }
        });
      }catch(_){ /* The readiness check has already succeeded. */ }
      if(generation!==window.RagConsole?.epoch)return;
      window.RagConsole?.clusterReady(ctx,version);
      status(version?'Готов · Qdrant '+version:'Готов · версия недоступна');
    } catch(error) { if(generation!==window.RagConsole?.epoch)return;window.RagConsole?.connectionFailed(); throw error; }
  }, cfg.timeoutMs, $('check-cluster'));
  const measureEmbedding = (modelField, channel) => embedTexts(['test'],null,{modelField,channel});
  async function retrieve(collection,args,signal) {
    const ctx=context(false);
    if (!collection || !args.query?.trim()) throw Error('Нужны коллекция и query.');
    ctx.collection=collection;ctx.path='/collections/'+encodeURIComponent(collection);
    const limit=args.limit ?? integer('top-k','Top K',100);
    if (!Number.isInteger(limit)||limit<1||limit>100) throw Error('limit: 1–100');
    const vector=await collectionVector(ctx,'search-vector',signal);
    const [embedding]=await embedTexts([args.query],vector,{modelField:'search-model',signal});
    return (await qdrant(ctx,'/points/query','POST',{query:embedding,limit,with_payload:true,...(vector.name?{using:vector.name}:{})},signal)).points;
  }
  window.RagWorkbench = {retrieve,get documentTotal() { return documentTotal; }, loadModels,refreshEmbeddingProviders,get signal() { return controller?.signal; }, cancel: () => controller?.abort(), run, context, qdrant, readPoint:read, loadPoint, browse, resetRecords, refreshAfterMutation, clearEditor, clearCreateDocument, persist, status, pointId, checkCluster, fetchCollections, qdrantProxy, operationValue, embeddingDefault, defaultVectorName:saved.vectorName, embeddingIdentity, measureEmbedding, copyJson};
})();
