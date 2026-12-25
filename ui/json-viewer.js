(() => {
  'use strict';
function renderDebugJson(container, content, format = true) {
  container.replaceChildren();
  try { JSON.parse(content); } catch (_) { container.textContent = content; return; }
  // Format whitespace only: preserve number precision, duplicate keys and string escapes.
  const parts = content.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g) || [];
  let depth = 0;
  if (format) content = parts.map((part, index) => {
    if (part === '{' || part === '[') {
      depth++;
      return part + (/^[}\]]$/.test(parts[index + 1] || '') ? '' : '\n' + '  '.repeat(depth));
    }
    if (part === '}' || part === ']') {
      depth--;
      return (/^[{\[]$/.test(parts[index - 1] || '') ? '' : '\n' + '  '.repeat(depth)) + part;
    }
    if (part === ',') return ',\n' + '  '.repeat(depth);
    return part === ':' ? ': ' : part;
  }).join('');
  const tokens = /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b/g;
  let offset = 0;
  for (const match of content.matchAll(tokens)) {
    container.appendChild(document.createTextNode(content.slice(offset, match.index)));
    const span = document.createElement('span');
    span.className = match[0][0] === '"' ? (/^\s*:/.test(content.slice(match.index + match[0].length)) ? 'json-key' : 'json-string') : (/^(true|false|null)$/.test(match[0]) ? 'json-literal' : 'json-number');
    span.textContent = match[0]; container.appendChild(span);
    offset = match.index + match[0].length;
  }
  container.appendChild(document.createTextNode(content.slice(offset)));
}
function parseTree(content) {
  // Keep literal tokens intact, including large numbers and duplicate object keys.
  const tokens = content.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g) || [];
  const stack = [];
  let root;
  tokens.forEach((token, index) => {
    if (token === ':' || token === ',') return;
    if (token === '}' || token === ']') { stack.pop(); return; }
    const parent = stack[stack.length - 1];
    if (tokens[index + 1] === ':') { parent.nextKey = token; return; }
    const node = { key: parent ? parent.type === '[' ? String(parent.children.length) : parent.nextKey : '', type: token, children: [] };
    if (parent) parent.children.push(node); else root = node;
    if (token === '{' || token === '[') stack.push(node);
  });
  return root;
}
function arrayWindow(length, {head, tail}, expanded = false) {
  return !expanded && length > head + tail ? {head, tail, hidden:length-head-tail} : {head:length, tail:0, hidden:0};
}
function arrayLabel(node, context) {
  const {children} = node;
  if (context === 'sparse') return 'Ненулевых компонентов: ' + children.length;
  if (!context) return 'Элементов: ' + children.length;
  if (children.length && children.every(child=>child.type === '[')) {
    const size = children[0].children.length;
    return 'Векторов: ' + children.length + (children.every(child=>child.children.length === size) ? ' · размерность: ' + size : '');
  }
  return 'Размерность: ' + children.length;
}
function childContext(parent, child, context, depth) {
  if (depth === 0 && child.key === '"vector"') return 'vector';
  return context && parent.type === '{' && (child.key === '"indices"' || child.key === '"values"')
    && parent.children.some(node=>node.key === '"indices"' && node.type === '[')
    && parent.children.some(node=>node.key === '"values"' && node.type === '[')
    ? 'sparse' : context;
}
function appendArray(parent, node, options, context, append) {
  const first = document.createElement('button'), last = document.createElement('button');
  for (const button of [first,last]) {
    button.type = 'button'; button.className = 'debug-array-toggle';
    button.onclick = () => {
      expanded = !expanded;
      render();
      first.focus({preventScroll:button === first});
    };
  }
  let expanded = false;
  function render() {
    const {head, tail, hidden} = arrayWindow(node.children.length,options,expanded);
    parent.replaceChildren();
    const add = index=>append(parent,node.children[index],index);
    const vector = context === 'vector' && !node.children.some(child=>child.type === '[');
    const captions = [arrayLabel(node,context), hidden ? '… скрыто ' + hidden : '', expanded ? (vector ? 'Свернуть вектор' : 'Свернуть массив') : (vector ? 'Показать весь вектор' : 'Показать весь массив')];
    for (const button of [first,last]) {
      button.textContent = captions.filter(Boolean).join(' · ');
      button.setAttribute('aria-expanded',String(expanded));
    }
    parent.append(first);
    for (let index=0; index<head; index++) add(index);
    for (let index=node.children.length-tail; index<node.children.length; index++) add(index);
    if (expanded) parent.append(last);
  }
  render();
}
function literal(token, isKey = false) {
  const span = document.createElement('span');
  span.className = isKey ? 'json-key' : token.startsWith('"') ? 'json-string' : /^(true|false|null)$/.test(token) ? 'json-literal' : 'json-number';
  span.textContent = token;
  return span;
}
function renderWindowedText(container, content, options) {
  function appendNode(parent, node, depth = 0, context, comma = false) {
    const branch = node.type === '{' || node.type === '[';
    if (node.key && !/^\d+$/.test(node.key)) parent.append(literal(node.key,true), ': ');
    if (!branch) { parent.append(literal(node.type), comma ? ',' : ''); return; }
    parent.append(node.type);
    if (node.children.length) {
      const body = document.createElement('span');
      body.className = 'debug-json-array-body';
      const append = (host, child,index)=>{
        host.append('\n'+'  '.repeat(depth+1));
        appendNode(host,child,depth+1,childContext(node,child,context,depth),index<node.children.length-1);
      };
      if (node.type === '[' && arrayWindow(node.children.length,options).hidden) appendArray(body,node,options,context,append);
      else node.children.forEach((child,index)=>append(body,child,index));
      parent.append(body,'\n'+'  '.repeat(depth));
    }
    parent.append((node.type === '{' ? '}' : ']') + (comma ? ',' : ''));
  }
  container.replaceChildren();
  const root = parseTree(content);
  if (root) appendNode(container,root);
}
function renderDebugTree(container, content, options) {
  function appendNode(parent, node, open = false, depth = 0, context) {
    const branch = node.type === '{' || node.type === '[';
    const el = document.createElement(branch ? 'details' : 'div');
    el.className = branch ? 'debug-json-node' : 'debug-json-leaf';
    const line = branch ? document.createElement('summary') : el;
    if (node.key) {
      const key = document.createElement('span'); key.className = 'json-key'; key.textContent = node.key + ': '; line.appendChild(key);
    }
    const value = document.createElement('span');
    value.className = branch ? '' : node.type.startsWith('"') ? 'json-string' : /^(true|false|null)$/.test(node.type) ? 'json-literal' : 'json-number';
    value.textContent = branch ? `${node.type}${node.children.length ? '…' : ''}${node.type === '{' ? '}' : ']'} (${node.children.length})` : node.type;
    if (options && context && node.type === '[') value.textContent += ' · ' + arrayLabel(node,context);
    line.appendChild(value);
    if (branch) {
      el.appendChild(line);
      let loaded = false;
      const populate = () => {
        if (!el.open || loaded) return;
        loaded = true;
        const children = document.createElement('div'); children.className = 'debug-json-children';
        const append = (host,child)=>appendNode(host,child,false,depth+1,childContext(node,child,context,depth));
        if (options && node.type === '[' && arrayWindow(node.children.length,options).hidden) appendArray(children,node,options,context,append);
        else node.children.forEach(child=>append(children,child));
        el.appendChild(children);
      };
      el.addEventListener('toggle', populate); el.open = open; populate();
    }
    parent.appendChild(el);
  }
  const root = parseTree(content);
  if (root) appendNode(container, root, true);
}
  function create({pre, heading, before = null, language = () => 'ru', arrayPreview}) {
    const toggle = document.createElement('span'); toggle.className = 'debug-view-toggle';
    toggle.setAttribute('role','group');
    const tree = document.createElement('div'); tree.className = 'debug-json-tree'; tree.hidden = true;
    let content, locale, mode = 'text', loaded = false;
    const buttons = ['text','tree'].map(view => {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.view = view;
      button.onclick = event => {
        event.preventDefault(); event.stopPropagation();
        mode = view; show();
      };
      toggle.append(button); return button;
    });
    function show() {
      if (mode === 'tree' && !loaded) { renderDebugTree(tree,content,arrayPreview); loaded = true; }
      pre.hidden = mode === 'tree'; tree.hidden = mode !== 'tree';
      buttons.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.view === mode)));
    }
    heading.insertBefore(toggle,before); pre.after(tree);
    return { update(value) {
      const next = String(value ?? '');
      if (content === next && locale === language()) return;
      locale = language();
      content = next; loaded = false; tree.replaceChildren();
      let valid = true;
      try { JSON.parse(content); } catch (_) { valid = false; }
      const ru = language() === 'ru';
      toggle.setAttribute('aria-label',ru ? 'Просмотр JSON' : 'JSON view');
      buttons[0].textContent = ru ? 'Текст' : 'Text'; buttons[1].textContent = ru ? 'Дерево' : 'Tree';
      buttons[1].disabled = !valid;
      buttons[1].title = valid ? '' : ru ? 'Данные не содержат корректный JSON' : 'Data is not valid JSON';
      if (!valid) mode = 'text';
      if (valid && arrayPreview) renderWindowedText(pre,content,arrayPreview);
      else renderDebugJson(pre,content);
      show();
    }};
  }
  function copyButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'json-copy';
    button.textContent = '⧉';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      action();
    };
    return button;
  }

  // Without an HTTP heading, keep the same controls above the scrollable body.
  const viewers = new WeakMap();
  function standalone(host, value, {language = () => 'ru', copy = text => navigator.clipboard.writeText(text)} = {}) {
    let state = viewers.get(host);
    if (!state || state.root.parentNode !== host) {
      const root = document.createElement('div');
      root.className = 'json-standalone';
      const heading = document.createElement('div');
      heading.className = 'json-toolbar';
      const pre = document.createElement('pre');
      const button = copyButton('', () => state.copy(state.value));
      heading.append(button);
      root.append(heading, pre);
      host.replaceChildren(root);
      state = {root, button, viewer:create({pre, heading, before:button, language:() => state.locale})};
      viewers.set(host, state);
    }
    state.value = value;
    state.copy = copy;
    state.locale = language();
    state.button.title = state.locale === 'ru' ? 'Копировать JSON' : 'Copy JSON';
    state.button.setAttribute('aria-label', state.button.title);
    state.viewer.update(value);
  }
  window.JsonViewer = {standalone,copyButton,renderText:renderDebugJson,renderTree:renderDebugTree,create,arrayWindow};
})();
