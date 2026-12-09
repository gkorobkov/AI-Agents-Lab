(() => {
  const pendingRemovals = new WeakMap();
  let confirmationId = 0;
  const el = (tag,text,className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function confirmRemoval({title, message, phrase, language, icon, confirm}) {
    const tr = (ru,en) => language()==='ru' ? ru : en;
    const dialog = el('dialog',null,'inventory-confirm-dialog');
    const heading = el('h3',title), instructions = el('p',message);
    const id = 'inventory-confirm-' + ++confirmationId;
    heading.id = id+'-title';
    instructions.id = id+'-hint';
    dialog.setAttribute('aria-labelledby',heading.id);
    dialog.setAttribute('aria-describedby',instructions.id);

    const form = el('form');
    const actions = el('div',null,'inventory-confirm-actions');
    const cancel = el('button',tr('Отмена','Cancel'),'cfg-btn');
    cancel.type = 'button';
    cancel.autofocus = !phrase;
    cancel.onclick = () => dialog.close();
    const remove = el('button',null,'cfg-btn inventory-confirm-danger');
    remove.type = 'submit';
    if (icon) remove.append(icon.cloneNode(true));
    remove.append(tr('Удалить','Delete'));

    let input;
    if (phrase) {
      instructions.append(tr(' Для подтверждения введите ',' To confirm, type '),el('code',phrase),'.');
      const label = el('label',tr('Фраза подтверждения','Confirmation phrase'));
      input = el('input',null,'api-input');
      input.autofocus = true;
      input.autocomplete = 'off';
      input.spellcheck = false;
      remove.disabled = true;
      input.oninput = () => { remove.disabled = input.value!==phrase; };
      label.append(input);
      form.append(label);
    }
    form.onsubmit = event=>{
      event.preventDefault();
      if (input && input.value!==phrase) return;
      dialog.close();
      confirm();
    };
    actions.append(cancel,remove);
    form.append(actions);
    dialog.append(heading,instructions,form);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
  }
  function requestRemoval(body,{id,name,title,message,phrase,language,icon,run,onChange,feedback}) {
    if (!pendingRemovals.has(body)) pendingRemovals.set(body,new Map());
    const removals = pendingRemovals.get(body);
    if (removals.has(id)) return;
    const tr = (ru,en) => language()==='ru' ? ru : en;
    confirmRemoval({title,message,phrase,language,icon,confirm:()=>{
      if (removals.has(id)) return;
      const delay = CFG_INVENTORY_UNDO_MS;
      const deadline = performance.now() + delay;
      const pending = {
        delay, deadline,
        undoLabel:()=>tr('Отменить удаление «','Undo deletion of “')+name+tr('»','”'),
        undo:()=>finish(performance.now()<deadline)
      };
      function updateCountdown() {
        const text = String(Math.max(0,Math.ceil((deadline-performance.now())/1000)));
        if (pending.countdown && pending.countdown.textContent!==text) pending.countdown.textContent = text;
      }
      function finish(cancelled) {
        clearTimeout(timeout);
        clearInterval(interval);
        removals.delete(id);
        try {
          if (!cancelled) run();
          feedback(cancelled ? tr('Удаление отменено.','Deletion cancelled.') : tr('Удалено «','Deleted “')+name+tr('».','”.'));
        } catch (error) { feedback(error.message); }
        finally { onChange(); }
      }
      const timeout = setTimeout(()=>finish(false),delay);
      const interval = setInterval(updateCountdown,200);
      removals.set(id,pending);
      onChange();
    }});
  }
  function selectRow(row, button) {
    row.classList.add('inventory-selectable');
    button.classList.add('inventory-name');
    row.addEventListener('click', event => {
      if (button.disabled || event.target.closest('button,a,input,select,textarea,label') || !getSelection().isCollapsed) return;
      button.focus({preventScroll:true});
      button.click();
    });
  }
  function isRemovalPending(body,id) {
    return pendingRemovals.get(body)?.has(id) ?? false;
  }
  function render(body, items) {
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset : {};
    let refocus, selected;
    body.replaceChildren(...items.map(item=>{
      const row = document.createElement('tr');
      row.setAttribute('aria-current',String(item.active));
      const pending = pendingRemovals.get(body)?.get(item.id);
      if (pending) row.classList.add('inventory-removal-pending');
      function control({action,label,run,icon,disabled}) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cfg-btn';
        button.dataset.inventoryId = item.id;
        button.dataset.action = action;
        button.title = label;
        button.setAttribute('aria-label',label);
        button.disabled = Boolean(disabled);
        button.onclick = run;
        if (icon) button.append(icon.cloneNode(true));
        else button.textContent = label;
        const previousAction = pending && action==='undo' ? 'delete' : !pending && action==='delete' ? 'undo' : '';
        if (focused.inventoryId===item.id && (focused.action===action || focused.action===previousAction) && !button.disabled) refocus = button;
        return button;
      }
      const name = control({action:'select',label:item.name,run:item.select});
      if (item.active) selected = name;
      row.insertCell().append(...(item.indicator ? [item.indicator,name] : [name]));
      selectRow(row,name);
      for (const cellData of item.cells) {
        const cell = row.insertCell();
        if (typeof cellData==='object' && !(cellData instanceof Node)) {
          cell.className = cellData.className;
          cell.append(cellData.content);
        } else cell.append(cellData);
      }
      const actions = document.createElement('div');
      actions.className = 'inventory-actions';
      if (pending) {
        const undo = control({action:'undo',label:pending.undoLabel(),run:pending.undo});
        undo.textContent = 'Undo';
        const remaining = Math.max(0,pending.deadline-performance.now());
        const countdown = el('span',String(Math.ceil(remaining/1000)),'inventory-removal-countdown');
        countdown.setAttribute('aria-hidden','true');
        pending.countdown = countdown;
        actions.classList.add('inventory-removal-actions');
        ParameterToggle.setUndoProgress(actions,pending.delay,pending.deadline);
        actions.append(undo,countdown);
      } else {
        actions.append(...item.actions.map(control));
      }
      const cell = row.insertCell();
      cell.className = 'inventory-actions-cell';
      cell.append(actions);
      return row;
    }));
    (refocus || (focused.inventoryId && selected))?.focus?.({preventScroll:true});
  }
  window.InventoryTable = { render,selectRow,confirmRemoval,requestRemoval,isRemovalPending };
})();
