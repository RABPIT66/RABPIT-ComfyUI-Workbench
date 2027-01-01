const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('system/src/features/library/templates-runtime.js','utf8');
const ask=source.split('\n').find(s=>s.startsWith('function askShell('));
class Node{constructor(text=''){this.textContent=text;this.children=[];this.attrs={};this.innerHTML='';this.classes=new Set();this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x)),toggle:(v,on)=>on?this.classes.add(v):this.classes.delete(v)};}append(...v){this.children.push(...v);}replaceChildren(){this.children=[];}setAttribute(k,v){this.attrs[k]=v;}focus(){}showModal(){}close(){}}
const dialog=new Node(),context=vm.createContext({assert,dialogShell:dialog,settle:null,elementShell:(_tag,_cls,text)=>new Node(text),iconShell:(glyph,label,fn,tone)=>{const n=new Node();n.innerHTML=glyph;n.title=label;n.attrs['aria-label']=label;n.onclick=fn;if(tone)n.classes.add(tone);return n;}});vm.runInContext(ask,context);
(async()=>{
let promise=vm.runInContext("askShell('태그 되돌리기','복원할까요?',undefined,{confirm:true})",context);
let actions=dialog.children.at(-1),[apply,cancel]=actions.children;assert(apply.innerHTML.includes('<circle'));assert.equal(apply.title,'확인');assert(apply.classes.has('green'));assert.equal(cancel.title,'취소');assert(cancel.classes.has('red'));apply.onclick();assert.equal(await promise,true);
promise=vm.runInContext("askShell('태그 되돌리기','복원할까요?',undefined,{confirm:true})",context);dialog.children.at(-1).children[1].onclick();assert.equal(await promise,null);
promise=vm.runInContext("askShell('휴지통으로 이동','삭제할까요?')",context);actions=dialog.children.at(-1);assert.equal(actions.children[1].innerHTML,'trash');actions.children[0].onclick();assert.equal(await promise,null);
assert(source.includes('confirm:(title,message)=>askShell(title,message,undefined,{confirm:true})'));
const navigation=fs.readFileSync('system/src/features/workspace/navigation-runtime.js','utf8'),sync=navigation.split('\n').find(s=>s.startsWith('function syncWorkflowHelp('));
const help={window:{__workflow:{workspace:'inpaint'}},exportHelp:{},outputHelp:{},normalExport:'API 내보내기',normalOutput:'일반 생성의 저장 경로·이미지 크기 안내'};vm.createContext(help);vm.runInContext(sync,help);vm.runInContext('syncWorkflowHelp()',help);assert(help.exportHelp.innerHTML.includes('이미지 영역과 마스크 영역은 다른 노드로 분리되어 있어야 합니다.'));assert(help.outputHelp.innerHTML.includes('저장 경로를 지정하거나 원본 디렉토리와 동일한 경로에 저장'));help.window.__workflow.workspace='pose';vm.runInContext('syncWorkflowHelp()',help);assert.equal(help.exportHelp.innerHTML,help.normalExport);assert.equal(help.outputHelp.innerHTML,help.normalOutput);
assert(fs.readFileSync('system/src/features/workspace/workspace-support-runtime.js','utf8').includes('favoriteTab.hidden=true;favoriteTab.disabled=true;'));
console.log('PASS rollback confirmation O/X, cancel/confirm results, destructive dialog unchanged, workspace-specific help, legacy favorites tab disabled');
})().catch(e=>{console.error(e);process.exitCode=1;});
