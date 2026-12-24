// Shared by the preview, chat and tool continuations.
const OpenAIGeneration = (() => {
  const fields = {
    stop: 'openai-stop', frequencyPenalty: 'openai-frequency-penalty',
    presencePenalty: 'openai-presence-penalty', responseFormat: 'openai-response-format',
    jsonSchema: 'openai-json-schema', stream: 'openai-stream', includeUsage: 'openai-include-usage'
  };

  function parameters(config, invalid = () => {}) {
    const body = {};
    const stops = config.stop?.split(/\r?\n/).filter(Boolean) || [];
    if (stops.length > 4) invalid(fields.stop, 'Укажите до четырёх строк.', 'Enter up to four lines.');
    else if (stops.length) body.stop = stops;
    for (const [key, name] of [['frequencyPenalty','frequency_penalty'], ['presencePenalty','presence_penalty']]) {
      const value = config[key];
      if (value == null || value === '') continue;
      if (Number.isFinite(value) && value >= -2 && value <= 2) body[name] = value;
      else invalid(fields[key], 'Введите число от −2 до 2.', 'Enter a number from −2 to 2.');
    }
    const type = config.responseFormat;
    if (type === 'json_schema') {
      let schema;
      try { schema = JSON.parse(config.jsonSchema); } catch { /* reported below */ }
      if (!schema || schema.type !== 'object' || !schema.properties ||
          typeof schema.properties !== 'object' || Array.isArray(schema.properties) ||
          (schema.required !== undefined && (!Array.isArray(schema.required) ||
            schema.required.some(k => typeof k !== 'string' || !Object.hasOwn(schema.properties, k))))) {
        invalid(fields.jsonSchema, 'Вставьте схему объекта с properties. Проверьте JSON и required.',
          'Paste an object schema with properties. Check JSON and required.');
      } else body.response_format = { type, json_schema: { name: 'result', strict: true, schema } };
    } else if (type === 'text' || type === 'json_object') body.response_format = { type };
    if (['true','false'].includes(config.stream)) body.stream = config.stream === 'true';
    if (body.stream && ['true','false'].includes(config.includeUsage)) {
      body.stream_options = { include_usage: config.includeUsage === 'true' };
    }
    return body;
  }

  // SSE framing is independent of UTF-8 and network chunk boundaries.
  async function readStream(response, onText, ru) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const choices = new Map();
    const result = { object: 'chat.completion' };
    let buffer = '', raw = '', done = false;
    function consume(event) {
      const data = event.split(/\r\n|\r|\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).replace(/^ /, '')).join('\n');
      if (!data) return;
      if (data.trim() === '[DONE]') { done = true; return; }
      const chunk = JSON.parse(data);
      if (chunk.error) throw new Error(chunk.error.message || 'SSE error');
      for (const key of ['id','model','created','usage','system_fingerprint']) {
        if (chunk[key] != null) result[key] = chunk[key];
      }
      for (const { index = 0, delta = {}, finish_reason, logprobs } of chunk.choices || []) {
        if (!choices.has(index)) choices.set(index, { index, message:{role:'assistant',content:''}, finish_reason:null });
        const choice = choices.get(index);
        const msg = choice.message;
        for (const key of ['content','reasoning_content','reasoning','refusal']) {
          if (typeof delta[key] === 'string') msg[key] = (msg[key] || '') + delta[key];
        }
        if (index === 0 && delta.content) onText(msg.content);
        for (const part of delta.tool_calls || []) {
          const calls = msg.tool_calls ||= [];
          const call = calls[part.index ?? 0] ||= { type:'function', function:{name:'', arguments:''} };
          if (part.id) call.id = part.id;
          call.function.name += part.function?.name || '';
          call.function.arguments += part.function?.arguments || '';
        }
        if (logprobs?.content) (choice.logprobs ||= {content:[]}).content.push(...logprobs.content);
        if (finish_reason != null) choice.finish_reason = finish_reason;
      }
    }
    try {
      while (!done) {
        const part = await reader.read();
        const text = decoder.decode(part.value, {stream: !part.done});
        raw += text;
        buffer += text;
        let boundary;
        while (!done && (boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffer))) {
          consume(buffer.slice(0, boundary.index));
          buffer = buffer.slice(boundary.index + boundary[0].length);
        }
        if (part.done) {
          if (!done) consume(buffer);
          break;
        }
      }
      if (!done || !choices.size) throw new Error(ru ? 'Неполный поток SSE. Проверьте Debug.' : 'Incomplete SSE stream. Check Debug.');
      result.choices = [...choices.values()].sort((a,b) => a.index - b.index);
      return { result, raw };
    } catch (error) {
      error.partialStream = raw;
      throw error;
    } finally {
      reader.cancel().catch(() => {});
    }
  }
  return { fields, parameters, readStream };
})();
if (typeof module !== 'undefined') module.exports = OpenAIGeneration;
