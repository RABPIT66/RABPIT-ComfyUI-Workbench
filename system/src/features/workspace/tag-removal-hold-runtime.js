
(()=>{
if(!window.__taggerCoreReady)return;
const HOLD_MS=600,selector='.hud-tag,#recognizedPromptPreview .assembly-chip,#promptPreview .auto-tag-chip,#autoRecommendTagList .auto-recommend-temp-chip,.browser-card,#autoRecommendHand .tag-game-card,.tag-card-hover-preview,.dictionary-result,.selected-tag-row,#tagCardDetailDialog .tag-game-card';
const excluded='.discard-tag,.tag-burning,.custom-tag-edit,.assembly-remove,.x,.auto-recommend-temp-remove,.tag-weight-badge,.arm-chip-variant-toggle,.browser-card-detail-button,.tag-card-hover-detail-button,input,textarea,a,button.tag-card-detail-open,.wc-count-button,.wc-mode';
let pending=null,suppressClick=false,dispatchingRemoval=false;
const mode=target=>{const value=target.matches('.wc-assembly-block')?userSettings.wildcardDeleteMode:userSettings.tagDeleteMode;return ['right-hold','left-hold','right-click'].includes(value)?value:'right-hold';};
function targetFor(event){return event.target.closest?.(excluded)?null:event.target.closest?.(selector);}
function cancel(){if(!pending)return;clearTimeout(pending.timer);pending.progress.remove();pending.target.classList.remove('tag-removal-holding');pending=null;}
function selected(target){const raw=target.dataset.tag||target.dataset.dictionaryTag||target._tagCardMeta?.tag;return target.matches('.selected-tag-row,.hud-tag')||!!raw&&getSelectedAssemblyItems().some(item=>normalizeTag(window.__tagWeights?.decode(item.raw).tag||item.raw)===normalizeTag(raw));}
function execute(target,event,action='remove'){
 if(target.closest('#tagCardDetailDialog')){const api=window.__autoRecommend,card=target._tagCardMeta||{tag:target.dataset.tag,norm:normalizeTag(target.dataset.tag||'')};if(!card.tag)return;if(action==='add')api?.selectCard?.(card,target);else api?.deselectCard?.(card,target);document.querySelectorAll('#tagCardDetailDialog .tag-game-card').forEach(el=>api?.syncCardState?.(el,el.dataset.tag));return;}
 if(target.matches('.dictionary-result')){window.__tagUndoRedo?.commit();const tag=target.dataset.dictionaryTag,item=findAutoPromptItemByTag(tag);if(item)removeAutoPromptItem(item);else deactivateTagEverywhere(tag);renderPrompt();window.__searchDictionaries?.refresh?.();renderRecommendationPanels();window.__tagUndoRedo?.commit();return;}
 const removal=new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,buttons:2,clientX:event.clientX,clientY:event.clientY});Object.defineProperty(removal,'__tagRemovalHoldApproved',{value:true});dispatchingRemoval=true;try{target.dispatchEvent(removal);}finally{dispatchingRemoval=false;}
}
document.addEventListener('pointerdown',event=>{
 if(event.button!==0&&event.button!==2)return;suppressClick=false;cancel();const target=targetFor(event);if(!target)return;
 const detail=!!target.closest('#tagCardDetailDialog'),setting=mode(target);let action;
 if(event.button===2){if(setting!=='right-hold')return;action='remove';}
 else if(setting==='left-hold'&&selected(target))action='remove';
 else if(detail)action='add';else return;
 const progress=document.createElement('span');progress.className='tag-removal-hold-progress';progress.dataset.action=action;progress.setAttribute('aria-hidden','true');target.classList.add('tag-removal-holding');target.append(progress);
 const hold={target,progress,button:event.button,pointerId:event.pointerId,x:event.clientX,y:event.clientY,timer:0};pending=hold;hold.timer=setTimeout(()=>{if(pending!==hold||!target.isConnected){cancel();return;}suppressClick=true;cancel();execute(target,{clientX:hold.x,clientY:hold.y},action);},HOLD_MS);
},true);
document.addEventListener('click',event=>{if(suppressClick&&!dispatchingRemoval){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
document.addEventListener('contextmenu',event=>{if(event.__tagRemovalHoldApproved===true)return;const target=targetFor(event);if(!target)return;event.preventDefault();event.stopImmediatePropagation();if(mode(target)==='right-click'){cancel();execute(target,event);}},true);
document.addEventListener('pointerup',event=>{if(pending&&event.button===pending.button)cancel();},true);
document.addEventListener('pointercancel',cancel,true);
document.addEventListener('pointermove',event=>{if(!pending||event.pointerId!==pending.pointerId)return;const mask=pending.button===2?2:1;if(!(event.buttons&mask)||Math.hypot(event.clientX-pending.x,event.clientY-pending.y)>14)cancel();},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape')cancel();},true);window.addEventListener('blur',()=>{cancel();suppressClick=false;});document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();suppressClick=false;}});window.__tagGestures={cancel};
})();

