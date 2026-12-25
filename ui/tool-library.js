// Shared presets and HTTP execution configuration. Credentials stay in this tab.
(() => {
  const storageKey = 'ai_tool_library_v1';
  const secretPrefix = 'ai_tool_secret:';
  const clone = value => JSON.parse(JSON.stringify(value));
  let presets = [];
  const errors = [];
  function list() {
    let saved = [];
    try { const value = JSON.parse(localStorage.getItem(storageKey) || '[]'); if (Array.isArray(value)) saved = value.filter(item => item?.id && item.tool && !presets.some(preset => preset.id === item.id)).slice(0, 100); } catch (_) {}
    const builtins = clone(presets).map(record => {
      let selected;
      try { selected = localStorage.getItem('ai_tool_url_selection:' + record.id); } catch (_) {}
      if (selected === 'true' || selected === 'false') record.tool.http.useAlternativeUrl = selected === 'true';
      const proxy = localStorage.getItem('ai_tool_use_proxy:' + record.id);
      if (proxy !== null) record.tool.http.useProxy = proxy === 'true';
      return record;
    });
    return [...builtins, ...saved.map(item => ({ ...item, builtin:false }))];
  }
  function setPresetProxy(id, enabled) {
    if (!presets.some(record => record.id === id)) throw new Error('Built-in tool not found.');
    localStorage.setItem('ai_tool_use_proxy:' + id, String(enabled === true));
    window.dispatchEvent(new Event('tool-library:change'));
  }
  function setPresetUrlSelection(id, selected) {
    if (!presets.some(record => record.id === id)) throw new Error('Built-in tool not found.');
    localStorage.setItem('ai_tool_url_selection:' + id,String(!!selected));
    window.dispatchEvent(new Event('tool-library:change'));
  }
  const get = id => list().find(item => item.id === id);
  const newId = () => 'tool_' + crypto.randomUUID();
  function validate(tool, httpOnly = false) {
    if (!httpOnly && !/^[a-zA-Z0-9_-]{1,64}$/.test(tool.name || '')) throw new Error('Function name: 1–64 letters, digits, _ or -.');
    if (!httpOnly && !tool.description?.trim()) throw new Error('Describe what the function does for the model.');
    const schema = JSON.parse(tool.parameters);
    if (!schema || schema.type !== 'object' || !schema.properties || typeof schema.properties !== 'object' || Array.isArray(schema.properties)) throw new Error('Parameters must be an object JSON Schema with properties.');
    const url = new URL(resolveHttpUrl(tool.http));
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Use an HTTP(S) URL without embedded credentials.');
    if (!['GET', 'POST'].includes(tool.http.method)) throw new Error('Choose GET or POST.');
    const keys = new Set();
    for (const mapping of tool.http.mappings || []) {
      if (!mapping.key || ['__proto__','prototype','constructor'].includes(mapping.key) || keys.has(mapping.key)) throw new Error('Invalid or duplicate parameter: ' + mapping.key);
      keys.add(mapping.key);
    }
    if (tool.http.method === 'POST' && tool.http.body?.trim()) JSON.parse(tool.http.body);
    const auth = tool.http.auth;
    if (auth && !['none','query','header'].includes(auth.placement)) throw new Error('Invalid authentication placement.');
    if (auth && auth.placement !== 'none' && (!auth.name?.trim() || !auth.secretId)) throw new Error('Set the API-key field name and credential slot.');
    return schema;
  }
  function save(record, draftOnly = false) {
    if (!draftOnly) validate(record.tool);
    const item = clone(record);
    if (!item.id || item.builtin || presets.some(preset => preset.id === item.id)) item.id = newId();
    item.builtin = false; item.schemaVersion = 1;
    item.title = String(item.title || item.tool.name).slice(0, 120);
    const saved = list().filter(entry => !entry.builtin && entry.id !== item.id);
    if (saved.length >= 100) throw new Error('Library limit: 100 tools.');
    saved.push(item); localStorage.setItem(storageKey, JSON.stringify(saved));
    window.dispatchEvent(new Event('tool-library:change'));
    return clone(item);
  }
  function remove(id) {
    if (presets.some(preset => preset.id === id)) throw new Error('Built-in presets cannot be deleted.');
    localStorage.setItem(storageKey, JSON.stringify(list().filter(item => !item.builtin && item.id !== id)));
    window.dispatchEvent(new Event('tool-library:change'));
  }
  function snapshot(id) {
    const record = get(id); if (!record) throw new Error('Tool not found.');
    return { ...clone(record.tool), libraryId:record.id, libraryTitle:record.title };
  }
  // Resolve library references against the current catalog; snapshots are only a fallback.
  function resolveBinding(tool) {
    if (!tool.libraryId || !get(tool.libraryId)) return tool;
    const fresh = snapshot(tool.libraryId), old = tool.libraryBase || tool;
    const overrides = new Set(tool.libraryOverrides || []), next = clone(fresh);
    const retained = [];
    const preserve = (key, oldIndex, newIndex, source, target) => {
      if (!overrides.has(key + ':' + oldIndex)) return;
      if (source && target && Object.hasOwn(source,key)) { target[key] = clone(source[key]); retained.push(key + ':' + newIndex); }
    };
    ['name','description','parameters','strict'].forEach((key,i)=>preserve(key,i,i,tool,next));
    // Keep an automatically disambiguated function name as a local override.
    if (!overrides.has('name:0') && tool.name !== old.name) { next.name=tool.name; retained.push('name:0'); }
    ['url','method'].forEach((key,i)=>preserve(key,4+i,4+i,tool.http,next.http));
    const previous = old.http?.mappings || [], current = next.http?.mappings || [];
    previous.forEach((mapping,i)=>{
      const j=current.findIndex(item=>item.key===mapping.key);
      if(j<0)return;
      ['key','value'].forEach((key,k)=>preserve(key,6+2*i+k,6+2*j+k,tool.http?.mappings?.[i],current[j]));
    });
    preserve('body',6+2*previous.length,6+2*current.length,tool.http,next.http);
    return {...next,libraryBase:fresh,libraryOverrides:[...new Set(retained)]};
  }
  function argumentAt(args, path) {
    let value = args;
    for (const part of path.trim().split('.')) {
      if (!part || ['__proto__','prototype','constructor'].includes(part) || value == null || !Object.prototype.hasOwnProperty.call(value, part)) throw new Error('Missing argument: ' + path);
      value = value[part];
    }
    return value;
  }
  function template(value, args, encode = false) {
    const source = String(value ?? '');
    const exact = source.match(/^\{\{\s*([^{}]+?)\s*\}\}$/);
    if (exact && !encode) return argumentAt(args, exact[1]);
    return source.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, path) => {
      const item = argumentAt(args, path), text = typeof item === 'object' ? JSON.stringify(item) : String(item);
      return encode ? encodeURIComponent(text) : text;
    });
  }
  function resolveHttpUrl(http) {
    const value = http?.useAlternativeUrl ? http.alternativeUrl : http?.url;
    if (!value?.trim()) throw new Error('Enter the selected HTTP URL.');
    const url = http.useAlternativeUrl ? new URL(value,window.location.href) : new URL(value);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use an HTTP(S) URL without embedded credentials.');
    return url.href;
  }
  function buildRequest(tool, args) {
    if (!tool?.http?.url && !tool?.http?.useAlternativeUrl) return null;
    if (tool.adapter === 'gdelt') return GdeltTool.buildRequest(tool, args);
    const schema = validate(tool, true);
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Arguments must be a JSON object.');
    for (const key of schema.required || []) if (!Object.prototype.hasOwnProperty.call(args,key)) throw new Error('Missing argument: ' + key);
    for (const [key, spec] of Object.entries(schema.properties)) {
      if (!(key in args)) continue;
      const value = args[key], types = Array.isArray(spec.type) ? spec.type : [spec.type];
      const valid = type => !type || type === 'null' && value === null || type === 'array' && Array.isArray(value) || type === 'integer' && Number.isInteger(value) || type === 'object' && value && typeof value === 'object' && !Array.isArray(value) || !['null','array','integer','object'].includes(type) && typeof value === type;
      if (!types.some(valid)) throw new Error('Invalid argument type: ' + key);
      if (spec.enum && !spec.enum.includes(value)) throw new Error('Invalid argument value: ' + key);
      if (typeof value === 'number' && (value < (spec.minimum ?? -Infinity) || value > (spec.maximum ?? Infinity))) throw new Error('Argument out of range: ' + key);
    }
    const mapped = Object.create(null);
    for (const mapping of tool.http.mappings || []) {
      const value = template(mapping.value,args);
      if (mapping.omitIfEmpty && (value === '' || value == null)) continue;
      mapped[mapping.key] = value;
    }
    const context = { ...args, ...mapped };
    const url = new URL(resolveHttpUrl({...tool.http,url:template(tool.http.url || '',context,true),alternativeUrl:template(tool.http.alternativeUrl || '',context,true)}));
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid HTTP URL.');
    const method = tool.http.method || 'GET';
    if (method === 'GET') {
      Object.entries(mapped).forEach(([key,value]) => { if (value !== '' || (tool.http.mappings || []).some(mapping => mapping.key === key && mapping.value.includes('{{'))) url.searchParams.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value)); });
      return {url:url.href,method};
    }
    const substitute = value => typeof value === 'string' ? template(value,context) : Array.isArray(value) ? value.map(substitute) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key,item]) => [key,substitute(item)])) : value;
    return {url:url.href,method,headers:{'Content-Type':'application/json'},body:JSON.stringify(tool.http.body?.trim() ? substitute(JSON.parse(tool.http.body)) : mapped)};
  }
  function setSecret(id, value, origin) {
    if (!id) throw new Error('Missing credential slot.');
    if (!value) return clearSecret(id);
    sessionStorage.setItem(secretPrefix + id, JSON.stringify({value:String(value),origin:new URL(origin).origin}));
  }
  function secret(id) { try { return JSON.parse(sessionStorage.getItem(secretPrefix + id) || 'null'); } catch (_) { return null; } }
  const getSecret = id => secret(id)?.value || '';
  const clearSecret = id => sessionStorage.removeItem(secretPrefix + id);
  function authorizeRequest(request, http) {
    const auth = http.auth;
    if (!auth || auth.placement === 'none') return clone(request);
    const credential = secret(auth.secretId);
    if (!credential?.value) throw new Error('Enter the tool API key for this tab.');
    const url = new URL(request.url);
    if (url.origin !== credential.origin) throw new Error('The endpoint changed. Re-enter the key for this server.');
    const result = clone(request), value = (auth.prefix || '') + credential.value;
    if (auth.placement === 'query') { url.searchParams.set(auth.name,value); result.url = url.href; }
    else if (auth.placement === 'header') result.headers = {...result.headers,[auth.name]:value};
    else throw new Error('Invalid authentication placement.');
    return result;
  }
  function redact(value) {
    let text = typeof value === 'string' ? value : JSON.stringify(value,null,2);
    for (let i=0;i<sessionStorage.length;i++) {
      const key = sessionStorage.key(i); if (!key.startsWith(secretPrefix)) continue;
      const credential = secret(key.slice(secretPrefix.length))?.value;
      if (credential) for (const form of [credential,encodeURIComponent(credential)]) text = text.split(form).join('[REDACTED]');
    }
    return text;
  }
  function validateRecord(record) {
    if (record?.schemaVersion !== 1 || !/^[a-zA-Z0-9_-]{1,100}$/.test(record.id || '') || typeof record.title !== 'string' || !record.title.trim() || record.title.length > 120) throw new Error('Нужны schemaVersion: 1, уникальный id и название инструмента.');
    const schema = validate(record.tool);
    if (typeof record.tool.parameters !== 'string' || Object.values(schema.properties).some(spec => !spec || typeof spec !== 'object' || Array.isArray(spec))) throw new Error('parameters: свойства должны содержать объекты JSON Schema.');
    if (schema.required !== undefined && (!Array.isArray(schema.required) || !schema.required.every(key => typeof key === 'string' && Object.hasOwn(schema.properties, key)))) throw new Error('parameters.required: нужны имена существующих аргументов.');
    if (!Array.isArray(record.tool.http.mappings || [])) throw new Error('HTTP mappings: нужен массив параметров.');
    (record.tool.http.mappings || []).forEach((item, index) => {
      if (!item || typeof item.key !== 'string' || typeof item.value !== 'string') throw new Error('HTTP mappings[' + index + '] (' + (item?.key || '?') + '): нужны строковые key и value. Для аргумента модели задайте value: "{{имя_аргумента}}"; testValue используется только для проверки.');
    });
    return clone(record);
  }
  function importRecord(value) {
    const record = validateRecord(value);
    if (get(record.id)) throw new Error('Инструмент с таким id уже подключён. Используйте новый id для другого материала.');
    record.builtin = false;
    return save(record);
  }
  const ready = Promise.all([MaterialCatalog.load('tools-manifest.json', 'tools', validateRecord), window.GdeltTool?.ready?.catch(() => errors.push('GDELT configuration unavailable.'))]).then(([result]) => {
    presets = result.records.map(record => ({...record, builtin:true})); errors.push(...result.errors);
    window.dispatchEvent(new Event('tool-library:change'));
  });
  window.ToolLibrary = {ready,errors,validateRecord,importRecord,list,get,newId,validate,save,remove,snapshot,resolveBinding,setPresetUrlSelection,setPresetProxy,resolveHttpUrl,buildRequest,authorizeRequest,setSecret,getSecret,clearSecret,redact};
})();
