/* Selection guidance uses saved pose annotations, never HUD visibility or generated pixels. */
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;
 const list=document.getElementById('selectedDeckList');
 const tooltip=document.createElement('div');tooltip.id='tagGuidanceTip';tooltip.className='tag-guidance-tip';tooltip.setAttribute('role','tooltip');tooltip.hidden=true;document.body.append(tooltip);let tipAnchor=null;
 function hideTip(){tooltip.hidden=true;tipAnchor?.removeAttribute('aria-describedby');tipAnchor=null;}
 function showTip(button){window.__deck?.hideHover();tipAnchor=button;tooltip.textContent=button.dataset.guidanceGuidance||'';tooltip.hidden=false;button.setAttribute('aria-describedby',tooltip.id);const r=button.getBoundingClientRect();tooltip.style.left=Math.max(8,Math.min(innerWidth-tooltip.offsetWidth-8,r.right-tooltip.offsetWidth))+'px';tooltip.style.top=Math.max(8,Math.min(innerHeight-tooltip.offsetHeight-8,r.bottom+6))+'px';}
 document.addEventListener('scroll',hideTip,true);window.addEventListener('resize',hideTip);document.addEventListener('keydown',event=>{if(event.key==='Escape')hideTip();});

 const bands={people:'people-character',basic:'pose-limbs',limbs:'pose-limbs',expression_view:'face',interaction:'interaction-genitals',genitals:'interaction-genitals',torso:'torso',clothing:'appearance',animal:'appearance',bondage:'bondage',tentacles:'tentacles',special:'framing'};
 const labels={chest:'가슴',navel:'복부',perineum:'회음부',buttock_center:'애널'};
 const matcherCache=new Map(),regionCache=new Map();
 function matches(tag,matcher){const key=normalizeTag(tag)+'|'+JSON.stringify(matcher);if(!matcherCache.has(key))matcherCache.set(key,tagMatchesAnyBlockMatcher(tag,[matcher]));return matcherCache.get(key);}
 function rowMatches(tag,block,key){const matcher=getAssemblySchemaRow(block,key)?.matcher;return matcher?matches(tag,matcher):false;}
 function category(tag){
   const rank=getAutoPromptSortRank({raw:tag}),blocks=Object.keys(TAG_DICTIONARY.assembly.blocks);
   const key=rank<0?'lora':rank<100?'people':rank<200?'character':blocks[Math.floor(rank/100)-1]||'custom';
   return {key,band:key==='character'?'people-character':bands[key]||key};
 }

 // Each entry is one requirement. Alternatives (e.g. gaping) pass if either applicable anchor exists.
 function requirements(tag){
   const norm=normalizeTag(tag);if(regionCache.has(norm))return regionCache.get(norm);
   const requirements=[];const add=keys=>{if(!requirements.some(row=>row.join('|')===keys.join('|')))requirements.push(keys);};
   if(rowMatches(tag,'torso','chest'))add(['chest']);
   if(rowMatches(tag,'torso','abdomen'))add(['navel']);
   const anal=rowMatches(tag,'genitals','anal');
   const perineum=['female','male','clitoris_urethra'].some(key=>rowMatches(tag,'genitals',key));
   if(anal&&perineum)add(['perineum','buttock_center']);else if(anal)add(['buttock_center']);else if(perineum)add(['perineum']);
   regionCache.set(norm,requirements);return requirements;
 }
 function status(tag,info,annotation){
   const value=info?.combinedLift,valid=!!info&&!info.zeroFallback&&value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
   const lowScore=valid&&Number(value)<.75;
   const missing=annotation?.ready?requirements(tag).filter(keys=>!keys.some(key=>exampleValid(annotation.points?.[key]))):[];
   return {lowScore,score:valid?Number(value):null,missing,missingLabels:missing.map(keys=>keys.map(key=>labels[key]).join(' 또는 '))};
 }
 function annotation(){const data=window.__keypointData;return {ready:data?.status==='ready'&&data.base===currentExampleBase,points:currentExamplePoints};}
 function update(){
   if(tipAnchor&&!tipAnchor.isConnected)hideTip();let previous=null;const state=annotation();
   for(const row of list.querySelectorAll('.selected-tag-row')){
     const tag=row.dataset.tag,group=category(tag),s=status(tag,getTagEstimateForDisplay(tag),state);
     row.dataset.tagGroup=group.key;row.dataset.tagBand=group.band;
     row.classList.toggle('tag-group-start',window.__deck?.mode!=='recent'&&previous!==null&&previous!==group.band);previous=group.band;
     row.classList.toggle('tag-low-score',s.lowScore);row.classList.toggle('tag-missing-point',!!s.missing.length);
     let warning=row.querySelector('.selected-tag-warning');
     if(!s.lowScore&&!s.missing.length){if(tipAnchor===warning)hideTip();warning?.remove();continue;}
     if(!warning){warning=document.createElement('button');warning.type='button';warning.className='selected-tag-warning';warning.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 19 18H1Z"/><path d="M10 7v5m0 2v1"/></svg>';warning.addEventListener('pointerdown',event=>event.stopPropagation());warning.addEventListener('pointerenter',()=>showTip(warning));warning.addEventListener('pointerleave',hideTip);warning.addEventListener('focus',()=>showTip(warning));warning.addEventListener('blur',hideTip);warning.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();showTip(warning);});row.querySelector('.selected-tag-weight')?.before(warning);if(!warning.isConnected)row.append(warning);}
     const reasons=[];if(s.missing.length)reasons.push('구도 유지 권장: 현재 자세 예시에 '+s.missingLabels.join(', ')+' 키포인트가 없습니다. 이 태그를 표현하면 구도가 달라질 수 있습니다.');if(s.lowScore)reasons.push('현재 조합의 공분산 점수 '+s.score.toFixed(2)+' · 기준 0.75 미만');
     const text=reasons.join('\n');warning.setAttribute('aria-label',tag+' · '+text);warning.dataset.guidanceGuidance=text;if(tipAnchor===warning)tooltip.textContent=text;
   }
 }
 let queued=false;function queue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;update();});}
 // Observe row replacement, not our own badges/classes; coalesce repeated renders to one frame.
 new MutationObserver(queue).observe(list,{childList:true});
 const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);queue();return result;};
 const panels=renderRecommendationPanels;renderRecommendationPanels=function(){const result=panels.apply(this,arguments);queue();return result;};
 for(const event of ['tagger:keypoints-updated','tagger:recommendation-data-loaded'])document.addEventListener(event,queue);
 const draw=drawExampleAnchors;drawExampleAnchors=function(){const result=draw.apply(this,arguments);queue();return result;};
 const head=document.querySelector('.selected-deck-head');if(head)head.title='빨간 테두리: 공분산 점수 0.75 미만 · 노란 테두리/아이콘: 해당 부위 키포인트 없음';
 window.__selectionGuidance={update,queue,status,requirements,category,annotation};queue();
})();
