/* One explicit order for tag boxes, prompt text, undo and saved templates. */
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),list=$('selectedDeckList'),deck=$('selectedTagDeck'),KEY='tagger.tag-order';
const keyOf=raw=>promptOrderKey(window.__taggerBundle?.members?.(raw)?.[0]||raw);
const unique=values=>[...new Set((values||[]).map(keyOf).filter(Boolean))];
const rank=raw=>getAutoPromptSortRank({raw:window.__taggerBundle?.members?.(raw)?.[0]||raw});
let bank={};try{bank=JSON.parse(TaggerStore.getItem(KEY)||'{}');}catch{}if(!bank||Array.isArray(bank)||typeof bank!=='object')bank={};
function contextKey(){if(window.__specialWorkflow?.editKey?.())return window.__specialWorkflow.editKey();if(window.__inpaint?.active)return 'inpaint';const file=imageFiles[currentIndex];return JSON.stringify([WorkingDirectoryPath||WorkingDirectoryName||'',file?getFileRelativePath(file):'__draft__']);}
function stamp(){const file=imageFiles[currentIndex];if(!file)return '';const source=/\.prompt\.txt$/i.test(file.name)?file:siblingTxtKeys(file).map(k=>textFilesByPath[k]).find(Boolean);return source?source.size+':'+source.lastModified:'';}
let context=contextKey(),order=[],positions=new Map(),restoring=0,persistTimer=0,lastJSON='';
function setOrder(values){order=unique(values);positions=new Map(order.map((key,i)=>[key,i]));}
function compare(a,b){const ka=keyOf(a.raw||''),kb=keyOf(b.raw||''),ia=positions.get(ka),ib=positions.get(kb);if(ia!==undefined||ib!==undefined)return (ia??Infinity)-(ib??Infinity)||0;return getAutoPromptSortRank(a)-getAutoPromptSortRank(b);}
comparePromptItems=compare;
function sync(){if(restoring||context!==contextKey())return;const tokens=window.__workspaceLayout.outputTokens(),keys=unique(tokens),active=new Set(keys),byKey=new Map(tokens.map(raw=>[keyOf(raw),raw])),next=order.filter(k=>active.has(k));const added=keys.filter(k=>!positions.has(k)).sort((a,b)=>rank(byKey.get(a)||a)-rank(byKey.get(b)||b));for(const key of added){const at=next.findIndex(existing=>rank(byKey.get(existing)||existing)>rank(byKey.get(key)||key));next.splice(at<0?next.length:at,0,key);}setOrder(next);}

