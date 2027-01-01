const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const text=fs.readFileSync('system/src/features/inpaint/workspace.js','utf8');
const code=text.slice(text.indexOf("for(const id of ['ipBrush','ipOpacity'])"),text.indexOf('document.addEventListener(\'keydown\',resizeBrushShortcut);'));
const maxSize=text.match(/id="ipBrush"[^>]*max="(\d+)"/)[1];assert.equal(maxSize,'300');
const fields={ipBrush:{min:'1',max:maxSize,value:'30'},ipBrushValue:{},ipOpacity:{min:'0.05',max:'1',value:'0.5'},ipOpacityValue:{}};let cursors=0;
for(const key of ['ipBrush','ipOpacity'])fields[key].dispatchEvent=()=>fields[key].oninput();
const env=vm.createContext({$:id=>fields[id],active:true,busy:false,document:{querySelector:()=>null},Event:class{},updateCursor:()=>cursors++});vm.runInContext(code,env);
const key=(code,extra={})=>{const e={code,preventDefault(){this.prevented=true;},stopPropagation(){},target:{closest:()=>false},...extra};env.resizeBrushShortcut(e);return e;};
assert(key('BracketLeft').prevented);assert.equal(fields.ipBrush.value,'25');assert.equal(fields.ipBrushValue.textContent,'25');assert.equal(cursors,1);
key('BracketRight');assert.equal(fields.ipBrush.value,'30');
fields.ipBrush.value='299';key('BracketRight');assert.equal(fields.ipBrush.value,'300');key('BracketRight');assert.equal(fields.ipBrush.value,'300');fields.ipBrush.value='2';key('BracketLeft');assert.equal(fields.ipBrush.value,'1');
for(const opts of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{defaultPrevented:true},{target:{closest:()=>true}}]){fields.ipBrush.value='30';assert(!key('BracketRight',opts).prevented);assert.equal(fields.ipBrush.value,'30');}
assert(key('BracketRight',{shiftKey:true}).prevented);assert.equal(fields.ipOpacityValue.textContent,'0.6');assert.equal(fields.ipBrush.value,'30');
key('BracketLeft',{shiftKey:true});assert.equal(fields.ipOpacityValue.textContent,'0.5');
env.active=false;assert(!key('BracketRight').prevented);env.active=true;env.busy=true;assert(!key('BracketRight').prevented);env.busy=false;env.document.querySelector=()=>({});assert(!key('BracketRight').prevented);
fields.ipOpacity.oninput();assert.equal(fields.ipOpacityValue.textContent,'0.5');
console.log('PASS bracket resize, slider value/cursor synchronization, limits, inactive/busy/modal/typing/modifier exclusions');
