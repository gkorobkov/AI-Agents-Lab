(() => {
  const rows = document.getElementById('openai-provider-rows');
  const actions = document.getElementById('openai-profile-row-actions');
  const currentProfile = () => allOpenAIProfiles().find(profile=>profile.id===activeOpenAIProviderId());
  const defaultProfile = () => CFG_OPENAI_PROVIDERS.find(profile=>profile.id===activeOpenAIProviderId());
  const updateNameToggle = ProviderPanel.fieldToggle(document.querySelector('#openai-profile-heading > span'),{
    state:()=>{
      const profile=currentProfile(), defaults=defaultProfile();
      return {defaultValue:defaults?.name,customValue:profile?.nameCustom ?? (profile?.name!==defaults?.name ? profile?.name : undefined),value:profile?.name,scope:profile?.id,visible:Boolean(defaults)};
    },
    apply:mode=>{
      const profile=currentProfile(), defaults=defaultProfile();
      if (!profile || !defaults) return;
      const nameCustom=profile.nameCustom ?? profile.name;
      try {
        OpenAIProviderProfiles.change(profile.id,'update',{name:mode==='custom'?nameCustom:defaults.name,nameCustom:mode==='remove'?undefined:nameCustom});
        if (mode==='remove') return ()=>{
          const current = currentProfile();
          if (current?.id!==profile.id || current.name!==defaults.name || current.nameCustom!==undefined) return;
          try { OpenAIProviderProfiles.change(profile.id,'update',{name:profile.name,nameCustom}); }
          catch (error) { setAutosaveStatus('openai-autosave-status',error.message,'error'); }
        };
      } catch (error) { setAutosaveStatus('openai-autosave-status',error.message,'error'); }
    },
    label:()=>t('openaiProviderProfile'),language:()=>lang
  });
  const readyProviders = new Set();
  const summary = document.getElementById('openai-limits-summary');
  const settings = document.getElementById('openai-provider-settings');
  const bar = settings.closest('.openai-provider-card').querySelector('.openai-toolbar');
  const gear = ProviderPanel.settingsButton(toolHttpText('Настройки провайдеров','Provider settings'), settings.id);
  const connectionState = document.createElement('span');
  connectionState.className = 'panel-connection-state';
  connectionState.setAttribute('role','img');
  bar.append(connectionState,gear);
  function setExpanded(expanded) {
    settings.hidden = !expanded;
    gear.setAttribute('aria-expanded',String(expanded));
  }
  gear.onclick = () => setExpanded(settings.hidden);
  bar.addEventListener('click',event=>{
    if (!event.target.closest('button,a') && getSelection().isCollapsed) setExpanded(settings.hidden);
  });
  setExpanded(true);
  const select = document.getElementById('openai-profile-select');
  const load = document.getElementById('openai-provider-limits-load');
  const limitsAddress = document.getElementById('openai-provider-limits-url');
  const endpoint = document.getElementById('openai-base-url');
  const accountLinks = document.getElementById('openai-provider-account-links');
  const status = document.getElementById('openai-provider-limits-status');
  const result = document.getElementById('openai-provider-limits-result');
  const proxySlot = document.getElementById('openai-provider-limits-proxy');
  const attempts = new Map();
  const logEntries = [];
  const tr = toolHttpText;
  const logTrigger = document.getElementById('openai-provider-limits-logs');
  const log = HttpDebug.attachLog(logTrigger,{
    anchor:logTrigger.parentElement,language:()=>lang,
    entries:()=>logEntries.filter(entry=>entry.providerId===activeOpenAIProviderId())
  });
  const limitsProxyPrefix = 'ai_openai_limits_proxy:';
  const limitsProxy = ProxyControls.addControl(proxySlot,{
    onChange:enabled=>{
      const id = activeOpenAIProviderId();
      if (id) localStorage.setItem(limitsProxyPrefix + id, String(enabled));
      renderLimits();
    }
  });

  function limitsProxyEnabled(profile) {
    if (!profile || isServerOpenAIProfile(profile)) return false;
    const slot = limitsProxyPrefix + profile.id;
    if (localStorage.getItem(slot) === null) localStorage.setItem(slot,String(profile.useProxy === true));
    return localStorage.getItem(slot) === 'true';
  }
  let visibleAttempt, visibleProvider, renderedUsage, tableState, refreshQueued;

  function node(tag,text,className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function renderUsage(data) {
    const locale = lang === 'ru' ? 'ru-RU' : 'en-GB';
    const numbers = new Intl.NumberFormat(locale);
    const dates = new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'medium'});
    const number = value => Number.isFinite(value) ? numbers.format(value) : '—';
    const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? dates.format(new Date(value)) : '';
    const seconds = value => Number.isFinite(value) ? number(value) + tr(' с',' s') : '';
    const yesNo = value => typeof value === 'boolean' ? value ? tr('Да','Yes') : tr('Нет','No') : '';
    const list = values => Array.isArray(values) ? values.map(value=>typeof value==='string'?value:value?.message||value?.title||value?.code).filter(value=>typeof value==='string').join(', ') : '';
    function fact(host,label,value) {
      if (value == null || value === '' || value === '—' || !['string','number'].includes(typeof value)) return;
      const field = node('span',null,'debug-summary-field');
      field.append(node('span',label + ' ', 'debug-field-name'),node('span',value,'debug-field-value'));
      host.append(field);
    }

    const facts = node('div',null,'provider-limits-facts');
    fact(facts,tr('Тариф','Plan'),data.tier);
    fact(facts,tr('Тариф до','Plan expires'),date(data.tier_expires_at));
    fact(facts,tr('Чат доступен','Chat available'),yesNo(data.decision?.can_request));
    fact(facts,tr('Ключ','Key'),[data.key?.name,data.key?.status].filter(Boolean).join(' · '));
    fact(facts,tr('Параллельные запросы · чат','Concurrent requests · chat'),number(data.parallel_limit));
    fact(facts,tr('Параллельные запросы · векторизация','Concurrent requests · embeddings'),number(data.vector?.inflight_limit));
    fact(facts,tr('Дневной расход','Daily usage'),Number.isFinite(data.daily_capacity?.pct_used)?number(data.daily_capacity.pct_used)+'%':'');
    if (data.daily_capacity?.exhausted) fact(facts,tr('Дневной лимит','Daily limit'),tr('Исчерпан','Exhausted'));
    fact(facts,tr('Сброс дневного лимита','Daily reset'),date(data.daily_capacity?.resets_at));
    if (data.night?.enabled) {
      const nightHours = [data.night.window_start_msk,data.night.window_end_msk];
      const hours = nightHours.every(value=>Number.isInteger(value)) ? nightHours.map(value=>String(value).padStart(2,'0')+':00').join('–')+tr(' МСК',' MSK') : '';
      const factor = Number.isFinite(data.night.capacity_factor) ? '×'+number(data.night.capacity_factor) : '';
      fact(facts,tr('Ночное окно','Night window'),[hours,factor,data.night.active?tr('Активно','Active'):''].filter(Boolean).join(' · '));
    }
    if (data.unlimited_volume) fact(facts,tr('Объём','Volume'),tr('Безлимитный','Unlimited'));
    fact(facts,tr('Обновлено','Observed'),date(data.observed_at));
    const alerts = node('div',null,'provider-limits-facts');
    fact(alerts,tr('Блокировки','Blockers'),list(data.decision?.blockers));
    fact(alerts,tr('Уведомления','Notices'),list(data.decision?.notices));
    fact(alerts,tr('Модели заблокированы','Blocked models'),list(data.blocked_models));
    for (const [label,value] of [
      [tr('Повтор через','Retry after'),data.decision?.retry_after_sec],
      [tr('Пауза чата','Chat cooldown'),data.chat?.cooldown_sec],
      [tr('Пауза векторизации','Embeddings cooldown'),data.vector?.cooldown_sec],
      [tr('Пауза аккаунта','Account cooldown'),data.abuse_cooldown_sec]
    ]) if (value > 0) fact(alerts,label,seconds(value));

    const output = document.createDocumentFragment();
    if (facts.childElementCount) output.append(facts);
    if (alerts.childElementCount) output.append(alerts);
    const periods = [
      [tr('Чат · сессия','Chat · session'),data.chat?.session],
      [tr('Чат · неделя','Chat · week'),data.chat?.week],
      [tr('Чат · запросы/мин','Chat · requests/min'),data.chat?.rpm],
      [tr('Векторизация · сессия','Embeddings · session'),data.vector?.session],
      [tr('Векторизация · неделя','Embeddings · week'),data.vector?.week],
      [tr('Векторизация · запросы/мин','Embeddings · requests/min'),{limit:data.vector?.rpm_limit}]
    ].filter(([,quota])=>[quota?.remaining,quota?.limit,quota?.used].some(Number.isFinite));
    if (periods.length) {
      const wrapper = node('div',null,'provider-table-scroll provider-limits-table');
      const table = node('table',null,'provider-table');
      table.setAttribute('aria-label',tr('Остатки лимитов','Remaining limits'));
      const header = table.createTHead().insertRow();
      for (const label of [tr('Лимит','Quota'),tr('Осталось','Remaining'),tr('Всего','Total'),tr('Сброс','Reset')]) {
        const cell = node('th',label);cell.scope='col';header.append(cell);
      }
      const body = table.createTBody();
      for (const [label,quota] of periods) {
        const row = body.insertRow(),heading = node('th',label);
        heading.scope='row';row.append(heading);
        row.insertCell().append(node('strong',number(quota.remaining)));
        row.insertCell().textContent=number(quota.limit);
        row.insertCell().textContent=date(quota.resets_at)||seconds(quota.reset_in_sec)||'—';
      }
      wrapper.append(table);output.append(wrapper);
    }
    if (Array.isArray(data.options) && data.options.length) {
      const options = node('div',null,'provider-limits-options');
      options.append(node('h4',tr('Опции тарифа','Plan options')+' ('+data.options.length+')','connection-title'));
      for (const option of data.options) {
        if (!option || typeof option !== 'object') continue;
        const row = node('div',null,'provider-limits-facts provider-limits-option');
        row.append(node('strong',option.title||option.code||'—'));
        fact(row,tr('Модели','Models'),list(option.models));
        if (Number.isFinite(option.rpm?.limit)) {
          fact(row,tr('Осталось запросов/мин','Requests/min remaining'),number(option.rpm.remaining)+' / '+number(option.rpm.limit));
        }
        fact(row,tr('Параллельные запросы','Concurrent requests'),number(option.inflight_limit));
        if (option.unlimited_volume) fact(row,tr('Объём','Volume'),tr('Безлимитный','Unlimited'));
        options.append(row);
      }
      output.prepend(options);
    }
    return output;
  }

  function renderLimits() {
    const id = activeOpenAIProviderId();
    const profile = allOpenAIProfiles().find(item => item.id === id);
    const entry = attempts.get(id);
    const baseUrl = normalizeOpenAIBaseUrl(endpoint.value);
    const useProxy = limitsProxyEnabled(profile);
    if (limitsProxy.read() !== useProxy) limitsProxy.set(useProxy);
    limitsAddress.textContent = limitsUrl(baseUrl)?.href ?? '—';
    const attempt = entry?.baseUrl === baseUrl && entry?.useProxy === useProxy ? entry : undefined;
    load.disabled = !profile || isServerOpenAIProfile(profile) || attempt?.state === 'pending';
    const failed = Boolean(attempt && (!attempt.request || attempt.clientIssue));
    load.dataset.error = String(failed);
    load.title = failed ? attempt.message : t('openaiProviderLimitsLoad');
    proxySlot.hidden = !profile || isServerOpenAIProfile(profile);
    accountLinks.hidden = !/^https:\/\/api\.neuraldeep\.ru(?:\/|$)/i.test(baseUrl);
    if (visibleProvider !== id) {
      visibleProvider = id;
      log.reset();
    }
    if (visibleAttempt === attempt) return;
    visibleAttempt = attempt;
    updateUsage(attempt);
  }

  function updateUsage(attempt) {
    status.textContent = attempt?.message ?? '';
    if (renderedUsage === attempt?.usage) return;
    renderedUsage = attempt?.usage;
    result.replaceChildren();
    summary.replaceChildren();
    for (const [label,quota] of [[tr('Сессия','Session'),renderedUsage?.chat?.session],[tr('Запр./мин','Req/min'),renderedUsage?.chat?.rpm]]) {
      if (!Number.isFinite(quota?.remaining) || !Number.isFinite(quota?.limit)) continue;
      const item = node('span',null,'limits-summary-item');
      const meter = node('span',null,'limits-summary-track');
      const fill = node('span',null,'limits-summary-fill');
      fill.style.width = Math.max(0,Math.min(100,quota.limit > 0 ? quota.remaining / quota.limit * 100 : 0)) + '%';
      meter.setAttribute('aria-hidden','true');
      meter.append(fill);
      item.append(node('span',label+' '+quota.remaining+'/'+quota.limit),meter);
      summary.append(item);
    }
    if (renderedUsage) result.append(renderUsage(renderedUsage));
  }

  function maskProviderKey(key) {
    if (!key) return '';
    const prefix = key.startsWith('sk-') ? 'sk-' : '';
    const suffix = key.length > prefix.length + 4 ? key.slice(-4) : '';
    return prefix + '****' + suffix;
  }

  function providerKeyCell(id, mask) {
    const cell = node('span',null,'inventory-actions provider-inventory-key');
    cell.append(node('span',mask || '—'));
    if (mask) {
      const copy = node('button',null,'cfg-btn');
      copy.type = 'button';
      copy.title = t('openaiCopyKey');
      copy.setAttribute('aria-label',copy.title);
      copy.append(actions.children[0].querySelector('svg').cloneNode(true));
      copy.onclick = () => {
        const key = OpenAIProviderProfiles.key(id);
        if (!key) return;
        copyText(key).then(()=>toast(t('toastCopiedMsg'))).catch(()=>toast(t('openaiCopyKeyError')));
      };
      cell.append(copy);
    }
    return cell;
  }

  function render() {
    refreshQueued = false;
    const active = activeOpenAIProviderId();
    const profiles = allOpenAIProfiles();
    profiles.forEach(limitsProxyEnabled);
    updateNameToggle();
    ModelPicker.refreshReference(document.getElementById('openai-model'));
    const data = profiles.map(profile => {
      const {id,name,baseUrl} = profile;
      return {
        id, name, url:HttpDebug.clean(baseUrl), active:id === active,
        keyMask:isServerOpenAIProfile(profile) ? '' : maskProviderKey(OpenAIProviderProfiles.key(id)),
        ready:readyProviders.has(id), canDelete:OpenAIProviderProfiles.canDelete(id), pending:InventoryTable.isRemovalPending(rows,id)
      };
    });
    const ready = data.some(profile=>profile.ready);
    connectionState.dataset.state = ready ? 'online' : 'offline';
    const connectionLabel = ready ? tr('Подключение подтверждено хотя бы у одного провайдера','At least one provider connection verified')
      : tr('Подключения провайдеров не подтверждены','No provider connections verified');
    connectionState.title = connectionLabel;
    connectionState.setAttribute('aria-label',connectionLabel);
    const nextState = JSON.stringify([lang,data]);
    if (nextState !== tableState) {
      tableState = nextState;
      InventoryTable.render(rows,data.map(({id,name,url,active,keyMask,ready,canDelete})=>{
        const indicator = node('span',null,'inventory-connection-dot');
        indicator.dataset.ready = String(ready);
        indicator.title = ready ? tr('Подключение подтверждено','Connection verified') : tr('Подключение не проверено','Connection unverified');
        indicator.setAttribute('role','img');
        indicator.setAttribute('aria-label',indicator.title);
        const address = node('span',url || '—','provider-inventory-url');
        if (url) address.title = url;
        return {id,name,active,indicator,cells:[address,providerKeyCell(id,keyMask)],select:()=>selectProfile(id),
          actions:['clone','delete'].map((action,index)=>({
            action, icon:actions.children[index].querySelector('svg'),
            label:t(action==='clone'?'openaiProviderCopy':canDelete?'profileDeleteAction':'profileDeleteProtected'),
            disabled:action==='delete' && !canDelete,
            run:()=>{
              if (action==='delete') {
                if (!OpenAIProviderProfiles.canDelete(id)) return;
                InventoryTable.requestRemoval(rows,{
                  id,name,language:()=>lang,icon:actions.children[index].querySelector('svg'),
                  title:tr('Удалить провайдера «','Delete provider “')+name+tr('»?','”?'),
                  message:tr('Профиль и его ключ будут удалены из браузера. Агентам, которые используют этот профиль, потребуется другой провайдер.','The profile and its key will be removed from this browser. Agents using it will need a different provider.'),
                  run:()=>{
                    OpenAIProviderProfiles.change(id,'delete');
                    localStorage.removeItem(limitsProxyPrefix+id);
                    attempts.delete(id);
                    readyProviders.delete(id);
                  },
                  onChange:refresh,feedback:toast
                });
                return;
              }
              try { selectProfile(OpenAIProviderProfiles.change(id,'clone')); }
              catch (error) { setAutosaveStatus('openai-autosave-status',error.message,'error'); }
            }
          }))
        };
      }));
    }
    for (const id of attempts.keys()) {
      if (!profiles.some(profile => profile.id === id)) attempts.delete(id);
    }
    renderLimits();
  }

  function refresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(render);
  }

  function selectProfile(id) {
    if (!id || id === select.value) return;
    commitOpenAISettings();
    select.value = id;
    select.dispatchEvent(new Event('change', {bubbles:true}));
    refresh();
  }

  endpoint.addEventListener('input', refresh);
  function limitsUrl(baseUrl) {
    try {
      const url = new URL(baseUrl);
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
      url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|embeddings|models|limits)$/, '') + '/limits';
      return url;
    } catch (_) { return null; }
  }

  load.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    refreshLimits();
  });
  async function refreshLimits() {
    if (load.disabled || localStorage.getItem('n8n_consent') !== '1') return;
    const id = activeOpenAIProviderId();
    const profile = allOpenAIProfiles().find(item => item.id === id);
    if (!profile || isServerOpenAIProfile(profile)) return;
    const baseUrl = normalizeOpenAIBaseUrl(endpoint.value);
    const useProxy = limitsProxyEnabled(profile);
    const apiKey = OpenAIProviderProfiles.key(id);
    const previous = attempts.get(id);
    const usage = previous?.baseUrl === baseUrl && previous?.useProxy === useProxy ? previous.usage : undefined;
    const attempt = {baseUrl,useProxy,usage,response:{}};
    attempts.set(id, attempt);
    const url = limitsUrl(baseUrl);
    if (!url) {
      attempt.message = t('openaiInvalidUrl');
      renderLimits();
      return;
    }
    if (!apiKey) {
      attempt.message = t('openaiMissingKey');
      renderLimits();
      return;
    }
    const options = {method:'GET',headers:{Authorization:'Bearer ' + apiKey},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(CFG_REQUEST_TIMEOUT_MS)};
    Object.assign(attempt, {
      providerId:id,
      request:{method:'GET',url:url.href,headers:{Authorization:'[REDACTED]'}},
      startedAt:new Date().toISOString(), state:'pending',
      message:tr('Загрузка лимитов…','Loading limits…')
    });
    const finishLog = beginLog(attempt);
    const started = performance.now();
    renderLimits();
    try {
      const response = await LocalProxyTransport.fetch(url.href, options, useProxy);
      attempt.status = response.status;
      const mask = value => {
        if (typeof value === 'string') return value.split(apiKey).join('[REDACTED]');
        if (Array.isArray(value)) return value.map(mask);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item]) => [mask(key),mask(item)]));
        return value;
      };
      attempt.response.headers = mask(HttpDebug.clean(Object.fromEntries(response.headers)));
      const raw = await response.text();
      let parsed;
      try { parsed = JSON.parse(raw); } catch (_) {}
      if (raw) attempt.response.body = mask(HttpDebug.clean(parsed ?? raw));
      if ([404,405,501].includes(response.status)) attempt.clientIssue = toolHttpText('API провайдера не предоставляет этот запрос лимитов.','The provider API does not expose this limits endpoint.');
      else if (!response.ok) attempt.clientIssue = toolHttpText('Запрос лимитов завершился ошибкой.','The limits request failed.');
      else if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) attempt.clientIssue = tr('API вернул ответ без данных лимитов JSON.','The API did not return JSON limits data.');
      else if (parsed.schema === 1 || parsed.chat || parsed.vector) attempt.usage = attempt.response.body;
      else attempt.clientIssue = tr('API вернул незнакомый формат лимитов. Ответ доступен в view logs.','The API returned an unfamiliar limits format. See the response in view logs.');
      attempt.message = attempt.clientIssue || tr('Лимиты получены.','Limits received.');
    } catch (_) {
      if (attempt.status == null) attempt.status = options.signal.aborted ? tr('Таймаут','Timeout') : tr('Сеть','Network');
      attempt.clientIssue = options.signal.aborted ? tr('Превышено время ожидания.','Request timed out.')
        : useProxy ? tr('Ответ через прокси недоступен. Проверьте индикатор прокси и журнал.','No response through the proxy. Check the proxy indicator and log.')
        : tr('Прямой запрос не получил ответ. Если API недоступен из браузера, включите use Proxy.','The direct request received no response. Enable use Proxy if the browser cannot reach the API.');
      attempt.message = attempt.clientIssue;
    } finally {
      attempt.ms = Math.round(performance.now() - started);
      attempt.state = 'finished';
      if (visibleAttempt === attempt) updateUsage(attempt);
      renderLimits();
      finishLog();
    }
  }

  function beginLog(entry) {
    logEntries.unshift(entry);
    logEntries.splice(CFG_REQUEST_LOG_MAX);
    log.refresh();
    return log.refresh;
  }

  function keyChanged(id) {
    readyProviders.delete(id);
    attempts.delete(id);
    refresh();
  }
  window.addEventListener('storage', event => {
    const prefix = OpenAIProviderProfiles.keyStorageSlot('');
    if (event.key?.startsWith(prefix)) keyChanged(event.key.slice(prefix.length));
    if (event.key === limitsProxyPrefix + activeOpenAIProviderId()) renderLimits();
  });
  window.OpenAIProviderManager = {refresh,refreshLimits,beginLog,keyChanged,open:()=>setExpanded(true),modelState(state) {
    const id = activeOpenAIProviderId();
    if (state === 'ready') readyProviders.add(id);
    else if (state === 'error') readyProviders.delete(id);
    refresh();
  }};
  refresh();
})();
