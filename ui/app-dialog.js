(() => {
  let confirmationId = 0;
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  // Only form submission accepts the action. Escape and cancellation never do.
  function ask(message, {title, action, phrase, initial, multiline = false, icon, danger = false, language = () => document.documentElement.lang} = {}) {
    const tr = (ru,en) => language() === 'en' ? en : ru;
    const editing = initial !== undefined;
    const dialog = el('dialog',null,'inventory-confirm-dialog');
    const heading = el('h3',title || tr('Подтверждение','Confirmation'));
    const instructions = el('p',message);
    const id = 'inventory-confirm-' + ++confirmationId;
    heading.id = id+'-title';
    instructions.id = id+'-hint';
    dialog.setAttribute('aria-labelledby',heading.id);
    dialog.setAttribute('aria-describedby',instructions.id);
    const form = el('form');
    const actions = el('div',null,'inventory-confirm-actions');
    const cancel = el('button',tr('Отмена','Cancel'),'cfg-btn');
    cancel.type = 'button';
    cancel.autofocus = !phrase && !editing;
    cancel.onclick = () => dialog.close();
    const accept = el('button',null,'cfg-btn' + (danger ? ' inventory-confirm-danger' : ''));
    accept.type = 'submit';
    if (icon) accept.append(icon.cloneNode(true));
    accept.append(action || (danger ? tr('Удалить','Delete') : tr('Продолжить','Continue')));

    let input;
    if (phrase || editing) {
      if (phrase) instructions.append(tr(' Для подтверждения введите ',' To confirm, type '),el('code',phrase),'.');
      const label = el('label',phrase ? tr('Фраза подтверждения','Confirmation phrase') : message);
      if (editing) instructions.hidden = true;
      input = multiline ? el('textarea',null,'api-textarea ym-hide-content') : el('input',null,'api-input');
      input.value = initial ?? '';
      input.autofocus = true;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.oninput = () => { accept.disabled = phrase ? input.value !== phrase : !input.value.trim(); };
      input.oninput();
      label.append(input);
      form.append(label);
    }
    actions.append(cancel,accept);
    form.append(actions);
    dialog.append(heading,instructions,form);
    return new Promise(resolve => {
      let result = editing ? null : false;
      form.onsubmit = event => {
        event.preventDefault();
        if (accept.disabled || (phrase && input.value !== phrase)) return;
        result = editing ? input.value.trim() : true;
        dialog.close();
      };
      dialog.addEventListener('close', () => { dialog.remove(); resolve(result); }, {once:true});
      document.body.append(dialog);
      dialog.showModal();
      if (editing) input.select();
    });
  }
  window.AppDialog = { ask, remove: (message, options) => ask(message, {...options, danger:true}) };
})();
