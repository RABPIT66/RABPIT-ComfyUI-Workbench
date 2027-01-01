/* Dependency switches belong to their template, including generation snapshots. */
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const KEY='tagger.dependencies',norm=raw=>normalizeTag(window.__tagWeights.decode(raw).tag);let bank={};try{bank=JSON.parse(TaggerStore.getItem(KEY)||'{}');}catch{}if(!bank||Array.isArray(bank)||typeof bank!=='object')bank={};
function key(){if(window.__specialWorkflow?.editKey?.())return window.__specialWorkflow.editKey();if(window.__inpaint?.active)return 'inpaint';const f=imageFiles[currentIndex];return JSON.stringify([WorkingDirectoryPath||WorkingDirectoryName||'',f?getFileRelativePath(f):'__draft__']);}
let context=key(),disabled=new Set(Array.isArray(bank[context])?bank[context]:[]),restoring=0,timer=0,lastJSON='';
function persist(){if(restoring||tagLoadPending||context!==key())return;bank[context]=[...disabled];const data=JSON.stringify(bank);if(data!==lastJSON){lastJSON=data;TaggerStore.setItem(KEY,data);}}
const capture=captureState;captureState=function(filename){const result=capture.apply(this,arguments);if(!tagLoadPending&&stateByFilename[filename])stateByFilename[filename].disabledDependencies=[...disabled];persist();return result;};
const apply=applyState;applyState=function(state){restoring++;try{context=key();disabled=new Set(Array.isArray(state?.disabledDependencies)?state.disabledDependencies:tagLoadPending&&Array.isArray(bank[context])?bank[context]:[]);return apply.apply(this,arguments);}finally{restoring--;persist();}};
function setEnabled(tag,value){const n=norm(tag);if(!n)return;window.__tagUndoRedo?.commit();if(value)disabled.delete(n);else disabled.add(n);renderPrompt();renderRecommendationPanels();scheduleRecommendations();window.__workspaceLayout.queueDeck();if(currentFilename)captureState(currentFilename);window.__tagUndoRedo?.commit();persist();scheduleAutoSaveCurrent();document.dispatchEvent(new CustomEvent('tagger:dependencies-changed',{detail:{tag:n,enabled:!!value}}));}
window.__dependencies={enabled:tag=>!disabled.has(norm(tag)),setEnabled,snapshot:()=>[...disabled]};
window.addEventListener('pagehide',persist);const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);clearTimeout(timer);timer=setTimeout(persist,100);return result;};renderPrompt();
})();