function persist(){if(restoring||tagLoadPending||context!==contextKey())return;sync();bank[context]={stamp:stamp(),order:[...order]};const data=JSON.stringify(bank);if(data!==lastJSON){lastJSON=data;TaggerStore.setItem(KEY,data);}}
function schedulePersist(){clearTimeout(persistTimer);persistTimer=setTimeout(persist,120);}
const stored=bank[context];setOrder(stored?.stamp===stamp()?stored.order:(window.__taggerBundle?.logicalTags?.(currentRecognizedTags||[])||currentRecognizedTags||[]));
const compose=composePromptWithCustomBoxes;composePromptWithCustomBoxes=function(){sync();return compose.apply(this,arguments);};
const capture=captureState;captureState=function(filename){sync();const result=capture.apply(this,arguments);if(!tagLoadPending&&stateByFilename[filename])stateByFilename[filename].tagBoxOrder=[...order];schedulePersist();return result;};
const apply=applyState;applyState=function(state){restoring++;try{context=contextKey();const disk=tagLoadPending&&bank[context]?.stamp===stamp()?bank[context].order:null;setOrder(state?.tagBoxOrder&&!state.tagBoxOrderFromText?state.tagBoxOrder:disk||state?.tagBoxOrder||[]);return apply.apply(this,arguments);}finally{restoring--;sync();window.__workspaceLayout.queueDeck();schedulePersist();}};
const from=stateFromTags;stateFromTags=function(tags){const result=from.apply(this,arguments);result.tagBoxOrder=unique(window.__taggerBundle?.logicalTags?.(tags)||tags);result.tagBoxOrderFromText=true;return result;};
const save=saveCurrentTags;saveCurrentTags=async function(){const result=await save.apply(this,arguments);if(result){try{persist();await TaggerStore.flush();}catch(error){window.__topNotice?.warn('태그 편집 상태 저장 실패: '+error.message);return false;}}return result;};
const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);if(!restoring){sync();schedulePersist();}return result;};
function commit(next){sync();if(JSON.stringify(next)===JSON.stringify(order))return false;window.__tagUndoRedo?.commit();setOrder(next);window.__deck.setOrder('prompt');renderPrompt();if(currentFilename)captureState(currentFilename);window.__tagUndoRedo?.commit();persist();scheduleAutoSaveCurrent();return true;}
function sort(){sync();const tokens=window.__workspaceLayout.outputTokens(),byKey=new Map(tokens.map(raw=>[keyOf(raw),raw]));const next=[...order].sort((a,b)=>rank(byKey.get(a)||a)-rank(byKey.get(b)||b));const changed=commit(next);if(!changed)window.__deck.setOrder('prompt');return changed;}
function move(key,target,after=false,visibleOrder=null){sync();key=keyOf(key);target=target?keyOf(target):null;if(!positions.has(key)||key===target)return false;const next=visibleOrder?unique([...visibleOrder,...order]):[...order];const at=next.indexOf(key);if(at<0)return false;next.splice(at,1);let to=target?next.indexOf(target):next.length;if(to<0)return false;if(after&&target)to++;next.splice(to,0,key);return commit(next);}
const footer=document.createElement('div');footer.className='selected-deck-footer';const button=document.createElement('button');button.type='button';button.id='selectedTagSort';button.className='generation-preview-clear-btn';button.textContent='정렬';button.title='기존 태그 분류 순서로 정렬';button.onclick=sort;footer.append(button);deck.append(footer);
let dragging=null,marker=null,after=false,suppressClickUntil=0,scrollSpeed=0,scrollFrame=0;
const rows=()=>[...list.querySelectorAll(':scope > .selected-tag-row[data-tag]:not(.wc-assembly-block):not(.tag-burning)')];
function clearMarker(){marker?.classList.remove('tag-drop-before','tag-drop-after');marker=null;}
function autoScroll(){if(!dragging||!scrollSpeed){scrollFrame=0;return;}list.scrollTop+=scrollSpeed;scrollFrame=requestAnimationFrame(autoScroll);}
function finish(){clearMarker();dragging?.row.classList.remove('tag-dragging');dragging=null;scrollSpeed=0;cancelAnimationFrame(scrollFrame);scrollFrame=0;deck.classList.remove('tag-reordering');}
function wire(){for(const row of rows()){row.draggable=true;row.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');}}
new MutationObserver(wire).observe(list,{childList:true});wire();
list.addEventListener('dragstart',event=>{const row=event.target.closest('.selected-tag-row');if(!row?.draggable||!row.dataset.tag||row.classList.contains('tag-burning')){event.preventDefault();return;}sync();dragging={row,key:keyOf(row.dataset.tag),context:contextKey()};window.__deck.hideHover();row.classList.add('tag-dragging');deck.classList.add('tag-reordering');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',row.dataset.tag);event.dataTransfer.setDragImage(row,Math.min(40,row.offsetWidth/2),row.offsetHeight/2);});
list.addEventListener('dragover',event=>{if(!dragging||dragging.context!==contextKey())return;event.preventDefault();event.dataTransfer.dropEffect='move';clearMarker();const target=event.target.closest('.selected-tag-row');if(target&&target!==dragging.row&&target.dataset.tag&&!target.classList.contains('tag-burning')){marker=target;after=event.clientY>target.getBoundingClientRect().top+target.offsetHeight/2;marker.classList.add(after?'tag-drop-after':'tag-drop-before');}else if(!target){marker=rows().filter(r=>r!==dragging.row).at(-1)||null;after=true;marker?.classList.add('tag-drop-after');}const r=list.getBoundingClientRect();scrollSpeed=event.clientY<r.top+28?-7:event.clientY>r.bottom-28?7:0;if(scrollSpeed&&!scrollFrame)scrollFrame=requestAnimationFrame(autoScroll);});
list.addEventListener('drop',event=>{if(!dragging)return;event.preventDefault();const source=dragging,target=marker?.dataset.tag,insertAfter=after,visible=window.__deck.mode==='recent'?rows().map(r=>r.dataset.tag):null;const valid=source.context===contextKey();finish();suppressClickUntil=performance.now()+250;if(valid&&target)move(source.key,target,insertAfter,visible);});
list.addEventListener('dragend',()=>{suppressClickUntil=performance.now()+250;finish();});
list.addEventListener('dragleave',event=>{if(!list.contains(event.relatedTarget)){clearMarker();scrollSpeed=0;}});
list.addEventListener('click',event=>{if(performance.now()<suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
list.addEventListener('keydown',event=>{if(!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;const row=event.target.closest('.selected-tag-row[data-tag]');if(!row||row.classList.contains('wc-assembly-block'))return;const visible=rows(),i=visible.indexOf(row),target=visible[i+(event.key==='ArrowDown'?1:-1)];if(!target)return;event.preventDefault();event.stopPropagation();move(row.dataset.tag,target.dataset.tag,event.key==='ArrowDown',window.__deck.mode==='recent'?visible.map(r=>r.dataset.tag):null);requestAnimationFrame(()=>rows().find(r=>keyOf(r.dataset.tag)===keyOf(row.dataset.tag))?.querySelector('button')?.focus());});
for(const type of ['input','change'])document.addEventListener(type,schedulePersist);
window.addEventListener('pagehide',persist);
window.__manualTagOrder={sort,move,snapshot:()=>{sync();return [...order];}};
sync();renderPrompt();
})();
