// Temporary CSS-only experiment. No API/profile settings are written.
(() => {
  const values = { ...CFG_INVENTORY_STYLE_TRIAL };
  const groups = [
    { name:'providers', root:'#openai-provider-settings', keys:['providerTable','providerEditor','providerLimits'] },
    { name:'agents', root:'#openai-agent-panel', keys:['agentTable','agentEditor'] }
  ];
  for (const group of groups) {
    const root = document.querySelector(group.root);
    const toolbar = root?.querySelector('[data-style-trial]');
    const heading = root?.querySelector('.panel-section-heading');
    const table = root?.querySelector('.inventory-scroll');
    const editor = root?.querySelector('.panel-selected-detail');
    if (!toolbar || !heading || !table || !editor) continue;
    const list = document.createElement('div');
    list.className = 'inventory-style-list';
    heading.before(list);
    list.append(heading,table);
    const targets = [list,editor,root.querySelector('.provider-limits')];
    const title = document.createElement('strong');
    title.dataset.i18n = 'inventoryStyleTrial';
    title.textContent = t(title.dataset.i18n);
    toolbar.append(title);
    group.keys.forEach((key,i) => {
      const target = targets[i];
      if (!target) return;
      const label = document.createElement('label');
      const caption = document.createElement('span');
      caption.dataset.i18n = ['inventoryStyleTable','inventoryStyleEditor','inventoryStyleLimits'][i];
      caption.textContent = t(caption.dataset.i18n);
      const toggle = document.createElement('span');
      toggle.className = 'switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = 'style-trial-' + key;
      input.checked = values[key];
      const slider = document.createElement('span');
      slider.className = 'slider';
      toggle.append(input,slider);
      label.append(caption,toggle);
      toolbar.append(label);
      const render = () => { target.dataset.styleFill = String(input.checked); values[key] = input.checked; };
      input.addEventListener('change',render);
      render();
    });
    // The form's delegated autosave listener must not see visual-only inputs.
    for (const type of ['input','change']) toolbar.addEventListener(type,event=>event.stopPropagation());
  }
})();
