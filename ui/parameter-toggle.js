(() => {
  function create() {
    const group = document.createElement('span');
    group.className = 'parameter-toggle';
    group.setAttribute('role','group');
    group.innerHTML = '<button type="button" data-mode="default">Default</button><button type="button" data-mode="custom">Custom</button><span aria-hidden="true">|</span><button type="button" data-remove-custom title="Remove custom data" aria-label="Remove custom data"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>';
    return group;
  }
  function update(group, {custom, disabled, label, title}) {
    group.setAttribute('aria-disabled',String(disabled));
    for (const choice of group.querySelectorAll('button[data-mode]')) {
      choice.disabled = disabled;
      choice.setAttribute('aria-pressed',String((choice.dataset.mode === 'custom') === custom));
    }
    group.querySelector('[data-remove-custom]').disabled = disabled;
    group.classList.toggle('custom',custom);
    group.setAttribute('aria-label',label);
    group.title = title;
  }
  function setUndoProgress(el, duration, deadline) {
    el.classList.add('undo-progress');
    el.style.setProperty('--undo-progress-duration', duration + 'ms');
    el.style.setProperty('--undo-progress-offset', Math.min(0, deadline - performance.now() - duration) + 'ms');
  }
  function cancelUndo(group) {
    group?.querySelector(':scope > .parameter-undo')?.remove();
  }
  function offerUndo(group, language, restore) {
    cancelUndo(group);
    const duration = parent.parameterUndoDuration;
    const deadline = performance.now() + duration;
    const note = document.createElement('span');
    note.className = 'parameter-undo';
    note.setAttribute('role','status');
    note.append(language==='ru'?'Удалено':'Removed');
    const undo = document.createElement('button');
    undo.type = 'button';
    undo.textContent = 'Undo';
    if (language==='ru') undo.setAttribute('aria-label','Отменить удаление');
    note.append(undo);
    setUndoProgress(note,duration,deadline);
    group.append(note);
    const timer = setTimeout(()=>note.remove(),duration);
    undo.onclick = event=>{
      event.preventDefault();
      event.stopPropagation();
      note.remove();
      clearTimeout(timer);
      if (performance.now()<deadline) restore();
    };
  }
  window.ParameterToggle = {create,update,setUndoProgress,cancelUndo,offerUndo};
})();
