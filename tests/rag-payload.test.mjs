import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

await import('../ui/rag-payload.js');
globalThis.window = {};
await import('../ui/json-viewer.js');
const {build, normalize, validate, edit, metadataFilter, scope} = globalThis.RagPayload;
const {arrayWindow} = window.JsonViewer;
const defaultKeys = {content:'text', metadata:'metadata'};
const customKeys = {content:'pageContent', metadata:'attributes'};

test('builds nested payloads with literal, configurable keys', () => {
  const metadata = {source_name:'example.txt', chunk_index:1, import_id:'id'};
  assert.deepEqual(build('content',metadata,defaultKeys), {text:'content',metadata});
  assert.deepEqual(build('content',metadata,customKeys), {pageContent:'content',attributes:metadata});
  assert.notEqual(build('content',metadata,customKeys).attributes, metadata);
});

test('normalizes current, historical, and flat payloads without guessing other keys', () => {
  const metadata = {import_id:'id'};
  const configs = [customKeys,defaultKeys];
  for (const config of configs) {
    const raw = build('chunk',metadata,config);
    const result = normalize(raw,configs,'text');
    assert.equal(result.kind,'nested');
    assert.equal(result.text,'chunk');
    assert.equal(result.rawPayload,raw);
    assert.deepEqual(result.metadata,metadata);
  }
  assert.deepEqual(normalize({text:'legacy',...metadata},configs,'text').metadata,metadata);
  assert.equal(normalize({message:'text',info:{}},configs,'text').kind,'unknown');
  assert.equal(normalize(Object.create({text:'inherited',metadata}),configs,'text').kind,'unknown');
});

test('changes text and metadata inside the existing structure and retains unrelated fields', () => {
  const raw={pageContent:'old',attributes:{},external:42};
  const result=normalize(raw,[customKeys],'text');
  assert.deepEqual(edit(result,'new',{tag:true},'text'), {pageContent:'new',attributes:{tag:true},external:42});
  assert.equal(raw.pageContent,'old');
  assert.deepEqual(edit(normalize({text:'old',tag:false},[],'text'),'new',{tag:true},'text'), {text:'new',tag:true});
});

test('trims keys and rejects empty, equal, path-like, and reserved names', () => {
  assert.deepEqual(validate({content:' page_content-1 ',metadata:' Data2 '}).config, {content:'page_content-1',metadata:'Data2'});
  for (const key of ['', ' ', 'meta[].text', 'meta.text', 'кириллица', '__proto__', 'constructor', 'prototype']) {
    assert.equal(validate({content:key,metadata:'meta'}).valid,false, key);
    assert.equal(validate({content:'text',metadata:key}).valid,false, key);
  }
  assert.equal(validate({content:'same',metadata:' same '}).valid,false);
  assert.notEqual(scope('http://localhost:6333','A'),scope('http://localhost:6333','B'));
  assert.notEqual(scope('http://localhost:6333','A'),scope('http://localhost:6334','A'));
});

test('matches exact metadata values across legacy and known nested paths', () => {
  assert.deepEqual(metadataFilter('import_id','id',[customKeys,defaultKeys,customKeys]), {
    should:['import_id','attributes.import_id','metadata.import_id'].map(key=>({key,match:{value:'id'}}))
  });
  assert.deepEqual(metadataFilter('source_name','a.txt',[]), {
    must:[{key:'source_name',match:{value:'a.txt'}}]
  });
});

test('shows eight leading and three trailing elements without changing the array', () => {
  const source = readFileSync(new URL('../ui/index.html',import.meta.url),'utf8');
  const [,head,tail] = source.match(/pointArrayPreview: Object\.freeze\(\{head:(\d+), tail:(\d+)\}\)/);
  const options = {head:Number(head),tail:Number(tail)};
  const vector = Object.freeze(Array.from({length:1024},(_,index)=>index));
  assert.deepEqual(arrayWindow(vector.length,options),{head:8,tail:3,hidden:1013});
  assert.deepEqual(arrayWindow(vector.length,options,true),{head:1024,tail:0,hidden:0});
  assert.deepEqual(arrayWindow(11,options),{head:11,tail:0,hidden:0});
});
