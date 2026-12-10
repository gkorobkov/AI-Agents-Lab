// Editable OpenAI-compatible model selector. Fetch only on explicit opening.
(() => {
  let sequence = 0;
  const instances = new WeakMap();
  const capabilityColumns = [
    {ru:'Чат',en:'Chat',page:'chat',keys:'chat text completion'},
    {ru:'Изображения и видео',en:'Image and video',path:'M3 4h18v16H3zm0 13 5-5 4 4 2-2 7 6M16 8h.01',keys:'vision image images image_url video video_url'},
    {ru:'Аудио',en:'Audio',path:'M9 18V5l12-2v13M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0Zm12-2a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z',keys:'audio speech tts stt transcription diarization'},
    {ru:'Инструменты',en:'Tools',page:'tools',keys:'tools function_calling tool_calling tool_calls tool_choice tool_use functions'},
    {ru:'Рассуждения',en:'Reasoning',path:'M8 16a6 6 0 1 1 8 0l-1 2H9zm1 5h6M12 8v3l2 1',keys:'reasoning reasoning_effort thinking'},
    {ru:'Эмбеддинги',en:'Embeddings',page:'rag',keys:'embeddings embedding'}
  ];
  const node = (tag,className,value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value) element.textContent = value;
    return element;
  };
  const icon = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>';
  const capabilityIcons = capabilityColumns.map(({page,path})=>page
    ? parent.document.querySelector('.app-nav-link[data-app-page="' + page + '"] > svg')?.outerHTML ?? ''
    : icon(path));
  function capabilities(model) {
    const {architecture,modalities,capabilities,features} = model;
    const tokens = [model.type,model.modality,architecture?.modality,model.input_modalities,model.output_modalities,architecture?.input_modalities,architecture?.output_modalities,modalities,modalities?.input,modalities?.output,model.supported_parameters,capabilities,features]
      .flat().filter(value => typeof value === 'string').flatMap(value => value.toLowerCase().split(/[^a-z0-9_]+/));
    return capabilityColumns.map(({keys}) => {
      const names = keys.split(' ');
      const flags = [model,capabilities,features].flatMap(source => names.flatMap(key => [source?.['supports_' + key],source?.[key]]));
      if (flags.includes(true)) return true;
      if (flags.includes(false)) return false;
      return names.some(key => tokens.includes(key)) ? true : null;
    });
  }
  function attach(input, options) {
    if (input.closest('.model-picker')) return;
    const ru = () => options.language() === 'ru';
    const text = (r, e) => ru() ? r : e;
    const host = document.createElement('span'); host.className = 'model-picker';
    input.before(host); host.append(input);
    const button = document.createElement('button'); button.type = 'button'; button.className = 'model-picker-trigger';
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    host.append(button);
    const popup = node('div','model-picker-popup');
    popup.hidden = true; popup.id = 'model-picker-' + ++sequence; popup.role = 'grid';
    const metadata = node('aside','model-picker-popup model-picker-metadata');
    metadata.id = popup.id + '-metadata'; metadata.hidden = true; metadata.role = 'dialog';
    document.body.append(popup,metadata);
    input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-controls',popup.id); input.setAttribute('aria-expanded','false');
    input.setAttribute('aria-haspopup','grid');
    button.setAttribute('aria-controls',popup.id); button.setAttribute('aria-expanded','false');
    let controller = null, background = false, ids = [], visible = [], active = -1, opening = 0;
    let modelsById = new Map(), metadataRow, metadataTrigger, metadataTimer, pinned = false;
    function refreshReference() {
      if (!options.catalogOnly) return;
      if (popup.hidden) input.value = options.catalogReference?.() || '';
      input.placeholder = text('Фильтр по названию модели','Filter by model name');
    }
    refreshReference();
    const label = () => { button.title = options.getIds ? text('Выбрать модель', 'Choose model') : text('Загрузить список моделей','Load available models'); button.setAttribute('aria-label',button.title); };
    label();
    function hideMetadata(restoreFocus = false) {
      clearTimeout(metadataTimer);
      metadataRow?.removeAttribute('data-metadata-preview');
      metadataTrigger?.setAttribute('aria-expanded','false');
      metadataRow = metadataTrigger = null;
      pinned = false;
      metadata.hidden = true;
      metadata.replaceChildren();
      if (restoreFocus) input.focus({preventScroll:true});
    }
    function scheduleMetadataClose() {
      clearTimeout(metadataTimer);
      if (!pinned && metadataRow) metadataTimer = setTimeout(hideMetadata,parent.modelMetadataHoverGraceMs);
    }
    function positionMetadata() {
      if (!metadataRow || metadata.hidden) return;
      const frame = popup.getBoundingClientRect(), row = metadataRow.getBoundingClientRect();
      if (row.bottom <= frame.top || row.top >= frame.bottom) return hideMetadata();
      const viewport = window.visualViewport;
      const left = (viewport?.offsetLeft || 0) + 8, top = (viewport?.offsetTop || 0) + 8;
      const right = left + (viewport?.width || innerWidth) - 16, bottom = top + (viewport?.height || innerHeight) - 16;
      const gap = 6, width = Math.min(318,right-left);
      const rightSpace = right-frame.right-gap, leftSpace = frame.left-left-gap;
      metadata.style.width = width + 'px';
      metadata.style.maxHeight = Math.min(280,bottom-top) + 'px';
      if (rightSpace >= width || leftSpace >= width) {
        metadata.style.left = (rightSpace >= width ? frame.right+gap : frame.left-width-gap) + 'px';
        metadata.style.top = Math.max(top,Math.min(row.top,bottom-metadata.offsetHeight)) + 'px';
        return;
      }
      const field = host.getBoundingClientRect();
      let aboveEdge = Math.min(bottom,Math.min(frame.top,field.top)-gap);
      let belowEdge = Math.max(top,Math.max(frame.bottom,field.bottom)+gap);
      if (Math.max(aboveEdge-top,bottom-belowEdge) < 100) {
        if (row.bottom <= field.top) aboveEdge = Math.min(bottom,row.top-gap);
        if (row.top >= field.bottom) belowEdge = Math.max(top,row.bottom+gap);
      }
      const above = aboveEdge-top, below = bottom-belowEdge;
      const useBelow = below >= above;
      metadata.style.maxHeight = Math.max(0,Math.min(240,useBelow ? below : above)) + 'px';
      metadata.style.left = Math.max(left,Math.min(frame.left,right-width)) + 'px';
      metadata.style.top = (useBelow ? belowEdge : aboveEdge-metadata.offsetHeight) + 'px';
    }
    function close(cancelCheck = false) {
      opening++;
      hideMetadata();
      if (controller && (!background || cancelCheck)) {
        controller.abort();
        controller = null;
        options.onResult?.();
      }
      popup.hidden = true;
      refreshReference();
      input.setAttribute('aria-expanded','false'); button.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant');
    }
    function position() {
      if (popup.hidden) return;
      const r = host.getBoundingClientRect(), viewport = window.visualViewport;
      const left = (viewport?.offsetLeft || 0) + 8, top = (viewport?.offsetTop || 0) + 8;
      const right = left + (viewport?.width || innerWidth) - 16, bottom = top + (viewport?.height || innerHeight) - 16;
      const below = bottom-r.bottom-3, above = r.top-top-3;
      const useBelow = below >= Math.min(160,above);
      const width = Math.min(Math.max(r.width,options.getIds ? 200 : 310),right-left);
      popup.style.width = width + 'px';
      popup.style.left = Math.max(left,Math.min(r.left,right-width)) + 'px';
      popup.style.maxHeight = Math.max(0,Math.min(280,useBelow ? below : above)) + 'px';
      popup.style.top = (useBelow ? r.bottom+3 : r.top-popup.offsetHeight-3) + 'px';
      positionMetadata();
    }
    function status(message) {
      popup.replaceChildren(); const node = document.createElement('div'); node.className = 'model-picker-status'; node.role = 'status'; node.textContent = message; popup.append(node); position();
    }
    function select(id) {
      input.value = id; close();
      input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); input.focus();
    }
    const rows = () => popup.querySelectorAll('.model-picker-option');
    const capabilityName = index => text(capabilityColumns[index].ru,capabilityColumns[index].en);
    function describeCapability(index,value) {
      const state = value === true ? text('поддерживается','supported') : value === false ? text('не поддерживается','not supported') : text('нет данных','not reported');
      return capabilityName(index) + ' · ' + state;
    }
    function showMetadata(row,id,keepOpen = false,focus = false) {
      if (pinned && !keepOpen) return;
      if (metadataRow === row) {
        clearTimeout(metadataTimer);
        if (!keepOpen) return;
        if (pinned) return hideMetadata(focus);
      }
      hideMetadata();
      metadataRow = row;
      row.setAttribute('data-metadata-preview','');
      metadataTrigger = row.querySelector('button');
      pinned = keepOpen;
      metadata.toggleAttribute('data-pinned',pinned);
      metadataTrigger.setAttribute('aria-expanded','true');
      metadata.setAttribute('aria-label',text('Параметры модели','Model parameters') + ' ' + id);
      const heading = node('header','model-picker-metadata-heading');
      const name = node('strong','model-picker-identity',id);
      const closeButton = node('button','model-picker-info','×');
      closeButton.type = 'button'; closeButton.title = text('Закрыть','Close');
      closeButton.setAttribute('aria-label',closeButton.title);
      closeButton.onclick = event => hideMetadata(event.detail === 0);
      heading.append(name,closeButton);
      metadata.append(heading);
      const model = modelsById.get(id);
      const features = node('div','model-picker-metadata-capabilities');
      for (const [index,value] of capabilities(model).entries()) {
        if (value === null) continue;
        const feature = node('span','model-picker-feature');
        feature.dataset.state = value ? 'yes' : 'no';
        feature.innerHTML = capabilityIcons[index];
        feature.append(node('span',null,capabilityName(index)));
        feature.title = describeCapability(index,value);
        features.append(feature);
      }
      if (!features.children.length) features.textContent = text('Возможности не указаны','Capabilities not reported');
      const caption = node('div','model-picker-metadata-label',text('Параметры API','API parameters'));
      const pre = node('pre','model-picker-metadata-json');
      metadata.append(features,caption,pre);
      JsonViewer.create({pre,heading:caption,language:options.language}).update(JSON.stringify(model,null,2));
      metadata.hidden = false;
      positionMetadata();
      if (focus) closeButton.focus({preventScroll:true});
    }
    function activate(index) {
      active = index;
      rows().forEach((row,i) => row.setAttribute('aria-selected',String(i === active)));
      const row = rows()[active];
      if (row) {
        input.setAttribute('aria-activedescendant',row.id);
        row.scrollIntoView({block:'nearest'});
        showMetadata(row,visible[active]);
      } else input.removeAttribute('aria-activedescendant');
    }
    function render(filter = '') {
      hideMetadata();
      visible = ids.filter(id => id.toLowerCase().includes(filter.toLowerCase())); active = -1; popup.replaceChildren(); input.removeAttribute('aria-activedescendant');
      if (!visible.length) return status(options.catalogOnly ? text('Модели не найдены.','No models found.') : text('Модели не найдены. Можно ввести имя вручную.','No models found. You can enter a model name manually.'));
      const showFeatures = !options.getIds || visible.some(id => Object.keys(modelsById.get(id)).length > 1);
      const header = node('div','model-picker-row model-picker-column-head');
      header.role = 'row';
      const title = node('span','model-picker-id',text('Модель','Model'));
      title.role = 'columnheader';
      header.append(title);
      if (showFeatures) capabilityIcons.forEach((svg,index) => {
        const cell = node('span','model-picker-capability');
        cell.role = 'columnheader'; cell.title = capabilityName(index); cell.setAttribute('aria-label',cell.title);
        cell.innerHTML = svg;
        header.append(cell);
      });
      const infoHeading = node('span');
      infoHeading.role = 'columnheader'; infoHeading.setAttribute('aria-label',text('Параметры','Parameters'));
      header.append(infoHeading);
      popup.append(header);
      const currentModel = options.catalogOnly ? options.catalogReference?.() : input.value.trim();
      visible.forEach((id,index) => {
        const row = node('div','model-picker-row model-picker-option');
        row.role = 'row'; row.id = popup.id + '-' + index; row.setAttribute('aria-selected','false');
        row.toggleAttribute('data-current-model',id === currentModel);
        const name = node('span','model-picker-id model-picker-identity',id);
        name.role = 'gridcell';
        row.append(name);
        if (showFeatures) capabilities(modelsById.get(id)).forEach((value,i) => {
          const cell = node('span','model-picker-capability');
          cell.role = 'gridcell'; cell.title = describeCapability(i,value); cell.setAttribute('aria-label',cell.title);
          if (value === true) cell.innerHTML = capabilityIcons[i];
          else cell.textContent = value === false ? '−' : '·';
          cell.dataset.state = value === true ? 'yes' : value === false ? 'no' : 'unknown';
          row.append(cell);
        });
        const infoCell = node('span');
        infoCell.role = 'gridcell';
        const info = node('button','model-picker-info');
        info.type = 'button'; info.tabIndex = -1;
        info.title = text('Параметры модели','Model parameters');
        info.setAttribute('aria-label',info.title + ' ' + id);
        info.setAttribute('aria-haspopup','dialog'); info.setAttribute('aria-controls',metadata.id); info.setAttribute('aria-expanded','false');
        info.innerHTML = icon('M12 11v6m0-10h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z');
        info.addEventListener('click',event => { event.stopPropagation(); showMetadata(row,id,true,event.detail === 0); });
        infoCell.append(info); row.append(infoCell);
        row.addEventListener('pointerenter',event => { if (event.pointerType === 'mouse') showMetadata(row,id); });
        row.addEventListener('pointerleave',() => { if (metadataRow === row) scheduleMetadataClose(); });
        if (!options.catalogOnly) {
          row.addEventListener('click',() => { if (getSelection().isCollapsed) select(id); });
        }
        popup.append(row);
      });
      popup.classList.toggle('has-capabilities',showFeatures);
      position();
    }
    async function open(showList = true, catalogFilter = '') {
      if (input.matches(':disabled') || input.readOnly) return;
      if (!showList && background && controller) return;
      close(true); label(); ids = []; visible = []; modelsById.clear(); active = -1;
      if (showList) {
        if (options.catalogOnly) input.value = catalogFilter;
        popup.hidden = false; input.setAttribute('aria-expanded','true'); button.setAttribute('aria-expanded','true');
      }
      if (options.getIds) {
        if (!showList) return;
        const requestId = opening;
        status(text('Загрузка моделей…','Loading models…'));
        try {
          const loaded = await options.getIds();
          if (requestId !== opening || popup.hidden) return;
          for (const item of loaded) {
            const model = typeof item === 'string' ? {id:item} : HttpDebug.clean(item);
            if (model?.id) modelsById.set(model.id,model);
          }
          ids = [...modelsById.keys()];
          render();
        } catch (error) {
          if (requestId === opening && !popup.hidden) status(error.message);
        }
        return;
      }
      const loading = text('Загрузка моделей…','Loading models…');
      if (showList) status(loading);
      options.onResult?.('loading', loading, !showList);
      const request = new AbortController(); controller = request;
      background = !showList;
      const timer = setTimeout(() => request.abort(),options.timeout);
      let entry, finishLog, started;
      try {
        const connection = options.connection();
        const proxyUrl = connection.useProxy ? LocalProxyTransport.getUrl() : null;
        const url = new URL(connection.baseUrl,location.href);
        if (!connection.baseUrl || !['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error(text('Проверьте Base URL API.','Check the API Base URL.'));
        url.pathname = url.pathname.replace(/\/+$/,'').replace(/\/(chat\/completions|embeddings|models)$/,'') + '/models';
        const secret = connection.headers.Authorization?.replace(/^Bearer /i,'');
        const mask = value => secret ? value.split(secret).join('[REDACTED]') : value;
        if (options.onRequest) {
          entry = {providerId:connection.id,request:{method:'GET',url:url.href,headers:HttpDebug.clean(connection.headers)},response:{},startedAt:new Date().toISOString()};
          started = performance.now();
          finishLog = options.onRequest(entry);
        }
        const response = await LocalProxyTransport.fetch(url.href,{method:'GET',headers:connection.headers,signal:request.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'},connection.useProxy);
        if (entry) {
          entry.status = response.status;
          entry.response.headers = HttpDebug.clean(Object.fromEntries([...response.headers].map(([key,value])=>[key,mask(value)])));
        }
        const raw = await response.text();
        if (entry && raw) entry.response.body = mask(raw);
        if (!response.ok) throw new Error('HTTP ' + response.status + '. ' + text('Проверьте Base URL, ключ и доступ к списку моделей.','Check Base URL, API key and access to the model list.'));
        const data = JSON.parse(raw);
        if (controller !== request || (showList && popup.hidden)) return;
        // Ignore results if credentials or endpoint changed while loading.
        const current = options.connection();
        if (current.id !== connection.id || current.baseUrl !== connection.baseUrl || JSON.stringify(current.headers) !== JSON.stringify(connection.headers) || current.useProxy !== connection.useProxy || (proxyUrl && proxyUrl !== LocalProxyTransport.getUrl())) return close(true);
        const models = Array.isArray(data) ? data : data?.data ?? data?.models;
        if (!Array.isArray(models)) throw new Error(text('API вернул некорректный список моделей.','The API returned an invalid model list.'));
        for (const item of models) {
          const model = typeof item === 'string' ? {id:mask(item)} : HttpDebug.clean(JSON.parse(mask(JSON.stringify(item))));
          if (typeof model?.id === 'string' && model.id.trim()) modelsById.set(model.id,model);
        }
        ids = [...modelsById.keys()].sort((a,b) => a.localeCompare(b));
        if (showList) render(options.catalogOnly ? input.value : '');
        options.onResult?.('ready', ids.length + text(' моделей', ' models'), !showList);
      } catch (error) {
        if (controller !== request) {
          if (entry && entry.status == null) entry.status = text('Отменён','Cancelled');
          return;
        }
        const message = request.signal.aborted ? text('Время ожидания истекло. Повторите запрос.','Request timed out. Retry the request.') : error instanceof TypeError ? text('Не удалось загрузить модели. Проверьте сеть, Base URL и CORS сервера.','Could not load models. Check network, Base URL and server CORS.') : error instanceof SyntaxError ? text('API вернул не JSON. Проверьте Base URL.','The API returned non-JSON data. Check Base URL.') : error.message;
        if (entry) {
          entry.status ??= request.signal.aborted ? text('Таймаут','Timeout') : text('Сеть','Network');
          entry.clientIssue = message;
        }
        if (options.onResult?.('error', message, !showList)) {
          controller = null;
          close();
        } else if (showList) status(message);
      } finally {
        clearTimeout(timer);
        if (controller === request) { controller = null; background = false; }
        if (entry) { entry.ms = Math.round(performance.now()-started); finishLog?.(); }
      }
    }
    button.addEventListener('focus',label); button.addEventListener('pointerenter',label);
    button.addEventListener('keydown',event => {
      if (event.key === 'Escape' && !popup.hidden) { event.preventDefault(); close(); }
      if (!popup.hidden && ['ArrowDown','ArrowUp'].includes(event.key)) {
        event.preventDefault(); input.focus({preventScroll:true});
        if (visible.length) activate(event.key === 'ArrowDown' ? 0 : visible.length - 1);
      }
    });
    button.addEventListener('click',event => {
      event.preventDefault();
      if (!popup.hidden) return close();
      open();
      if (event.detail === 0) input.focus({preventScroll:true});
    });
    input.addEventListener('focus',() => {
      if (options.catalogOnly && popup.hidden) input.select();
    });
    input.addEventListener('input',() => {
      if (!popup.hidden && ids.length) render(input.value);
      else if (options.catalogOnly && popup.hidden) open(true,input.value);
    });
    input.addEventListener('keydown',event => {
      if (event.key === 'Escape' && !popup.hidden) {
        event.preventDefault();
        if (!metadata.hidden) hideMetadata(); else close();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); if (popup.hidden) { open(); return; }
        if (visible.length) activate(active < 0 ? (event.key === 'ArrowDown' ? 0 : visible.length - 1) : (active + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length);
      } else if ((event.key === 'Enter' || event.key === 'ArrowRight') && !popup.hidden && active >= 0) {
        event.preventDefault();
        if (event.key === 'ArrowRight') showMetadata(rows()[active],visible[active],true,true);
        else if (options.catalogOnly) showMetadata(rows()[active],visible[active]);
        else select(visible[active]);
      } else if (event.key === 'Tab') close();
    });
    metadata.addEventListener('pointerenter',()=>clearTimeout(metadataTimer));
    metadata.addEventListener('pointerleave',()=>{ if (!metadata.contains(document.activeElement)) scheduleMetadataClose(); });
    metadata.addEventListener('focusin',()=>clearTimeout(metadataTimer));
    metadata.addEventListener('focusout',event => {
      if (!metadata.contains(event.relatedTarget) && !metadata.matches(':hover')) scheduleMetadataClose();
    });
    metadata.addEventListener('keydown',event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); hideMetadata(true); }
    });
    document.addEventListener('pointerdown',event => {
      if (popup.hidden || metadata.contains(event.target)) return;
      if (!host.contains(event.target) && !popup.contains(event.target)) close();
      else if (pinned && !event.target.closest('.model-picker-info')) hideMetadata();
    },true);
    document.addEventListener('app:outside-pointerdown',()=>{ if (!popup.hidden) close(); });
    document.addEventListener('scroll',event => { if (!metadata.contains(event.target)) position(); },true);
    window.addEventListener('resize',position);
    window.visualViewport?.addEventListener('resize',position); window.visualViewport?.addEventListener('scroll',position);
    document.addEventListener('app:pagechange',()=>close(true)); window.addEventListener('pagehide',()=>close(true));
    const reset = () => { close(true); options.onResult?.(); };
    (options.sources || []).forEach(source => { source.addEventListener('input',reset); source.addEventListener('change',reset); });
    const sync = () => { button.disabled = input.disabled || input.readOnly; if (button.disabled) close(); };
    new MutationObserver(sync).observe(input,{attributes:true,attributeFilter:['disabled','readonly']}); sync();
    instances.set(input,{open,close,refreshReference,check:()=>open(false)});
  }
  window.ModelPicker = {
    attach,open:input=>instances.get(input)?.open(),check:input=>instances.get(input)?.check(),
    close:input=>instances.get(input)?.close(true),refreshReference:input=>instances.get(input)?.refreshReference()
  };
  const input = document.getElementById('openai-model');
  const connectionStatus = document.getElementById('openai-model-status');
  if (input) attach(input,{
    catalogOnly:true,
    catalogReference:()=>window.OpenAIAgents?.activeProvider === activeOpenAIProviderId() ? window.OpenAIAgents?.activeModel : '',
    onResult(state, message, background) {
      if (connectionStatus) {
        connectionStatus.textContent = state === 'ready' ? message : state === 'error' && background ? toolHttpText('Ошибка','Error') : '';
        connectionStatus.title = connectionStatus.textContent ? message : '';
      }
      if (state === 'error' && background) showPopup(message,{type:'warn'});
      window.OpenAIProviderManager?.modelState(state);
    },
    onRequest:entry=>window.OpenAIProviderManager?.beginLog(entry),
    language: () => lang,
    connection: () => {
      const config = readOpenAIForm();
      if (!config.apiKey && !isServerOpenAIProfile(config)) throw new Error(t('openaiMissingKey'));
      return {id:activeOpenAIProviderId(),baseUrl:config.baseUrl,headers:openAIRequestHeaders(config),useProxy:config.useProxy};
    },
    timeout: CFG_REQUEST_TIMEOUT_MS,
    sources: [document.getElementById('openai-base-url'),document.getElementById('openai-api-key'),document.getElementById('openai-profile-select'),openAIProxyControl.input]
  });
})();
