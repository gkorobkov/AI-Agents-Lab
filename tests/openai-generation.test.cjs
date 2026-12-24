const test = require('node:test');
const assert = require('node:assert/strict');
const {parameters, readStream} = require('../ui/openai-generation.js');
const lab = require('../ui/lab-chat-completions.json');

test('existing agents omit additional fields; explicit zero and false survive', () => {
  assert.deepEqual(parameters({}), {});
  assert.deepEqual(parameters({stop:'', frequencyPenalty:0, presencePenalty:-2,
    stream:'false', includeUsage:'true', jsonSchema:'invalid'}), {
    frequency_penalty:0, presence_penalty:-2, stream:false
  });
  assert.deepEqual(parameters({stream:'true', includeUsage:'false'}),
    {stream:true, stream_options:{include_usage:false}});
  assert.deepEqual(parameters({stream:'true'}), {stream:true});
  assert.deepEqual(parameters({responseFormat:'json_object'}), {response_format:{type:'json_object'}});
});

test('preserve spaces in stop markers and reject out-of-range values', () => {
  assert.deepEqual(parameters({stop:' a \r\n\nEND'}), {stop:[' a ','END']});
  const errors = [];
  assert.deepEqual(parameters({stop:'1\n2\n3\n4\n5', frequencyPenalty:2.1, presencePenalty:-3,
    responseFormat:'json_schema', jsonSchema:'{'}, id=>errors.push(id)), {});
  assert.equal(errors.length,4);
});

test('lab schema is pasted directly, and all in-app settings links resolve', () => {
  const html = require('node:fs').readFileSync(require.resolve('../ui/index.html'),'utf8');
  assert.equal(lab.experiments.items.length,21);
  const jsonSchema = lab.experiments.items[16].blocks.find(b=>b.label==='JSON Schema').text;
  const {response_format} = parameters({responseFormat:'json_schema',jsonSchema});
  assert.equal(response_format.json_schema.strict,true);
  assert.deepEqual(response_format.json_schema.schema.required,['city','country']);
  for (const item of lab.experiments.items.slice(14,18)) {
    const links = item.blocks.filter(b=>b.openBeside==='settings');
    assert.ok(links.length);
    for (const link of links) assert.ok(html.includes('id="' + link.href.split('field=')[1] + '"'));
  }
});

test('split UTF-8, multiple choices, usage-only event and fragmented tool arguments', async () => {
  const events = [
    {choices:[{index:1,delta:{content:'B'}},{index:0,delta:{role:'assistant'}}]},
    {choices:[{index:0,delta:{content:'Па',tool_calls:[{index:0,id:'call',function:{name:'lookup',arguments:'{'}}]}}]},
    {choices:[{index:0,delta:{content:'риж',tool_calls:[{index:0,function:{arguments:'}'}}]},finish_reason:'tool_calls'}]},
    {choices:[],usage:{total_tokens:12}}
  ];
  const raw = ': ping\r\n\r\n'+events.map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('')+'data: [DONE]\n\n';
  const response = new Response(new ReadableStream({start(controller) {
    for (const byte of new TextEncoder().encode(raw)) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }}));
  const live = [];
  const stream = await readStream(response, text=>live.push(text), false);
  assert.equal(stream.raw,raw);
  assert.deepEqual(live,['Па','Париж']);
  assert.equal(stream.result.choices[1].message.content,'B');
  assert.equal(stream.result.choices[0].message.tool_calls[0].function.arguments,'{}');
  assert.equal(stream.result.usage.total_tokens,12);
});

test('an interrupted stream or provider error cannot become a successful reply', async () => {
  for (const raw of ['data: {"choices":[{"index":0,"delta":{"content":"x"}}]}\n\n',
    'data: {"error":{"message":"unsupported"}}\n\n','data: malformed\n\n']) {
    await assert.rejects(readStream(new Response(raw),()=>{},false), error=>error.partialStream===raw);
  }
});
