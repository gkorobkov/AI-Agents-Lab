const _BUG_BODY =
  `<line x1="9" y1="5" x2="6.5" y2="2.5"/><line x1="15" y1="5" x2="17.5" y2="2.5"/>` +
  `<circle cx="12" cy="6" r="2"/>` +
  `<rect x="8" y="8" width="8" height="10" rx="4"/>` +
  `<line x1="8" y1="11" x2="5" y2="10"/><line x1="8" y1="14" x2="5" y2="14"/><line x1="8" y1="17" x2="5.5" y2="18"/>` +
  `<line x1="16" y1="11" x2="19" y2="10"/><line x1="16" y1="14" x2="19" y2="14"/><line x1="16" y1="17" x2="18.5" y2="18"/>`;
const SVG_DEBUG_BUG_LG =
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:18px;height:18px">${_BUG_BODY}</svg>`;
const SVG_DEBUG_BUG_SM =
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px">${_BUG_BODY}</svg>`;
const SVG_DEBUG_OFF =
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px">` +
    _BUG_BODY +
    `<line x1="3" y1="21" x2="21" y2="3" stroke-width="2" stroke="currentColor"/>` +
  `</svg>`;

const SVG_EDIT   = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;

// Render references in prose from a fixed vocabulary. Imported text stays text.
function illustrateControls(host) {
  const gear = window.parent === window ? document.querySelector('[data-help-highlight="settings"] svg') : window.parent.document.getElementById('mode-settings-btn')?.querySelector('svg');
  const toolIcon = selector => window.parent.document.querySelector('#tool-chain-controls ' + selector)?.outerHTML;
  const icons = new Map([
    ['Рука',toolIcon('.chain-hand-icon')],['Молния',toolIcon('.chain-auto-icon')],
    ['Режим вызова Tools',''],['Выбор tool',''],['Параллельные tool calls',''],['Варианты · n',''],
    ['+ Добавить функцию',''],['Вызвать LLM модель с результатом функции',''],['Вызвать LLM модель с результатами функций',''],['Вызвать инструмент с параметром от LLM модели',''],['Показать запрос к LLM модели',''],['Выполнить MCP-вызов',''],['+ Добавить',''],['Ввести результат вручную',''],['Добавить результат',''],
    ['Редактировать',SVG_EDIT],['Дебаг',SVG_DEBUG_BUG_LG],['Настройки',gear?.outerHTML],
    ['Debug','&lt;/&gt;'],['Default | Custom',''],['OpenAI: AI Agent',''],['Подключиться',''],
    ['Экспорт JSON',''],['Импорт JSON',''],['view logs',''],['Копировать',''],['Предпросмотр запроса','▸'],['Тело JSON',''],
    ['Отправлять предыдущие сообщения в OpenAI API',''],['Tools / function calling',''],
    ['Температура',''],['Скачать отчёт',''],['Загрузить JSON',''],['Не отправлять',''],
    ['Текст',''],['Дерево',''],['Response',''],['Ответ',''],['Требуется настройка','']
  ]);
  for (const node of [...host.childNodes]) {
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const fragments = node.data.split(/(«[^»]+»)/g);
    if (fragments.length === 1) continue;
    node.replaceWith(...fragments.map(text => {
      const key = text.slice(1,-1);
      if (!text.startsWith('«') || !icons.has(key)) return text;
      const label = document.createElement('span');
      label.className = 'guide-symbol';
      if (icons.get(key)) label.innerHTML = icons.get(key);
      label.append(key==='Дебаг' ? 'Дебаг' : key);
      if (key==='OpenAI: AI Agent') label.append(' ⌄');
      return label;
    }));
  }
}
