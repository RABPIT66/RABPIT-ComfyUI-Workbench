const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const context=vm.createContext({window:{},console});vm.runInContext(read('src/features/generation/workflow-codec.js'),context);
const graph={'5':{class_type:'CLIPTextEncode',inputs:{text:'custom negative-v2'}}};
for(const format of ['image-tagger-workflow-profile-v1','image-tagger-workflow-profile']){
 const p={id:'custom',graph,bindings:{negative:[{node:'5',input:'text'}]},uiVersion365:1};
 const result=context.window.__workflowCodec.convert({format,profile:p});
 assert.equal(result.graph['5'].inputs.text,'custom negative-v2');assert.equal(result.profile.uiVersion365,1);
}
const source=read('src/features/generation/workflow-runtime.js');
const start=source.indexOf('function restoreWorkflowCompatibility('),end=source.indexOf('state.profiles.forEach(initializeRun);');
const env=vm.createContext({assert,workspace:'pose',window:{},clone:x=>JSON.parse(JSON.stringify(x)),roles:['positive','negative','output','width','height','sampler','image','mask'].map(k=>[k]),defaultNegative:'default negative',suggest:()=>({sampler:[]}),promptFields:()=>['text'],initializeSampler:()=>{}});
vm.runInContext(source.slice(start,end),env);
vm.runInContext(`const p={id:'example-anima-int8-turbo',builtin:true,uiVersion365:1,defaultNegative414:true,loras366:[{path:'lora-v2.safetensors'}],bindings:{positive:[{node:'77',input:'text'}],negative:[{node:'5',input:'text'}],sampler:[]},graph:{'5':{inputs:{text:'user negative'}},'77':{inputs:{text:'user positive'}}},run:{samplerCfg:3.2}};initializeRun(p);assert.equal(p.bindings.positive[0].node,'77');assert.equal(p.graph['5'].inputs.text,'user negative');assert.equal(p.run.samplerCfg,3.2);assert.equal(p.uiVersion,1);assert.equal(p.defaultNegative,true);assert.equal(p.lorasLora[0].path,'lora-v2.safetensors');const q={uiVersion:2,uiVersion365:1,defaultNegative:false,defaultNegative414:true};restoreWorkflowCompatibility(q);assert.equal(q.uiVersion,2);assert.equal(q.defaultNegative,false);`,env);
assert(source.includes('JSON.stringify(exportGraph(),null,2)'));
console.log('PASS both exported profile formats import; legacy workflow markers preserve user bindings/negative/configuration; ComfyUI API export replaces the profile envelope');
