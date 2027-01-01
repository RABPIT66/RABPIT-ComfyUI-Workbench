const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p)),html=read('index.html');
const refs=[...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/g)].map(m=>m[1]).filter(p=>!p.startsWith('http')&&!p.startsWith('#'));
for(const p of refs)assert(fs.statSync(path.join(root,p.split('?')[0])).isFile(),p);
const context={window:{}};
vm.runInNewContext(read('assets/js/tag-dictionary.js'),context);
vm.runInNewContext(read('workflow/browser-bundle.js'),context);
const bundled=context.window.TaggerWorkflowBundle;
for(const entry of json('workflow/registry.json').packages){
 const c=json('workflow/'+entry.path),base=path.posix.dirname('workflow/'+entry.path),p=bundled.find(row=>row.id===c.id);
 assert(p,c.id);assert.equal(JSON.stringify(p.graph),JSON.stringify(json(base+'/'+c.graph)));
 const expected={...c,enabled:entry.enabled!==false&&c.enabled!==false,graph:json(base+'/'+c.graph),ui:c.uiGraph?json(base+'/'+c.uiGraph):null};
 assert.equal(JSON.stringify(p),JSON.stringify(expected));
 for(const list of Object.values(c.bindings||{}))for(const b of list){const n=p.graph[b.node];assert(n);assert(!b.input||Object.hasOwn(n.inputs,b.input));assert(!b.expectedClass||b.expectedClass===n.class_type);}
}
context.window.TaggerWorkflowCatalog={profile:id=>bundled.find(p=>p.id===id)};
vm.runInNewContext(read('system/defaults/anima-inpaint.js'),context);
assert.equal(JSON.stringify(context.window.TaggerInpaintWorkflow),JSON.stringify(json('workflow/anima-inpaint/workflow.api.json')));
assert.equal(JSON.stringify(context.window.TaggerBundledData['tag_dictionary.json']),JSON.stringify(json('assets/json/tag_dictionary.json')));
assert(Array.isArray(json('user_data/wildcards/templates.json')));
assert.equal(context.window.TaggerInpaintWorkflow['113'].inputs.name,'anima-lllite-inpainting-v2.safetensors');
assert.equal(bundled.some(p=>p.id==='builtin-anima-int8-turbo-x2'),false);
assert.equal(context.window.TaggerBundledData['tag_dictionary.json'].schemaId,'image-tagger-tag-dictionary');
console.log('PASS HTML references, all package/bundle pairs, semantic node bindings, dictionary and inpaint compatibility shim');
