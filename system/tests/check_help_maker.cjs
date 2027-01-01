const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('help/help.html','utf8'),data=JSON.parse(fs.readFileSync('help/help_defaults.json','utf8'));
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(script);
const ctx=vm.createContext({clone:x=>JSON.parse(JSON.stringify(x))});vm.runInContext(script.slice(script.indexOf('function validModel('),script.indexOf('let loaded;')),ctx);
assert.equal(ctx.validModel(data).pages.length,data.pages.length);assert(data.pages.length>=28);
for(const id of ['purpose','dictionary-basic','tagging-order','selected-tags','recommended-tags','canvas-basic','canvas-controls','inpaint','library-concept','library-templates','library-gallery','library-history','library-trash','sidebar-wildcards','sidebar-comfy','sidebar-inpaint-settings','maker'])assert(data.pages.some(p=>p.id===id),id);
const bad=JSON.parse(JSON.stringify(data));bad.pages[0].annotations[0].x=101;assert.throws(()=>ctx.validModel(bad));bad.pages[0].annotations=[];bad.pages[0].image='javascript:alert(1)';assert.throws(()=>ctx.validModel(bad));
vm.runInContext(script.split('\n').find(s=>s.startsWith('function matches(')),ctx);assert(ctx.matches(data.pages.find(p=>p.id==='inpaint'),'마스크'));assert(ctx.matches(data.pages.find(p=>p.id==='selected-tags'),'가중치'));
vm.runInContext(script.split('\n').find(s=>s.startsWith('function bound(')),ctx);const rect={x:95,y:-10,w:30,h:150};ctx.bound(rect);assert.equal(rect.x+rect.w,100);assert.equal(rect.y,0);assert.equal(rect.h,100);
assert(!new RegExp(['local'+'Storage','session'+'Storage','indexed'+'DB'].join('|')).test(html));
const settings=fs.readFileSync('index.html','utf8').match(/<select data-setting-key="tagImageVisibility">([\s\S]*?)<\/select>/)[1];assert.deepEqual([...settings.matchAll(/value="(.*?)"/g)].map(m=>m[1]),['all','selected','hover','none']);
assert(fs.readFileSync('system/src/core/bootstrap.js','utf8').includes('tagImageVisibility: "all"'));
assert(fs.readFileSync('system/src/features/workspace/layout-runtime.js','utf8').includes("window.open('help/help.html','_blank','noopener')"));
console.log('PASS help draft '+data.pages.length+' pages, schema/rectangle bounds, search, external assets, no browser storage, help link and image defaults');

for(const file of ["layout-runtime.js","gallery-runtime.js"])assert(!fs.readFileSync("system/src/features/workspace/"+file,"utf8").includes("workspace-help-dialog"),file+" stale help-dialog reference");

assert(!html.includes("helpData"));assert(!script.includes("/api/user-store"));assert(script.includes("new URL('manual',API)"));assert(html.includes("minmax(240px,1fr) minmax(0,2fr)"));

assert.deepEqual(data.pages.slice(1,4).map(p=>p.title),['1.1. 이미지 태깅','1.2. ComfyUI 이미지 생성','1.3. ComfyUI 인페인트']);
for(const page of data.pages){assert(!page.body.includes('\n\n'),page.id+' long body');assert.equal(page.annotations.filter(a=>a.role==='controls').length,1,page.id+' controls');}
assert(!html.includes('imageCaption'));assert(!html.includes('<figcaption'));assert(html.includes("a.kind==='text'"));assert(html.includes('calc(100dvh - 112px)'));

assert.equal(data.pages[0].title,"★기초 설정");assert.deepEqual(data.pages[0].annotations.slice(1).map(a=>a.title),["폴더 열기","ComfyUI output폴더 설정","API주소 설정","기본 워크플로 필요 모델"]);

const requiredHelp=data.pages[0].annotations.at(-1).text;
const defaultGraph=JSON.parse(fs.readFileSync('system/src/core/bootstrap.js','utf8').match(/const COMFY_API_WORKFLOW_TEMPLATE = (.*);/)[1]);
const inpaintGraph=JSON.parse(fs.readFileSync('system/defaults/anima_inpaint.json','utf8'));
for(const graph of [defaultGraph,inpaintGraph])for(const node of Object.values(graph))for(const [key,value] of Object.entries(node.inputs||{}))if(['unet_name','clip_name','vae_name','lora_name','model_name'].includes(key)||node.class_type==='ModelPatchLoader'&&key==='name')assert(requiredHelp.includes(value),'Missing required model '+value);
