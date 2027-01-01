/* Fit popup chrome to the visible viewport, including rotation and the software keyboard. */
(()=>{'use strict';if(!window.__taggerCoreReady)return;
 const root=document.documentElement,originals=new Map();let frame=0,revealFocus=false;
 const properties=['position','left','right','top','bottom','margin','min-width','min-height','max-width','max-height','width','height','box-sizing','transform','overflow','z-index'];
 const large='dialog.image-viewer-dialog,dialog.libraryShell,dialog.all-favorites-dialog,dialog.wf-model-download-dialog,dialog.lib-modal,dialog.slideshowWorkHistory,dialog.wc-editor';
 const panels='#loraDrawer,#comfyQuick,#characterDictionaryViewer.open,#customTagsSidebar.open,#tagLogSidebar.open,#wildcardPanel.open';
 function set(node,key,value){if(node.style.getPropertyValue(key)!==value||node.style.getPropertyPriority(key)!=='important')node.style.setProperty(key,value,'important');}
 function remember(node){if(!originals.has(node))originals.set(node,new Map(properties.map(key=>[key,[node.style.getPropertyValue(key),node.style.getPropertyPriority(key)]])));}
 function restore(node){const saved=originals.get(node);if(!saved)return;for(const [key,[value,priority]]of saved){if(value)node.style.setProperty(key,value,priority);else node.style.removeProperty(key);}originals.delete(node);}
 function visible(node){return !node.hidden&&node.getClientRects().length>0;}
 function update(){
  frame=0;const shouldReveal=revealFocus;revealFocus=false;const view=window.visualViewport,w=view?.width||innerWidth,h=view?.height||innerHeight,x=view?.offsetLeft||0,y=view?.offsetTop||0;
  const compact=w<=1100||h<=540;root.classList.toggle('compact-popup-layout',compact);
  for(const [key,value]of Object.entries({'--popup-view-width':w+'px','--popup-view-height':h+'px','--popup-view-x':x+'px','--popup-view-y':y+'px'}))if(root.style.getPropertyValue(key)!==value)root.style.setProperty(key,value);
  if(!compact){for(const node of [...originals.keys()])restore(node);return;}
  const targets=new Set([...document.querySelectorAll('dialog[open],.settings-backdrop,'+panels)].filter(visible));
  for(const node of [...originals.keys()])if(!targets.has(node))restore(node);
  for(const node of targets){
   remember(node);const full=node.matches(large+',.settings-backdrop,'+panels);set(node,'z-index',full?'100100':'100160');
   set(node,'position','fixed');set(node,'right','auto');set(node,'bottom','auto');set(node,'margin','0');set(node,'box-sizing','border-box');set(node,'transform','none');set(node,'min-width','0');set(node,'min-height','0');
   set(node,'max-width','calc(var(--popup-view-width) - 12px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px))');set(node,'max-height','calc(var(--popup-view-height) - 12px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))');
   if(full){set(node,'width','calc(var(--popup-view-width) - 12px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px))');set(node,'height','calc(var(--popup-view-height) - 12px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))');set(node,'left','calc(var(--popup-view-x) + 6px + env(safe-area-inset-left,0px))');set(node,'top','calc(var(--popup-view-y) + 6px + env(safe-area-inset-top,0px))');}
   else{set(node,'overflow','auto');const r=node.getBoundingClientRect();set(node,'left',Math.max(x+6,x+(w-r.width)/2)+'px');set(node,'top',Math.max(y+6,y+(h-r.height)/2)+'px');}
  }
  const focused=document.activeElement;
  if(shouldReveal&&focused?.matches('input:not([type=checkbox]):not([type=range]),textarea,select')&&focused.closest('dialog[open],.settings-modal,'+panels)){
   const r=focused.getBoundingClientRect();if(r.bottom>y+h-10||r.top<y+10||r.right>x+w-10||r.left<x+10)focused.scrollIntoView({block:'nearest',inline:'nearest'});
  }
 }
 function request(event){if(event&&['focusin','resize','orientationchange'].includes(event.type))revealFocus=true;if(!frame)frame=requestAnimationFrame(update);}
 window.addEventListener('resize',request);window.addEventListener('orientationchange',request);window.visualViewport?.addEventListener('resize',request);window.visualViewport?.addEventListener('scroll',request);
 document.addEventListener('focusin',request);document.addEventListener('close',request,true);
 const windows='dialog,.settings-backdrop,#loraDrawer,#comfyQuick,#characterDictionaryViewer,#customTagsSidebar,#tagLogSidebar,#wildcardPanel';
 new MutationObserver(records=>{
  const changed=records.some(record=>{
   if(record.type==='attributes')return record.target.matches?.(windows);
   if([...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches(windows)||node.querySelector(windows))))return true;
   const dialog=record.target.closest?.('dialog[open]');return dialog&&!dialog.matches(large);
  });
  if(changed)request();
 }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','class']});
 window.__popupViewport={refresh:request};update();
})();
