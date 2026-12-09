// Compose live provider controls without replacing their inputs or event handlers.
(() => {
  function create({title, help, links = [], profile, url, key, connection, helpControl, className}) {
    const shell = document.createElement('div');
    shell.className = 'connection-card-shell';
    const panel = document.createElement('section');
    panel.classList.add('connection-panel');
    if (className) panel.classList.add(className);
    panel.setAttribute('aria-label', title);
    const fields = document.createElement('div');
    fields.className = 'settings-field-grid connection-fields';
    const identity = document.createElement('div');
    identity.className = 'connection-provider';
    const caption = document.createElement('div');
    caption.className = 'connection-caption provider-panel-caption';
    const heading = document.createElement('h3');
    heading.className = 'connection-title';
    heading.textContent = title;
    caption.append(heading);
    if (help) helpControl(caption, title, help, identity);
    if (links.length) {
      const separator = document.createElement('span');
      separator.className = 'provider-panel-separator';
      separator.textContent = '·';
      separator.setAttribute('aria-hidden','true');
      caption.append(separator, ...links);
    }
    identity.append(caption, profile);
    fields.append(identity, url.closest('.proxy-field'), key.closest('label'), connection);
    panel.append(fields);
    shell.append(panel);
    return shell;
  }
  function fieldToggle(caption, {state, apply, label, language}) {
    const heading = document.createElement('span');
    heading.className = 'parameter-heading';
    const group = ParameterToggle.create();
    for (const button of group.querySelectorAll('button[data-mode]')) button.setAttribute('aria-label',button.textContent);
    caption.before(heading);
    heading.append(caption,group);
    let shownScope;
    group.addEventListener('click',event=>{
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      ParameterToggle.cancelUndo(group);
      const restore = apply(button.dataset.mode ?? 'remove');
      if (restore) ParameterToggle.offerUndo(group,language(),restore);
    });
    return ()=>{
      const {defaultValue,customValue,value,scope,visible=true} = state();
      if (scope!==shownScope || !visible) ParameterToggle.cancelUndo(group);
      shownScope = scope;
      group.hidden = !visible;
      ParameterToggle.update(group,{
        custom:value!==defaultValue,
        disabled:customValue===undefined || customValue===defaultValue,
        label:label(),
        title:language()==='ru'?'Переключить на исходное или изменённое значение':'Switch to the default or custom value'
      });
    };
  }
  function settingsButton(label, controls) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'panel-settings-button';
    button.title = label;
    button.setAttribute('aria-label',label);
    if (controls) button.setAttribute('aria-controls',controls);
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2h5l.5 3 2 1.2 2.8-1 2.5 4.3L20 11.4v2.2l2.3 1.9-2.5 4.3-2.8-1-2 1.2-.5 3h-5L9 20l-2-1.2-2.8 1-2.5-4.3 2.3-1.9v-2.2L2.7 9.5l2.5-4.3L8 6.2l2-1.2Z" transform="translate(0 -.5)"/><circle cx="12" cy="12" r="3.5"/></svg>';
    return button;
  }
  window.ProviderPanel = { create,fieldToggle,settingsButton };
})();
