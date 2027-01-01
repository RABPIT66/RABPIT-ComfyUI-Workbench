const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8')),context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'system/src/features/generation/workflow-inputs.js'),'utf8'),context);
const cleanup=context.window.TaggerWorkflowInputs.cleanupBuiltin;
for(const entry of read('workflow/registry.json').packages){
 const c=read('workflow/'+entry.path),base=path.posix.dirname(entry.path),g=read('workflow/'+base+'/'+c.graph);
 const live=new Set(),visit=id=>{if(live.has(id))return;assert(g[id],'missing node '+id);live.add(id);for(const value of Object.values(g[id].inputs))if(Array.isArray(value)&&value.length===2&&typeof value[0]==='string'&&Number.isInteger(value[1]))visit(value[0]);};
 for(const [id,n]of Object.entries(g))if(n.class_type==='SaveImage')visit(id);
 assert.equal(live.size,Object.keys(g).length,c.id+' has unused nodes');
 if(c.id==='moss-layout'){assert.equal(c.name,'MOSS Yume 0.1');assert(!Object.values(g).some(n=>['PreviewAny','TextGenerate','PrimitiveStringMultiline','ComfySwitchNode'].includes(n.class_type)));assert.deepEqual(g['18:4'].inputs.text,['36',0]);assert.deepEqual(g['18:7'].inputs.model,['18:15',0]);}
 if(c.id==='example-anima-int8-turbo')assert(!Object.values(g).some(n=>['RegexExtract','Text Multiline'].includes(n.class_type)));
}
const c=read('workflow/moss-layout/config.json'),graph=read('workflow/moss-layout/workflow.api.json');
const p={...c,name:'MOSS Layout',graph,run:{samplerCfg:3.7,samplerSeedMode:'fixed',samplerSeed:123},seedModes:{'18:7:seed':'fixed'}};
Object.assign(graph,{'37':{class_type:'PreviewAny',inputs:{source:['36',0]}},'18:17':{class_type:'PrimitiveStringMultiline',inputs:{value:['37',0]}},'18:14':{class_type:'PrimitiveStringMultiline',inputs:{value:'old expansion instructions'}},'18:11':{class_type:'TextGenerate',inputs:{prompt:['18:17',0],system_prompt:['18:14',0],clip:['18:2',0]}},'18:16':{class_type:'ComfySwitchNode',inputs:{switch:false,on_false:['18:17',0],on_true:['18:11',0]}},'18:13':{class_type:'PreviewAny',inputs:{source:['18:16',0]}},'18:32':{class_type:'ComfySwitchNode',inputs:{switch:true,on_false:['18:1',0],on_true:['18:15',0]}}});
graph['18:4'].inputs.text=['18:13',0];graph['18:7'].inputs.model=['18:32',0];p.options={expandPrompt:{node:'18:16',input:'switch'}};
const custom=JSON.parse(JSON.stringify({...p,builtin:false})),customBefore=JSON.stringify(custom);
assert.equal(cleanup(custom),false);assert.equal(JSON.stringify(custom),customBefore);
const enabled=JSON.parse(JSON.stringify(p));enabled.graph['18:16'].inputs.switch=true;cleanup(enabled);assert(enabled.graph['18:11'],'enabled expansion must remain');
assert(cleanup(p));assert.equal(p.name,'MOSS Yume 0.1');assert(!p.graph['18:11']);assert.deepEqual(p.run,{samplerCfg:3.7,samplerSeedMode:'fixed',samplerSeed:123});assert.equal(p.seedModes['18:7:seed'],'fixed');assert.equal(cleanup(p),false);
console.log('PASS builtin output reachability, removed dependencies, safe saved-profile cleanup, active branches, custom isolation and override preservation');
