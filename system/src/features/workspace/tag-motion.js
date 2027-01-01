/* UI transitions never delay prompt/state updates. */
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),norm=tag=>normalizeTag(window.__tagWeights?.decode?.(tag)?.tag||tag),reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const discard=document.createElement('section');discard.id='discardPanel';discard.className='auto-recommend-card';discard.innerHTML='<div class="auto-recommend-card-head"><b class="auto-recommend-title">버린 카드 목록</b><button type="button" id="discardClear" class="generation-preview-clear-btn">Clear</button></div><ol id="discardTagList" aria-label="버린 카드 목록 · 최신순"></ol>';
$('workspaceCards').querySelector('.auto-recommend-layout').append(discard);window.__autoRecommend?.renderDiscards?.();
$('discardClear').onclick=()=>{window.__autoRecommend.game.clearDiscards();window.__autoRecommend.renderDiscards();if(currentFilename)captureState(currentFilename);scheduleAutoSaveCurrent();};
let intent=null,prior=[],context='',initialized=false;const leaving=new Map(),arriving=new Map();
const contextKey=()=>String(currentFilename||'draft')+'|'+String($('comfyRunBtn').dataset.workMode||'generate');
function remember(event){const target=event.target.closest?.('.tag-game-card,.dictionary-result,.tag-search-chip,.assembly-chip,.tag-chip,.selected-tag-row,.hud-tag,.auto-tag-chip,.auto-recommend-temp-chip,#clothingAdd,#clothingColorAdd,.custom-form-add');if(target&&!target.closest('.tag-burning'))intent={rect:target.getBoundingClientRect(),time:performance.now(),context:contextKey()};}
for(const type of ['pointerdown','click','contextmenu'])document.addEventListener(type,remember,true);
const visible=r=>r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
function animate(el,frames,options){return el.animate(frames,options).finished.catch(()=>{});}
async function fly(from,to,{delay=0}={}){
 if(reduced()||!visible(from)||!visible(to))return;
 const light=document.createElement('div');light.className='tag-light';light.setAttribute('aria-hidden','true');Object.assign(light.style,{left:from.left+'px',top:from.top+'px',width:from.width+'px',height:from.height+'px'});document.body.append(light);
 if(light.showPopover){light.setAttribute('popover','manual');light.showPopover();}
 const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2;
 try{await animate(light,[{opacity:0,transform:'translate(0,0) scale(1)',filter:'brightness(1)'},{opacity:1,transform:'translate(0,0) scale(.9)',offset:.18,filter:'brightness(2.8)'},{opacity:1,transform:`translate(${dx*.48}px,${dy*.35-25}px) scale(.24,.08)`,offset:.58},{opacity:.9,transform:`translate(${dx}px,${dy}px) scale(${Math.min(1,to.width/from.width)},.06)`,offset:.9},{opacity:0,transform:`translate(${dx}px,${dy}px) scale(.05)`}],{duration:390,delay,easing:'cubic-bezier(.2,.7,.25,1)',fill:'both'});}finally{light.remove();}
}
function cancelTransitions(){for(const job of leaving.values()){clearTimeout(job.timer);job.row.remove();}leaving.clear();for(const job of arriving.values())clearTimeout(job.timer);arriving.clear();}
function beforeDeck(container,tokens){
 const key=contextKey(),next=new Set(tokens.map(norm)),rows=[...container.querySelectorAll(':scope > .selected-tag-row:not(.tag-burning)')],interactive=initialized&&key===context&&intent&&intent.context===key&&performance.now()-intent.time<1000&&!reduced();
 if(key!==context){cancelTransitions();initialized=false;}
 for(const [tag,job] of leaving)if(next.has(tag)){clearTimeout(job.timer);job.row.remove();leaving.delete(tag);}
 if(interactive){
  rows.forEach((row,index)=>{const tag=norm(row.dataset.tag);if(next.has(tag)||leaving.has(tag))return;const job={row,successors:rows.slice(index+1).map(r=>norm(r.dataset.tag)),timer:0};row.classList.add('tag-burning');row.inert=true;row.setAttribute('aria-hidden','true');leaving.set(tag,job);
   job.timer=setTimeout(()=>{const parent=job.row.parentElement,positions=new Map([...(parent?.children||[])].map(el=>[el,el.getBoundingClientRect().top]));job.row.remove();leaving.delete(tag);if(parent){for(const [el,y] of positions)if(el.isConnected&&!el.classList.contains('tag-burning')){const dy=y-el.getBoundingClientRect().top;if(dy)void animate(el,[{transform:`translateY(${dy}px)`},{transform:'translateY(0)'}],{duration:130,easing:'ease-out'});}if(!parent.children.length){const empty=document.createElement('li');empty.className='selected-deck-empty';empty.textContent='카드나 사전에서 고른 태그가 이곳에 쌓입니다.';parent.append(empty);}}},247);
  });
  const previous=new Set(prior);for(const tag of next)if(!previous.has(tag)&&!arriving.has(tag))arriving.set(tag,{source:intent.rect,started:false,timer:0});
 }
 prior=[...next];context=key;initialized=true;
}
function afterDeck(container){
 if(leaving.size)container.querySelector('.selected-deck-empty')?.remove();
 for(const job of leaving.values()){const sibling=[...container.children].find(el=>job.successors.includes(norm(el.dataset.tag||'')));container.insertBefore(job.row,sibling||null);}
 for(const [tag,job] of arriving){
  const row=[...container.children].find(el=>!el.classList.contains('tag-burning')&&norm(el.dataset.tag||'')===tag);if(!row){clearTimeout(job.timer);arriving.delete(tag);continue;}row.classList.add('tag-arriving');if(job.started)continue;job.started=true;
  const listRect=container.getBoundingClientRect(),rect=row.getBoundingClientRect();if(rect.bottom>listRect.bottom)container.scrollTop+=rect.bottom-listRect.bottom+4;else if(rect.top<listRect.top)container.scrollTop-=listRect.top-rect.top+4;
  void fly(job.source,row.getBoundingClientRect());job.timer=setTimeout(()=>{arriving.delete(tag);for(const el of container.children)if(norm(el.dataset.tag||'')===tag){el.classList.remove('tag-arriving');void animate(el,[{filter:'brightness(2.4)',opacity:.5},{filter:'brightness(1)',opacity:1}],{duration:156});}},364);
 }
}
function generation(){const section=$('generatedImageSection');if(section?.classList.contains('gallery-collapsed'))$('generationGalleryFold')?.click();}
window.__tagMotion={beforeDeck,afterDeck,generation};context=contextKey();prior=[...$('selectedDeckList').querySelectorAll('.selected-tag-row')].map(row=>norm(row.dataset.tag));initialized=true;
})();
