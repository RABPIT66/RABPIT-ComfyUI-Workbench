
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id),deck=$('selectedTagDeck');
 // The reference navigator is part of the workspace chrome, never the floating image.
 const navigation=document.createElement('div');navigation.id='referenceNavigation';navigation.className='reference-navigation';navigation.innerHTML='<span class="reference-navigation-label">원본 이미지 이동</span>';
 const dock=document.querySelector('.source-nav-dock');navigation.append(dock);exampleStage.after(navigation);dock.hidden=false;
 $('prevBtn').title='이전 원본 이미지';$('nextBtn').title='다음 원본 이미지';$('imageSeek').setAttribute('aria-label','원본 이미지 위치 이동');
 // Selection chronology is independent of the output representation and output order.
 let mode='prompt',clock=0;const historyByImage=new Map();
 function currentHistory(){const key=window.__specialWorkflow?.editKey?.()||String(currentFilename||'__draft__');if(!historyByImage.has(key))historyByImage.set(key,new Map());return historyByImage.get(key);}
 const norm=tag=>normalizeTag((window.__tagWeights?.decode?.(tag)||{tag}).tag);
 function syncHistory(){const history=currentHistory(),tokens=window.__workspaceLayout.outputTokens(),active=new Set(tokens.map(norm));tokens.forEach(tag=>{const key=norm(tag);if(!history.has(key))history.set(key,++clock);});[...history.keys()].forEach(key=>{if(!active.has(key))history.delete(key);});}
 function ordered(tokens){syncHistory();return mode==='recent'?[...tokens].sort((a,b)=>(currentHistory().get(norm(b))||0)-(currentHistory().get(norm(a))||0)):tokens;}
 const controls=document.createElement('div');controls.className='selected-deck-sort';controls.setAttribute('role','group');controls.setAttribute('aria-label','선택 태그 정렬');controls.innerHTML='<button type="button" data-deck-order="prompt" aria-pressed="true">프롬프트 순</button><button type="button" data-deck-order="recent" aria-pressed="false">최근 선택 순</button>';
 deck.querySelector('.selected-deck-note').replaceWith(controls);
 function setOrder(value){if(!['prompt','recent'].includes(value))return;mode=value;controls.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.deckOrder===mode)));window.__workspaceLayout.queueDeck();}
 controls.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>setOrder(button.dataset.deckOrder)));
 // A visual preview uses the same art and labels as the card grid.
 const hover=document.createElement('div');hover.id='selectedTagHoverCard';hover.className='selected-tag-hover-card';hover.setAttribute('role','tooltip');hover.hidden=true;document.body.append(hover);
 let hoverSource=null;
 function hideHover(){hover.hidden=true;hover.replaceChildren();hoverSource?.removeAttribute('aria-describedby');hoverSource=null;}
 function showHover(row,meta){
   if(!row.isConnected)return;hideHover();hoverSource=row;row.setAttribute('aria-describedby',hover.id);
   const card=window.__autoRecommend?.buildCard?.(meta);if(!card)return;
   card.removeAttribute('disabled');card.tabIndex=-1;card.setAttribute('aria-hidden','true');hover.append(card);hover.hidden=false;
   const r=row.getBoundingClientRect(),width=158,height=238;let left=r.left-width-12;
   if(left<8)left=Math.min(innerWidth-width-8,r.right+12);
   hover.style.left=Math.max(8,left)+'px';hover.style.top=Math.max(8,Math.min(innerHeight-height-8,r.top+(r.height-height)/2))+'px';
 }
 function showHoverForTag(anchor,tag){
   const normTagStr=norm(tag);if(!normTagStr)return;
   const all=window.__autoRecommend?.getAllCards?.()||[];
   const meta=all.find(item=>normalizeTag(item.tag)===normTagStr)||{tag:String(tag||'').trim(),norm:normTagStr};
   showHover(anchor,meta);
 }
 function wireRow(row,meta){row.addEventListener('pointerenter',()=>showHover(row,meta));row.addEventListener('pointerleave',hideHover);const button=row.querySelector('.selected-tag-main');button?.addEventListener('focus',()=>showHover(row,meta));button?.addEventListener('blur',hideHover);row.addEventListener('click',hideHover);}
 document.addEventListener('scroll',hideHover,true);window.addEventListener('resize',hideHover);document.addEventListener('keydown',event=>{if(event.key==='Escape')hideHover();});
 window.__deck={ordered,wireRow,showHover,showHoverForTag,hideHover,latest(){syncHistory();const automatic=new Set(automaticPromptTags().map(norm));return [...currentHistory()].filter(([tag])=>!automatic.has(tag)).sort((a,b)=>(tagSelectionOrder.get(b[0])||b[1])-(tagSelectionOrder.get(a[0])||a[1]))[0]?.[0]||'';},get mode(){return mode},setOrder,syncHistory};
 const previousRender=renderPrompt;renderPrompt=function(){const result=previousRender.apply(this,arguments);syncHistory();return result;};
 syncHistory();window.__workspaceLayout.queueDeck();
 // No informational duplication beneath the recommendation hand.
 document.querySelector('.auto-recommend-note')?.setAttribute('aria-hidden','true');document.querySelector('.auto-recommend-selected-panel')?.setAttribute('aria-hidden','true');
 window.__workspaceDeck={navigation,hover,setOrder};
})();

