// Persistent panels are positioned with CSS, never detached or reloaded on switching.
(() => {
  const assetVersion = new URL(document.currentScript.src).searchParams.get('v');
  function panelURL(path) {
    const url = new URL(path, location.href);
    if (assetVersion) url.searchParams.set('v', assetVersion);
    return url.href;
  }
  const workspace = document.createElement('main');
  workspace.id = 'workspace';
  document.querySelector('body > header').after(workspace);
  const definitions = {
    rag: ['RAG · базы знаний', 'RAG · knowledge bases', 'rag.html'],
    chat: ['Чат', 'Chat'], settings: ['Настройки API', 'API settings'],
    labs: ['Лабы', 'Labs', 'labs.html'], tools: ['Библиотека Tools', 'Tool library', 'tools.html'], mcp: ['Библиотека MCP', 'MCP library', 'mcp.html'], help: ['Помощь', 'Help', 'documentation.html'], docs: ['Доки', 'Docs', 'docs.html'], documentation: ['Документация', 'Documentation', 'documentation.html']
  };
  const navigationLinks = [...document.querySelectorAll('header > .app-nav-link')];
  const navigationOrder = [...new Set(CFG_HEADER_NAV_ORDER)].filter(id => navigationLinks.some(link => link.dataset.appPage === id));
  navigationLinks.forEach(link => { if (!navigationOrder.includes(link.dataset.appPage)) navigationOrder.push(link.dataset.appPage); });
  const navigationAnchor = document.createComment('navigation');
  const firstLink = navigationLinks[0];
  firstLink.previousElementSibling.before(navigationAnchor);
  navigationOrder.forEach(id => {
    const link = navigationLinks.find(link => link.dataset.appPage === id);
    const divider = link.previousElementSibling;
    if (divider?.classList.contains('app-nav-divider')) navigationAnchor.before(divider);
    navigationAnchor.before(link);
  });
  navigationAnchor.remove();
  const panels = {};
  let slots = ['chat', null];
  let panelHistories = [{ entries: [], cursor: -1 }, { entries: [], cursor: -1 }];
  const normalizeHistoryLimit = value => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 50 ? Number(value) : CFG_PANEL_HISTORY_LIMIT;
  let panelHistoryLimit = normalizeHistoryLimit(localStorage.getItem('ai_panel_history_limit') || CFG_PANEL_HISTORY_LIMIT);
  const historyInput = document.getElementById('panel-history-limit');
  historyInput.value = panelHistoryLimit;
  function trimPanelHistory(state) {
    const excess = state.entries.length - panelHistoryLimit;
    if (excess <= 0) return;
    const before = Math.min(excess, state.cursor);
    state.entries.splice(0, before); state.cursor -= before;
    state.entries.splice(panelHistoryLimit);
  }
  function recordPanelHistory() {
    slots.forEach((id, index) => {
      if (!id) return;
      const state = panelHistories[index];
      const entry = { id, mode: id === 'settings' ? transportMode : '' };
      const current = state.entries[state.cursor];
      if (current?.id === entry.id && current.mode === entry.mode) return;
      state.entries.splice(state.cursor + 1);
      state.entries.push(entry); state.cursor = state.entries.length - 1;
      trimPanelHistory(state);
    });
  }
  function navigatePanelHistory(index, direction) {
    const state = panelHistories[index];
    const cursor = state.cursor + direction;
    const entry = state.entries[cursor];
    if (!entry) return;
    const previous = slots[index];
    const other = 1 - index;
    if (slots[other] === entry.id) slots[other] = previous;
    state.cursor = cursor;
    slots[index] = entry.id; activePanel = entry.id;
    if (entry.id === 'settings') {
      if (entry.mode !== transportMode) setTransport(entry.mode);
      prepareSettings(entry.mode);
    }
    render(); panels[entry.id].head.querySelector(direction < 0 ? '.workspace-back' : '.workspace-forward')?.focus();
  }
  let side = localStorage.getItem('ai_panel_side') === 'start' ? 'start' : 'end';
  const layoutNames = ['left', 'right', 'single'];
  const configuredOrder = typeof CFG_PANEL_LAYOUT_ORDER !== 'undefined' ? CFG_PANEL_LAYOUT_ORDER : [];
  const layoutOrder = Array.isArray(configuredOrder) && configuredOrder.length === 3 && layoutNames.every(name => configuredOrder.includes(name))
    ? configuredOrder : ['right', 'left', 'single'];
  const nextLayoutStep = () => layoutNames.indexOf(layoutOrder[(layoutOrder.indexOf(layoutNames[layoutStep]) + 1) % layoutOrder.length]);
  const savedLayout = localStorage.getItem('ai_panel_layout_v2');
  const legacyLayout = localStorage.getItem('ai_panel_layout');
  let layoutStep = /^[0-2]$/.test(savedLayout || '') ? Number(savedLayout)
    : /^[0-3]$/.test(legacyLayout || '') ? (Number(legacyLayout) % 2 ? 2 : Number(legacyLayout) === 2 ? 0 : 1)
    : localStorage.getItem('ai_panel_side') === 'start' ? 0
    : localStorage.getItem('ai_panel_side') === 'end' ? 1
    : layoutNames.indexOf(layoutOrder[0]);
  let singlePanel = layoutStep === 2;
  if (!singlePanel) side = layoutStep === 0 ? 'start' : 'end';
  let activePanel = 'chat';
  let ratio = 50;
  const mobile = matchMedia('(max-width: 640px)');
  const initialized = new Set();
  const scrollPositions = new Map();
  const frameScrollPositions = new Map();
  const text = (ru, en) => lang === 'ru' ? ru : en;
  const label = id => id === 'settings' && transportMode === 'openai' ? t('openaiSettingsTitle') : text(...definitions[id]);
  const button = (caption, action) => {
    const el = document.createElement('button');
    el.type = 'button'; el.textContent = caption; el.onclick = action;
    return el;
  };
  const icon = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const panelIcons = {
    chat: document.querySelector('[data-app-page="chat"] svg').outerHTML,
    labs: document.querySelector('[data-app-page="labs"] svg').outerHTML,
    settings: document.querySelector('#mode-settings-btn svg').outerHTML,
    tools: document.querySelector('[data-app-page="tools"] svg').outerHTML,
    mcp: document.querySelector('[data-app-page="mcp"] svg').outerHTML,
    rag: document.querySelector('[data-app-page="rag"] svg').outerHTML,
    help: document.querySelector('[data-app-page="help"] svg').outerHTML,
    docs: document.querySelector('[data-app-page="docs"] svg').outerHTML,
    documentation: icon('<path d="M4 3h11l5 5v13H4zM14 3v6h6M8 13h8M8 17h6"/>')
  };
  const actionIcons = {
    maximize: icon('<path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>'),
    close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
    swap: icon('<path d="M3 8h18l-4-4M21 16H3l4 4"/>')
  };
  const iconButton = (markup, caption, action, className) => {
    const el = button('', action); el.innerHTML = markup;
    el.title = caption; el.setAttribute('aria-label', caption); el.className = className;
    return el;
  };
  const chatNavigation = document.querySelector('header > .app-nav-link[data-app-page="chat"]');
  const chatNavigationGroup = document.createElement('span');
  chatNavigationGroup.className = 'app-nav-chat-group';
  chatNavigation.before(chatNavigationGroup);
  const headerSettings = iconButton(panelIcons.settings, label('settings'), toggleActiveSettings, 'icon-btn header-chat-settings');
  headerSettings.id = 'header-chat-settings-btn';
  headerSettings.setAttribute('aria-controls', 'webhook-settings');
  chatNavigationGroup.append(chatNavigation, document.getElementById('header-transport-toggle'), headerSettings);
  const settingsSource = document.getElementById('mode-settings-btn');
  const syncHeaderSettings = () => {
    ['aria-controls', 'aria-expanded', 'disabled'].forEach(attr => settingsSource.hasAttribute(attr)
      ? headerSettings.setAttribute(attr, settingsSource.getAttribute(attr)) : headerSettings.removeAttribute(attr));
    headerSettings.title = label('settings'); headerSettings.setAttribute('aria-label', headerSettings.title);
  };
  new MutationObserver(syncHeaderSettings).observe(settingsSource, { attributes:true });
  syncHeaderSettings();
  Object.entries(definitions).forEach(([id, definition]) => {
    const panel = document.createElement('section');
    panel.className = 'workspace-panel'; panel.dataset.panel = id; panel.hidden = true;
    const head = document.createElement('div'); head.className = 'workspace-panel-head'; head.tabIndex = -1;
    const content = document.createElement('div'); content.className = 'workspace-panel-content';
    panel.append(head, content); workspace.append(panel);
    panels[id] = { panel, head, content };
    if (definition[2]) {
      const frame = document.createElement('iframe'); frame.title = label(id);
      frame.addEventListener('load', () => {
        syncTheme(); window.appMetrika?.bindClicks(frame.contentDocument, id);
        const frameDocument = frame.contentDocument;
        frameDocument?.addEventListener('pointerdown',()=>sendOutsidePointer(frameDocument),true);
        frame.contentWindow.addEventListener('scroll', () => {
          if (!panel.hidden && frame.clientHeight) frameScrollPositions.set(frame, [frame.contentWindow.scrollX, frame.contentWindow.scrollY]);
        }, { passive: true });
      });
      content.append(frame); panels[id].frame = frame;
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    FieldHelp.attach(document.getElementById('tool-chain-help'));
    document.querySelectorAll('#tool-chain-controls > .chain-hand-icon, #tool-chain-controls > .chain-auto-icon').forEach(icon => {
      icon.tabIndex = 0; icon.removeAttribute('aria-hidden'); FieldHelp.attach(icon);
    });
  }, { once: true });
  const composerContext = document.createElement('div');
  composerContext.id = 'composer-context';
  composerContext.append(document.getElementById('composer-destination'), document.getElementById('header-webhook-controls'), document.getElementById('composer-endpoint'), document.getElementById('tool-chain-controls'));
  composerContext.querySelector('#composer-endpoint').append(document.getElementById('connection-summary-dot'));
  document.getElementById('connection-summary').hidden = true;
  panels.chat.content.append(document.getElementById('messages'), document.getElementById('composer-validation'), composerContext, document.getElementById('input-area'));
  document.querySelectorAll('.transport-settings-panel').forEach(panel => panels.settings.content.append(panel));
  const scrollable = [document.getElementById('messages'), ...document.querySelectorAll('.transport-settings-panel')];
  scrollable.forEach(el => el.addEventListener('scroll', () => {
    if (el.clientHeight) scrollPositions.set(el, el.scrollTop);
  }));
  const sideButton = button('', () => {
    layoutStep = nextLayoutStep();
    singlePanel = layoutStep === 2;
    if (!singlePanel) side = layoutStep === 0 ? 'start' : 'end';
    localStorage.setItem('ai_panel_layout_v2', String(layoutStep));
    localStorage.setItem('ai_panel_side', side);
    refreshLabels();
    toast(singlePanel ? text('Новое окно на ВЕСЬ экран', 'New window FULL SCREEN') : side === 'start' ? text('Новое окно СЛЕВА', 'New window on the LEFT') : text('Новое окно СПРАВА', 'New window on the RIGHT'));
  });
  sideButton.id = 'panel-side-btn'; sideButton.className = 'icon-btn';
  document.getElementById('btn-debug-toggle').before(sideButton);
  const separator = document.createElement('div');
  separator.id = 'workspace-separator'; separator.tabIndex = 0;
  separator.setAttribute('role', 'separator');
  separator.setAttribute('aria-valuemin', '25'); separator.setAttribute('aria-valuemax', '75');
  workspace.append(separator);
  function sendOutsidePointer(source) {
    if (source !== document) document.dispatchEvent(new Event('app:outside-pointerdown'));
    for (const {frame} of Object.values(panels)) {
      const target = frame?.contentDocument;
      if (target && target !== source) target.dispatchEvent(new Event('app:outside-pointerdown'));
    }
  }
  document.addEventListener('pointerdown',()=>sendOutsidePointer(document),true);

  function syncTheme() {
    Object.values(panels).forEach(({ frame }) => {
      if (frame?.contentDocument) frame.contentDocument.documentElement.dataset.theme = document.documentElement.dataset.theme;
    });
  }
  // Keep the five essential controls, then restore optional controls by priority.
  function visiblePanelControls(pageOrder, current, capacity) {
    const required = ['back', current, 'swap', 'maximize', 'close'];
    const currentIndex = pageOrder.indexOf(current);
    const nearby = pageOrder.filter(page => page !== current).sort((a,b) =>
      Math.abs(pageOrder.indexOf(a) - currentIndex) - Math.abs(pageOrder.indexOf(b) - currentIndex));
    const optional = ['layout', ...nearby, 'forward'];
    return new Set([...required, ...optional.slice(0, Math.max(0, capacity - required.length))]);
  }
  function fitPanelHeader(head) {
    if (!head.clientWidth) return;
    const buttons = [...head.querySelectorAll('button[data-fit-key]')];
    const current = head.querySelector('.workspace-switch[aria-current="page"]');
    if (!current || !buttons.length) return;
    const style = getComputedStyle(head);
    const gap = parseFloat(style.columnGap) || 0;
    const available = head.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const buttonWidth = current.getBoundingClientRect().width || parseFloat(getComputedStyle(current).width);
    if (!buttonWidth) return;
    const capacity = Math.max(5, Math.floor((available + gap) / (buttonWidth + gap)));
    const order = buttons.filter(button => button.classList.contains('workspace-switch')).map(button => button.dataset.fitKey);
    const visible = visiblePanelControls(order, current.dataset.fitKey, capacity);
    const title = head.querySelector('strong');
    // Keep the caption only when the complete toolbar and its title fit comfortably.
    title.hidden = false;
    const titleWidth = title.scrollWidth;
    title.hidden = !(capacity >= buttons.length && available >= buttons.length * (buttonWidth + gap) + titleWidth);
    for (const button of buttons) {
      const hide = !visible.has(button.dataset.fitKey);
      if (hide && button === document.activeElement) head.focus();
      button.hidden = hide;
    }
  }
  const headerObserver = new ResizeObserver(entries => {
    for (const {target} of entries) fitPanelHeader(target);
  });
  function refreshLabels() {
    const position = mobile.matches ? (side === 'start' ? text('сверху', 'above') : text('снизу', 'below')) : (side === 'start' ? text('слева', 'on the left') : text('справа', 'on the right'));
    const nextLayout = nextLayoutStep();
    const nextCaption = nextLayout === 2 ? text('новое окно на ВЕСЬ экран', 'new window FULL SCREEN') : nextLayout === 0 ? text('новое окно СЛЕВА', 'new window on the LEFT') : text('новое окно СПРАВА', 'new window on the RIGHT');
    const currentCaption = singlePanel ? text('новое окно на ВЕСЬ экран', 'new window FULL SCREEN') : side === 'start' ? text('новое окно СЛЕВА', 'new window on the LEFT') : text('новое окно СПРАВА', 'new window on the RIGHT');
    sideButton.title = text('Режим окон: ', 'Window mode: ') + currentCaption + '\n' + text('Переключить на: ', 'Switch to: ') + nextCaption;
    sideButton.dataset.layout = singlePanel ? 'single' : side;
    sideButton.setAttribute('aria-label', sideButton.title);
    const fill = singlePanel ? '' : `<rect x="${side === 'start' ? 4 : 14}" y="4" width="6" height="8" fill="currentColor" stroke="none"/><path d="M12 2v12"/>`;
    sideButton.innerHTML = `<svg viewBox="0 0 24 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2" y="2" width="20" height="12" rx="1.2"/>${fill}</svg>`;
    Object.entries(panels).forEach(([id, { panel, head, frame }]) => {
      if (frame) frame.title = label(id);
      head.replaceChildren();
      const title = document.createElement('strong'); title.innerHTML = panelIcons[id];
      const caption = document.createElement('span'); caption.textContent = label(id);
      title.append(caption); title.title = label(id); head.append(title);
      panel.setAttribute('aria-label', label(id));
      const historyIndex = slots.indexOf(id);
      const state = panelHistories[historyIndex];
      [-1, 1].forEach(direction => {
        const caption = direction < 0 ? text('Назад в этой панели', 'Back in this panel') : text('Вперёд в этой панели', 'Forward in this panel');
        const markup = icon(direction < 0 ? '<path d="M19 12H5m7-7-7 7 7 7"/>' : '<path d="M5 12h14m-7-7 7 7-7 7"/>');
        const control = iconButton(markup, caption, () => navigatePanelHistory(historyIndex, direction), direction < 0 ? 'workspace-back' : 'workspace-forward');
        control.dataset.fitKey = direction < 0 ? 'back' : 'forward';
        control.disabled = !state || !state.entries[state.cursor + direction];
        head.append(control);
      });
      const pageOrder = navigationOrder.flatMap(candidate => candidate === 'chat' ? ['chat', 'settings'] : [candidate]);
      if (!pageOrder.includes(id)) pageOrder.push(id);
      pageOrder.forEach(candidate => {
        const split = slots.filter(Boolean).length > 1;
        const target = split ? slots.indexOf(id) : undefined;
        const hint = label(candidate);
        const switcher = iconButton(panelIcons[candidate], hint, () => {
          open(candidate, target); panels[candidate].head.focus();
        }, 'workspace-switch');
        switcher.dataset.page = candidate;
        switcher.dataset.fitKey = candidate;
        if (candidate === id) switcher.setAttribute('aria-current', 'page');
        switcher.disabled = slots.includes(candidate);
        if (switcher.disabled) {
          switcher.title = text('Уже открыто: ', 'Already open: ') + label(candidate);
          switcher.setAttribute('aria-label', switcher.title);
        }
        head.append(switcher);
      });
      const split = slots.filter(Boolean).length > 1;
      const swap = iconButton(actionIcons.swap, text('Поменять панели местами', 'Swap panels'), () => {
        slots.reverse(); panelHistories.reverse(); ratio = 100 - ratio; render(); head.focus();
      }, 'workspace-swap');
      swap.disabled = !split;
      const maximize = iconButton(actionIcons.maximize, text('На всю рабочую область: ', 'Fill workspace: ') + label(id), () => {
        activePanel = id; panelHistories = [panelHistories[slots.indexOf(id)], { entries: [], cursor: -1 }]; slots = [id, null]; render(); head.focus();
      }, 'workspace-maximize');
      maximize.disabled = !split;
      const collapse = iconButton(actionIcons.close, text('Закрыть панель: ', 'Close panel: ') + label(id), () => {
        close(id);
        const remaining = slots.find(Boolean);
        (remaining ? panels[remaining].head : document.querySelector('[data-app-page="chat"]')).focus();
      }, 'workspace-collapse');
      collapse.disabled = !split;
      const layout = iconButton(sideButton.innerHTML, sideButton.title, () => {
        activePanel = id; sideButton.click();
        panels[id].head.querySelector('.workspace-layout')?.focus();
      }, 'workspace-layout');
      layout.dataset.layout = sideButton.dataset.layout;
      layout.dataset.fitKey = 'layout';
      swap.dataset.fitKey = 'swap';
      maximize.dataset.fitKey = 'maximize';
      collapse.dataset.fitKey = 'close';
      head.append(layout, swap, maximize, collapse);
      fitPanelHeader(head);
      headerObserver.observe(head);
    });
    separator.setAttribute('aria-label', text('Размер областей', 'Panel sizes'));
    separator.setAttribute('aria-orientation', mobile.matches ? 'horizontal' : 'vertical');
  }
  function prepareSettings(mode) {
    if (initialized.has(mode)) return;
    api.preparing = true;
    try {
      if (mode === 'openai') openOpenAISettings(false);
      else if (mode === 'demo') openDemoSettings();
      else openWebhookSettings();
      initialized.add(mode);
    } finally { api.preparing = false; }
  }
  function render() {
    recordPanelHistory();
    Object.values(panels).forEach(({ panel, frame }) => {
      if (frame?.contentWindow && !panel.hidden && frame.clientHeight) frameScrollPositions.set(frame, [frame.contentWindow.scrollX, frame.contentWindow.scrollY]);
    });
    scrollable.forEach(el => { if (el.clientHeight) scrollPositions.set(el, el.scrollTop); });
    const split = slots.filter(Boolean).length === 2;
    workspace.dataset.split = String(split);
    const chatVisible = slots.includes('chat') || slots.includes('settings');
    document.getElementById('header-transport-toggle').classList.toggle('chat-closed', !chatVisible);
    workspace.style.setProperty('--workspace-ratio', ratio + '%');
    separator.hidden = !split; separator.setAttribute('aria-valuenow', String(ratio));
    Object.entries(panels).forEach(([id, { panel, frame }]) => {
      const index = slots.indexOf(id); panel.hidden = index < 0;
      panel.style.gridArea = index < 0 ? '' : split && index === 1 ? 'second' : 'first';
      if (index >= 0 && frame && !frame.hasAttribute('src')) frame.src = panelURL(definitions[id][2] + '?embedded=1');
    });
    document.querySelectorAll('.transport-settings-panel').forEach(panel => {
      const visible = slots.includes('settings') && panel.id === transportMode + '-settings';
      panel.classList.toggle('open', visible); panel.setAttribute('aria-hidden', String(!visible));
    });
    document.getElementById('mode-settings-btn').setAttribute('aria-expanded', String(slots.includes('settings')));
    scrollable.forEach(el => { if (el.clientHeight && scrollPositions.has(el)) el.scrollTop = scrollPositions.get(el); });
    document.querySelectorAll('a[data-app-page]').forEach(link => {
      if (slots.includes(link.dataset.appPage)) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    Object.values(panels).forEach(({ panel, frame }) => {
      if (frame && !panel.hidden && frame.clientHeight && frameScrollPositions.has(frame)) {
        const [left, top] = frameScrollPositions.get(frame);
        frame.contentWindow.scrollTo({ left, top, behavior: 'instant' });
      }
    });
    refreshLabels(); document.dispatchEvent(new Event('app:pagechange'));
  }
  function open(id, target) {
    if (!definitions[id]) id = 'chat';
    activePanel = id;
    if (slots.includes(id) && !(singlePanel && slots.filter(Boolean).length > 1)) {
      panels[id].panel.animate([{ outline: '2px solid var(--accent2)' }, { outline: '2px solid transparent' }], { duration: 600 });
      return;
    }
    if (id === 'settings') prepareSettings(transportMode);
    if (singlePanel) slots = [id, null];
    else if (target === undefined || target < 0) {
      target = side === 'start' ? 0 : 1;
      if (slots.filter(Boolean).length === 1) {
        const current = slots.find(Boolean);
        const currentHistory = panelHistories[slots.indexOf(current)];
        const newHistory = { entries: [], cursor: -1 };
        panelHistories = target === 0 ? [newHistory, currentHistory] : [currentHistory, newHistory];
        slots = target === 0 ? [id, current] : [current, id];
      } else slots[target] = id;
    } else slots[target] = id;
    render();
  }
  function close(id) {
    if (!slots.includes(id) || slots.filter(Boolean).length < 2) return;
    const remaining = slots.find(candidate => candidate && candidate !== id) || null;
    panelHistories = [panelHistories[slots.indexOf(remaining)], { entries: [], cursor: -1 }];
    slots = [remaining, null];
    render();
  }
  const api = window.appWorkspace = {
    preparing: false, open, refreshLabels,
    setHistoryLimit(value) {
      panelHistoryLimit = normalizeHistoryLimit(value);
      historyInput.value = panelHistoryLimit;
      localStorage.setItem('ai_panel_history_limit', String(panelHistoryLimit));
      panelHistories.forEach(trimPanelHistory); refreshLabels();
    },
    openBeside(id, sourceWindow) {
      if (!definitions[id]) return;
      const sourceId = typeof sourceWindow === 'string' ? sourceWindow : Object.keys(panels).find(key => panels[key].frame?.contentWindow === sourceWindow);
      if (!sourceId || sourceId === id) return;
      const sourceIndex = slots.indexOf(sourceId);
      if (sourceIndex < 0) return;
      slots = sourceIndex === 0 ? [sourceId, id] : [id, sourceId];
      activePanel = id; render();
      panels[id].head.focus();
    },
    setLabLocation(id) {
      const url = new URL(location.href);
      url.searchParams.set('page', 'labs'); url.searchParams.set('lab', id); url.hash = '';
      history.replaceState({ page: 'labs' }, '', url);
    },
    openSettings(mode, options = {}) {
      if (mode !== transportMode) setTransport(mode);
      prepareSettings(mode);
      if (mode === 'openai' && options.profile && options.profile !== localStorage.getItem('ai_openai_active_profile') && allOpenAIProfiles().some(profile => profile.id === options.profile)) {
        commitOpenAISettings();
        document.getElementById('openai-profile-select').value = options.profile;
        loadOpenAIProfile(options.profile);
      }
      if (mode === 'openai' && options.profile) window.OpenAIProviderManager?.open();
      if (options.sourceWindow) api.openBeside('settings', options.sourceWindow);
      else if (options.beside && panels[options.beside]?.frame) {
        if (!slots.includes(options.beside)) open(options.beside);
        api.openBeside('settings', panels[options.beside].frame.contentWindow);
      } else open('settings');
      if (options.field) {
        // At startup the agent editor replaces native selects after navigation initializes.
        const reveal = () => {
          if (!slots.includes('settings')) return;
          const target = document.getElementById(options.field);
          if (target?.id === 'openai-request-preview') {
            target.open = true;
            const summary = target.querySelector('summary');
            api.highlightField(summary, {scroll:false});
            // Show the preview contents along with the heading, even in a short split panel.
            summary.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
          } else {
            api.highlightField(target?.tagName === 'DETAILS' ? target.querySelector('summary') : options.field);
          }
        };
        if (localStorage.getItem('n8n_consent') !== '1') document.addEventListener('app:consent',reveal,{once:true});
        else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',reveal,{once:true});
        else reveal();
      }
    },
    highlightHelp(action, sourceWindow) {
      const targets = {
        modes: '#header-transport-select-trigger, #header-transport-select-menu, #transport-select-trigger, #transport-select-menu, #composer-transport-select-trigger',
        settings: '#mode-settings-btn, #header-chat-settings-btn, #composer-mode-settings-btn, .workspace-switch[data-page="settings"]',
        webhook: '#header-webhook-url',
        layout: '#panel-side-btn, .workspace-layout',
        menu: '#burger-btn', debug: '#btn-debug-toggle', clear: '#btn-clear', language: '#lang-btn', theme: '#theme-btn',
        'nav-help': 'header [data-app-page="help"]', 'nav-docs': 'header [data-app-page="docs"]', 'nav-chat': 'header .app-nav-link[data-app-page="chat"]', 'nav-labs': 'header [data-app-page="labs"]', 'nav-tools': 'header [data-app-page="tools"]', 'nav-mcp': 'header [data-app-page="mcp"]', 'nav-rag': 'header [data-app-page="rag"]',
        'panel-history': '.workspace-back, .workspace-forward', 'panel-pages': '.workspace-switch', 'panel-swap': '.workspace-swap', 'panel-layout': '.workspace-layout', 'panel-maximize': '.workspace-maximize', 'panel-close': '.workspace-collapse'
      };
      for (const page of ['help','docs','chat','labs','tools','mcp','rag','settings']) targets['panel-page-'+page]='.workspace-switch[data-page="'+page+'"]';
      Object.assign(targets,{'panel-back':'.workspace-back','panel-forward':'.workspace-forward',send:'#send-btn',suggestions:'#suggestions-btn',message:'#msg-input'});
      if (['send','suggestions','message'].includes(action) && !slots.includes('chat')) api.openBeside('chat', sourceWindow || 'help');
      // Only the splitter requires two panels to exist. Disabled panel buttons are still valid highlight targets.
      if (action === 'separator') {
        if (slots.filter(Boolean).length < 2) api.openBeside('chat', sourceWindow || 'help');
        api.highlightField(separator, {reveal:false,focus:false}); return;
      }
      if (!targets[action]) return;
      // Highlight controls without activating them, including the transport selector.
      const fields = [...document.querySelectorAll(targets[action])].filter(field => field.getClientRects().length);
      const scrollTarget = fields.find(field => {
        const rect = field.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
      }) || fields[0];
      fields.forEach(field => api.highlightField(field, { reveal: false, focus: false, scroll: field === scrollTarget }));
    },
    highlightField(id, options = {}) {
      const source = typeof id === 'string' ? document.getElementById(id) : id;
      const field = source?.hidden && source.matches('select') ? document.getElementById(source.id+'-trigger') || source : source;
      if (!field || (!workspace.contains(field) && !workspace.contains(field.ownerDocument.defaultView?.frameElement) && !field.closest('body > header') && !['transport-select-trigger', 'transport-select-menu', 'mode-settings-btn', 'header-transport-select-trigger', 'header-transport-select-menu', 'header-chat-settings-btn', 'header-webhook-url', 'panel-side-btn'].includes(field.id))) return;
      for (let parent = options.reveal === false ? null : field.parentElement; parent && parent !== workspace; parent = parent.parentElement) {
        if (parent.tagName === 'DETAILS') parent.open = true;
      }
      if (!field.getClientRects().length) return;
      const touch = mobile.matches || matchMedia('(pointer: coarse)').matches;
      if (options.scroll !== false && (options.reveal !== false || touch)) {
        field.scrollIntoView({ block: touch || source !== field ? 'center' : 'nearest', inline: 'nearest', behavior: touch ? 'smooth' : 'instant' });
      }
      if (options.focus !== false) field.focus({ preventScroll: true });
      field._helpAnimation?.cancel();
      const theme = getComputedStyle(document.documentElement);
      const isGreen = value => {
        const channels = value.match(/[0-9.]+/g)?.map(Number);
        if (!channels || channels.length < 3 || channels[3] === 0) return false;
        const [r, g, b] = channels;
        return g > r * 1.2 && g > b * 1.15;
      };
      const surfaces = [field, field.parentElement?.querySelector('.slider')].filter(Boolean);
      const green = surfaces.some(el => {
        const style = getComputedStyle(el);
        return [style.color, style.backgroundColor, style.borderTopColor].some(isGreen);
      });
      const color = theme.getPropertyValue(options.error ? '--error' : green ? CFG_HELP_HIGHLIGHT_ALTERNATE_COLOR : CFG_HELP_HIGHLIGHT_COLOR).trim();
      const disabled = field.matches(':disabled, [aria-disabled="true"]');
      const frames = [
        { outline: '3px solid transparent', outlineOffset: '-3px', boxShadow: 'none', offset: 0 },
        { outline: '3px solid ' + color, outlineOffset: '-3px', boxShadow: 'inset 0 0 12px ' + color, offset: .35 },
        { outline: '3px solid ' + color, outlineOffset: '-3px', boxShadow: 'inset 0 0 12px ' + color, offset: .55 },
        { outline: '3px solid transparent', outlineOffset: '-3px', boxShadow: 'none', offset: .85 },
        { outline: '3px solid transparent', outlineOffset: '-3px', boxShadow: 'none', offset: 1 }
      ];
      // Disabled controls normally have low opacity; make the pulse visible without enabling them.
      if (disabled) {
        const opacity = getComputedStyle(field).opacity;
        frames.forEach((frame,index)=>{frame.opacity = index===1 || index===2 ? 1 : opacity;});
      }
      field._helpAnimation = field.animate(frames, { duration: CFG_HELP_HIGHLIGHT_DURATION_MS, iterations: CFG_HELP_HIGHLIGHT_PULSES, easing: 'ease-in-out' });
    },
    closeSettings() { close('settings'); },
    refreshSettings() { if (slots.includes('settings')) prepareSettings(transportMode); render(); }
  };
  function resize(value) {
    ratio = Math.round(Math.max(25, Math.min(75, value)));
    workspace.style.setProperty('--workspace-ratio', ratio + '%');
    separator.setAttribute('aria-valuenow', String(ratio));
  }
  separator.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault(); separator.setPointerCapture(event.pointerId); workspace.classList.add('resizing');
  });
  separator.addEventListener('pointermove', event => {
    if (!separator.hasPointerCapture(event.pointerId)) return;
    const rect = workspace.getBoundingClientRect();
    resize(mobile.matches ? (event.clientY - rect.top) / rect.height * 100 : (event.clientX - rect.left) / rect.width * 100);
  });
  separator.addEventListener('lostpointercapture', () => workspace.classList.remove('resizing'));
  separator.addEventListener('keydown', event => {
    const keys = mobile.matches ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (!keys.includes(event.key)) return;
    event.preventDefault(); resize(ratio + (event.key === keys[0] ? -5 : 5));
  });
  window.navigateApp = (page, hash = '', push = true, labId = null, beside = null) => {
    if (page === 'help') hash = ({ '#neuraldeep': '#connect-neuraldeep', '#setup': '#connect-settings' })[hash] || hash;
    if (page === 'documentation') page = 'help';
    const id = definitions[page] ? page : 'chat'; closeDrawer();
    const params = new URL(location.href).searchParams;
    if (id === 'settings') api.openSettings('openai', { profile: params.get('profile'), field: params.get('field'), beside: params.get('beside') });
    else {
      const source = beside || params.get('beside');
      if (source && source !== id && panels[source]) {
        if (!slots.includes(source)) open(source);
        api.openBeside(id, source);
      } else open(id);
      if (id === 'chat' && hash) api.highlightField(hash.slice(1));
    }
    const frame = panels[id].frame;
    if (frame && (hash || (id === 'labs' && labId))) {
      const jump = () => {
        if (id === 'labs' && frame.contentWindow.openLab) frame.contentWindow.openLab(labId, hash);
        else frame.contentDocument.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
      };
      if (frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL !== 'about:blank') jump();
      else frame.addEventListener('load', jump, { once: true });
    }
    const url = new URL(location.href);
    url.searchParams.delete('beside');
    if (id !== 'settings') { url.searchParams.delete('profile'); url.searchParams.delete('field'); }
    if (id === 'chat') url.searchParams.delete('page'); else url.searchParams.set('page', id);
    if (id === 'labs' && labId) url.searchParams.set('lab', labId); else url.searchParams.delete('lab');
    url.hash = hash; if (push) history.pushState({ page: id }, '', url);
  };
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    const url = new URL(link.href, location.href); if (url.origin !== location.origin) return;
    const file = url.pathname.split('/').pop().replace(/\.html$/, '');
    const page = link.dataset.appPage || (['labs', 'docs', 'documentation', 'tools', 'mcp', 'rag', 'help'].includes(file) ? file : null);
    if (url.searchParams.get('page') === 'settings') {
      event.preventDefault(); closeDrawer();
      api.openSettings('openai', { profile: url.searchParams.get('profile'), field: url.searchParams.get('field'), beside: url.searchParams.get('beside') });
      return;
    }
    if (!page) return;
    event.preventDefault(); navigateApp(page, url.hash, true, url.searchParams.get('lab'), link.dataset.appBeside);
  });
  new MutationObserver(() => { syncTheme(); refreshLabels(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
  mobile.addEventListener('change', refreshLabels);
  function syncConsent() {
    const locked = localStorage.getItem('n8n_consent') !== '1';
    workspace.inert = locked; sideButton.disabled = locked;
  }
  document.addEventListener('app:consent', syncConsent);
  syncConsent();
  window.addEventListener('popstate', () => navigateApp(new URL(location.href).searchParams.get('page'), location.hash, false, new URL(location.href).searchParams.get('lab')));
  const workspaceStateKey = 'ai_workspace_panels_v1';
  window.addEventListener('pagehide', () => {
    try {
      const frames = {};
      Object.entries(panels).forEach(([id, { frame }]) => {
        if (frame && slots.includes(id) && frame.contentDocument?.URL !== 'about:blank') frames[id] = frame.contentWindow.location.href;
      });
      sessionStorage.setItem(workspaceStateKey, JSON.stringify({ url: location.href, slots, activePanel, ratio, frames }));
    } catch (_) {}
  });
  let restored = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(workspaceStateKey) || 'null');
    const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    if (reload && saved?.url === location.href && Array.isArray(saved.slots) && saved.slots.length === 2
      && saved.slots.some(Boolean) && saved.slots.every(id => id === null || Object.hasOwn(panels, id))
      && new Set(saved.slots.filter(Boolean)).size === saved.slots.filter(Boolean).length) {
      slots = saved.slots;
      activePanel = slots.includes(saved.activePanel) ? saved.activePanel : slots.find(Boolean);
      if (Number.isFinite(saved.ratio)) ratio = Math.max(20, Math.min(80, saved.ratio));
      if (slots.includes('settings')) prepareSettings(transportMode);
      Object.entries(saved.frames || {}).forEach(([id, href]) => {
        if (!slots.includes(id) || !panels[id]?.frame || typeof href !== 'string') return;
        const url = new URL(href, location.href), expected = new URL(definitions[id][2], location.href);
        if (url.origin === expected.origin && url.pathname === expected.pathname) panels[id].frame.src = panelURL(url.href);
      });
      restored = true;
    }
  } catch (_) {}
  render();
  const initialPage = new URL(location.href).searchParams.get('page');
  if (!restored) {
    if (initialPage) navigateApp(initialPage, location.hash, false, new URL(location.href).searchParams.get('lab'));
    else if (location.hash) api.highlightField(location.hash.slice(1));
  }
})();
