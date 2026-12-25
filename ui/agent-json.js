// Portable agent configuration. request is exactly the Chat Completions preview.
// Local preferences and inactive controls stay outside the API payload.
const AgentJSON = (() => {
  const fail = field => { throw new Error(toolHttpText('Проверьте поле ', 'Check field ') + field); };
  const requireType = (ok, field) => { if (!ok) fail(field); };
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const number = (x, min, max, integer = false) => Number.isFinite(x) && x >= min && x <= max && (!integer || Number.isInteger(x));
  const names = {temperature:'temperature',topP:'top_p',frequencyPenalty:'frequency_penalty',presencePenalty:'presence_penalty',
    reasoningEffort:'reasoning_effort',verbosity:'verbosity',topLogprobs:'top_logprobs'};
  function serialize(name, provider, draft) {
    const request = buildOpenAIRequest(draft, [], '');
    const agent = {name, provider, includeContext:draft.includeContext, custom:{}};
    for (const [key,state] of Object.entries(draft.parameterOverrides || {})) {
      if (key !== 'baseUrl' && Object.hasOwn(CFG_OPENAI_PARAMETER_FIELDS,key) && state?.mode === 'default') agent.custom[key] = state.custom;
    }
    if (!request.response_format?.json_schema) agent.jsonSchema = draft.jsonSchema;
    if (!request.stream) agent.includeUsage = draft.includeUsage;
    if (!request.logprobs) agent.topLogprobs = draft.topLogprobs;
    if (!draft.toolsEnabled) {
      const inactive = buildOpenAIRequest({...draft, toolsEnabled:true}, [], '');
      agent.inactiveTools = {tools:inactive.tools,tool_choice:inactive.tool_choice,parallel_tool_calls:inactive.parallel_tool_calls};
    }
    if (draft.toolChoice !== 'function') agent.forcedTool = draft.forcedTool;
    // Tool credentials live in local credential slots. Never copy their values.
    agent.bindings = draft.tools.map(({http,adapter,mcp,libraryId,libraryTitle,libraryBase,libraryOverrides,librarySourceId,librarySourceTitle}) => ({http,adapter,mcp,libraryId,libraryTitle,libraryBase,libraryOverrides,librarySourceId,librarySourceTitle}));
    const result = {version:1,agent,request};
    const keys = allOpenAIProfiles().map(p=>openAIProviderKey(p.id)).filter(k=>k && k.length >= 8);
    if (JSON.stringify(sanitizeDebugValue(result,keys)) !== JSON.stringify(result)) {
      throw new Error(toolHttpText('Удалите API-ключ из текста или инструмента перед экспортом.','Remove the API key from the prompt or tool before exporting.'));
    }
    return result;
  }
  function parse(file) {
    requireType(file?.version === 1 && object(file.agent) && object(file.request), 'version / agent / request');
    const {agent:a,request:r} = file;
    for (const k of ['name','provider']) requireType(typeof a[k] === 'string' && a[k].trim() && a[k].length <= (k === 'name' ? 64 : 256), k);
    requireType(typeof r.model === 'string', 'model');
    requireType(typeof a.includeContext === 'boolean','agent.includeContext');
    requireType(a.bindings === undefined || Array.isArray(a.bindings),'agent.bindings');
    requireType(Array.isArray(r.messages) && r.messages.length <= 1 && r.messages.every(m=>m?.role==='system' && typeof m.content==='string'), 'messages');
    requireType(number(r.n,1,128,true) && number(r.max_completion_tokens,1,Number.MAX_SAFE_INTEGER,true),'n / max_completion_tokens');
    const config = {...CFG_OPENAI_DEFAULT_AGENT.config,systemPrompt:r.messages[0]?.content ?? '',n:r.n,maxCompletionTokens:r.max_completion_tokens,
      includeContext:a.includeContext, toolsEnabled:r.tools !== undefined, parameterDefaults:{}, parameterOverrides:{}};
    for (const [key,api] of Object.entries(names)) config[key] = r[api] ?? '';
    for (const [key,val] of [['logprobs',r.logprobs],['stream',r.stream],['includeUsage',r.stream_options?.include_usage]]) {
      requireType(val === undefined || typeof val === 'boolean',key);
      config[key] = val === undefined ? '' : String(val);
    }
    if (!r.stream) config.includeUsage = a.includeUsage ?? '';
    if (!r.logprobs) {
      requireType(r.top_logprobs === undefined,'top_logprobs');
      config.topLogprobs = a.topLogprobs ?? '';
    }
    requireType(r.stop === undefined || (Array.isArray(r.stop) && r.stop.length <= 4 && r.stop.every(x=>typeof x==='string' && x && !/[\r\n]/.test(x))), 'stop');
    config.stop = r.stop?.join('\n') ?? '';
    config.responseFormat = r.response_format?.type ?? '';
    config.jsonSchema = config.responseFormat==='json_schema' ? JSON.stringify(r.response_format.json_schema?.schema,null,2) : a.jsonSchema ?? '';
    const group = config.toolsEnabled ? r : a.inactiveTools ?? {tools:[]};
    requireType(Array.isArray(group.tools),'tools');
    config.toolChoice = group.tool_choice?.type ?? group.tool_choice ?? config.toolChoice;
    config.forcedTool = group.tool_choice?.function?.name ?? a.forcedTool ?? '';
    config.parallelToolCalls = group.parallel_tool_calls ?? config.parallelToolCalls;
    config.tools = group.tools.map((entry,i)=>{
      const f = entry?.function;
      requireType(entry?.type==='function' && typeof f?.name==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(f.name) && object(f.parameters) &&
        typeof f.description==='string' && typeof f.strict==='boolean','tools['+i+']');
      const {http,adapter,mcp,libraryId,libraryTitle,libraryBase,libraryOverrides,librarySourceId,librarySourceTitle} = a.bindings?.[i] ?? {};
      if (mcp) McpLibrary.validate(mcp.server);
      if (libraryOverrides) requireType(Array.isArray(libraryOverrides),'libraryOverrides');
      if (http) requireType(object(http) && typeof http.url==='string' && Array.isArray(http.mappings) && http.mappings.every(object),'http');
      return {http,adapter,mcp,libraryId,libraryTitle,libraryBase,libraryOverrides,librarySourceId,librarySourceTitle,name:f.name,description:f.description,strict:f.strict,parameters:JSON.stringify(f.parameters,null,2)};
    });
    for (const [key,id] of Object.entries(CFG_OPENAI_PARAMETER_FIELDS)) {
      if (key==='baseUrl') continue;
      const field = document.getElementById(id);
      const check = value => {
        if (field.type==='checkbox') return typeof value==='boolean';
        if (field.type==='number') return value==='' || number(value,field.min===''?-Infinity:Number(field.min),field.max===''?Infinity:Number(field.max),field.step==='1');
        if (field.tagName==='SELECT') return [...field.options].some(o=>o.value===value);
        return typeof value==='string';
      };
      requireType(check(config[key]),key);
      const initial = CFG_OPENAI_DEFAULT_AGENT.config[key];
      const changed = config[key] !== initial;
      const custom = changed ? config[key] : a.custom?.[key];
      if (custom !== undefined && custom !== initial) {
        requireType(check(custom),key);
        config.parameterOverrides[key] = {mode:changed?'custom':'default',custom};
      }
    }
    OpenAIGeneration.parameters(config,fail);
    // Reject unsupported data rather than silently dropping a hand-edited API field.
    const normalized = value => JSON.stringify(value,(_,v)=>object(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])) : v);
    const preview = buildOpenAIRequest({...config,model:r.model},[], '');
    requireType(normalized(preview) === normalized(r),'request');
    return {name:a.name.trim(),provider:a.provider.trim(),model:r.model.trim(),config};
  }
  return {serialize,parse};
})();
