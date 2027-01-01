const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('system/src/features/library/templates-runtime.js','utf8');
const history=source.slice(source.indexOf('function recordAllTemplates('),source.indexOf('async function saveTagLogTemplates('));
const cache=source.split('\n').find(line=>line.startsWith('function cacheTemplate('));
const writes=[],waiting=[];
const c=vm.createContext({assert,setTimeout,clearTimeout,window:{__indexReady:true},Date,console,
 requestTemplates:(_,payload)=>{writes.push(payload.items.map(row=>row.id));return new Promise((resolve,reject)=>waiting.push({resolve,reject}));}});
vm.runInContext(`
const contextsTemplates=new Map([['root',{bridge:true}]]),historiesTemplates=new Map(),savedTemplates=new Map(),pendingTemplates=new Map(),writingTemplates=new Map();
let loadingHistory=0,historyWriting=null,historyTimer=0,historyRetryAt=0,maxHistoryOrder=0,storageError='';
const contextTemplates=directory=>contextsTemplates.get(directory);
const serialItem=item=>({...item}),templateKey=(directory,path)=>directory+'|'+path;
const showStatus=text=>{storageError=text;},clearStorageError=()=>{storageError='';},trimRestoredPreviews=()=>{};
const row=id=>({id,url:id+'.png',status:'done',owner:{key:'owner',path:'template.png',directory:'root'}});
${cache}
${history}
`,c);

(async()=>{
 vm.runInContext("recordAllTemplates([row('first')]);globalThis.first=flushHistory();",c);
 await Promise.resolve();
 assert.deepEqual(writes.map(ids=>Array.from(ids)),[['first']]);
 vm.runInContext("for(let i=0;i<1000;i++)recordAllTemplates([row('first'),row('second')]);assert.equal(flushHistory(),first);assert.equal(pendingTemplates.get('owner').items.size,1);",c);
 waiting.shift().resolve({items:[{id:'first'}]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(writes.map(ids=>Array.from(ids)),[['first'],['second']]);
 waiting.shift().reject(Error('disk busy'));
 await c.first;
 vm.runInContext("assert.match(storageError,/disk busy/);assert.equal(historyTimer,0);assert.equal(pendingTemplates.get('owner').items.size,1);globalThis.retry=flushHistory();",c);
 await Promise.resolve();
 assert.deepEqual(writes.map(ids=>Array.from(ids)),[['first'],['second'],['second']]);
 waiting.shift().resolve({items:[{id:'second'}]});
 await c.retry;
 vm.runInContext("assert.equal(pendingTemplates.size,0);assert.equal(writingTemplates.size,0);assert.equal(storageError,'');",c);
 console.log('PASS coalesced history writes and retained retry after storage failure');
})().catch(error=>{console.error(error);process.exitCode=1;});
