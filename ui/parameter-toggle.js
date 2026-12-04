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
    group.querySelector('[data-remove-custom]').disabled = disabled || !custom;
    group.classList.toggle('custom',custom);
    group.setAttribute('aria-label',label);
    group.title = title;
  }
  window.ParameterToggle = {create,update};
})();
