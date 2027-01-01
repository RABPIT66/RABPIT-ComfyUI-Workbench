const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8')),context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'system/src/features/generation/workflow-inputs.js'),'utf8'),context);const M=context.window.TaggerWorkflowInputs;
const config=read('workflow/moss-layout/config.json'),graph=read('workflow/moss-layout/workflow.api.json');
assert(!Object.values(graph).some(n=>n.class_type==='ResolutionSelector'));
assert.equal(graph['18:6'].class_type,'EmptyFlux2LatentImage');assert.equal(config.bindings.width[0].node,'18:6');assert.equal(config.bindings.height[0].node,'18:6');assert(!config.bindings.mossLayout);
const p={...config,builtin:false,graph,bindings:JSON.parse(JSON.stringify(config.bindings)),run:{samplerCfg:3.7,samplerSteps:19,samplerSeed:777,samplerSeedMode:'fixed'}};
delete p.mossBindingRevision;p.bindings.mossLayout=[{node:'36',input:''}];p.bindings.positive=[{node:'18:4',input:'text'}];
p.graph['33']={class_type:'ResolutionSelector',inputs:{aspect_ratio:'1:1 (Square)',megapixels:1,multiple:16}};
p.graph['18:6'].inputs.width=832;p.graph['18:6'].inputs.height=1216;
for(const id of ['34','36'])Object.assign(p.graph[id].inputs,{width:['33',0],height:['33',1]});
p.resolution={strategy:'selector',node:'33'};
M.normalize(p);
assert(!p.graph['33']);assert(!p.resolution);assert(!p.bindings.mossLayout);assert.equal(p.bindings.positive[0].node,'36');assert.equal(p.bindings.positive[0].input,'prompt');
assert.equal(JSON.stringify(M.requiredRoles(p)),JSON.stringify(['positive','negative','sampler','boundingBoxes']));
for(const id of ['18:6','34','36']){assert.equal(p.graph[id].inputs.width,832);assert.equal(p.graph[id].inputs.height,1216);}
assert.equal(p.run.samplerCfg,3.7);assert.equal(p.run.samplerSteps,19);assert.equal(p.run.samplerSeed,777);assert.equal(p.run.samplerSeedMode,'fixed');
const compiled=M.apply(p,JSON.parse(JSON.stringify(p.graph)),'a quiet scene',{width:1536,height:896});
for(const id of ['18:6','34','36']){assert.equal(compiled[id].inputs.width,1536);assert.equal(compiled[id].inputs.height,896);}
assert.equal(JSON.stringify(compiled['36'].inputs.element),JSON.stringify(['34',2]));assert.equal(compiled['34'].class_type,'CreateBoundingBoxes');
p.bindings.boundingBoxes=[];assert.throws(()=>M.validate(p),/바운딩 박스/);p.bindings.boundingBoxes=[{node:'34',input:''}];
p.bindings.positive=[];M.normalize(p);assert.equal(p.bindings.positive.length,0);assert.throws(()=>M.validate(p),/MOSS 레이아웃/);
console.log('PASS latent-based MOSS dimensions, selector removal, legacy binding migration, preserved overrides, one layout binding, required bbox and unchanged region pipeline');
