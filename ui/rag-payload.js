(() => {
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.hasOwn(value, key) ? value[key] : undefined;
  const names = ['content', 'metadata'];
  function validate(values) {
    const config = {}, errors = {};
    for (const name of names) {
      const key = config[name] = String(values?.[name] ?? '').trim();
      if (!key) errors[name] = 'Введите имя поля.';
      else if (['__proto__', 'constructor', 'prototype'].includes(key)) errors[name] = 'Это имя зарезервировано.';
      else if (!/^[a-zA-Z0-9_-]+$/.test(key)) errors[name] = 'Только латиница, цифры, - и _.';
    }
    if (!errors.content && !errors.metadata && config.content === config.metadata) errors.metadata = 'Ключи должны различаться.';
    return {config, errors, valid:!Object.keys(errors).length};
  }
  function build(text, metadata, config) {
    return {[config.content]:text, [config.metadata]:{...metadata}};
  }
  function normalize(payload, configs, legacyKey) {
    const rawPayload = payload;
    if (!isObject(payload)) return {rawPayload, metadata:{}, kind:'unknown'};
    for (const config of configs) {
      const text = own(payload, config.content), metadata = own(payload, config.metadata);
      if (typeof text === 'string' && isObject(metadata)) return {text, metadata, rawPayload, config, kind:'nested'};
    }
    const text = own(payload, legacyKey);
    if (typeof text === 'string') {
      const metadata = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== legacyKey));
      return {text, metadata, rawPayload, kind:'legacy'};
    }
    return {rawPayload, metadata:{}, kind:'unknown'};
  }
  function edit(normalized, text, metadata, legacyKey) {
    if (normalized.kind === 'nested') return {...normalized.rawPayload, ...build(text, metadata, normalized.config)};
    if (normalized.kind === 'legacy') return {...metadata, [legacyKey]:text};
    throw new Error('Структура Payload неизвестна. Измените исходный объект в режиме «Точка · JSON».');
  }
  function metadataFilter(field, value, configs) {
    const keys = new Set([field, ...configs.map(config => config.metadata + '.' + field)]);
    const clauses = [...keys].map(key => ({key, match:{value}}));
    return clauses.length === 1 ? {must:clauses} : {should:clauses};
  }
  function scope(base, collection) {
    return JSON.stringify([base, collection]);
  }
  globalThis.RagPayload = {validate, build, normalize, edit, metadataFilter, scope};
})();
