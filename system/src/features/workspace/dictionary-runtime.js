
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id),deck=$('selectedTagDeck');
 // One shared search query; the deck entry keeps focus while the dictionary displays results.
 const search=document.createElement('label');search.className='recommend-search-box selected-deck-search';search.setAttribute('aria-label','태그 검색');search.innerHTML='<span class="recommend-search-icon" aria-hidden="true">⌕</span><input id="selectedTagSearch" class="recommend-search-input" type="text" placeholder="태그 검색" autocomplete="off" aria-label="선택 태그 위 검색">';deck.prepend(search);
 const input=$('selectedTagSearch'),dictionaryInput=$('categoryRecommendSearchInput');
 function syncQueryToDictionary(){window.__unifiedWorkspace.showTask('dictionary');dictionaryInput.value=input.value;dictionaryInput.dispatchEvent(new Event('input',{bubbles:true}));}
 input.addEventListener('input',syncQueryToDictionary);dictionaryInput.addEventListener('input',()=>{input.value=dictionaryInput.value;});
 document.addEventListener('keydown',event=>{if(event.target!==input||event.key!=='Enter'||event.isComposing)return;event.preventDefault();event.stopImmediatePropagation();syncQueryToDictionary();void handleRecommendSearchSubmit(dictionaryInput);},true);
 function routeSearchSelection(tag,query){requestAnimationFrame(()=>{
   if(input.value.trim()&&input.value.trim()!==query&&dictionaryInput.value.trim()!==query)return;
   const key=normalizeTag(tag),meta=(window.__autoRecommend?.getAllCards?.()||[]).find(item=>normalizeTag(item.tag)===key),item=getAllSearchableTags().find(item=>normalizeTag(item.tag)===key);
   const blockKey=meta?.blockKey||getBlockKeyForCategoryTarget({groupId:item?.groupId}),config=getRecommendationBlockConfig(blockKey);
   if(!config)return;
   const group=config.groups.find(group=>tagMatchesAnyBlockMatcher(tag,group.matchers||[]));
   input.value='';dictionaryInput.value='';
   setCategoryRecommendationTarget({blockKey,groupKey:group?.key||'',...(group?{matchers:group.matchers}:{})},group?.label||config.label);
 });}
 const activate=activateTagEverywhere;activateTagEverywhere=function(tag){const query=String(input.value||dictionaryInput.value||'').trim(),wasSelected=!!findAutoPromptItemByTag(tag),result=activate.apply(this,arguments);if(query&&!wasSelected&&result&&window.__unifiedWorkspace.taskView==='dictionary')routeSearchSelection(tag,query);return result;};
 const target=setCategoryRecommendationTarget;setCategoryRecommendationTarget=function(){const result=target.apply(this,arguments);input.value=dictionaryInput.value;return result;};
 document.addEventListener('click',event=>{if(event.target.closest?.('.recommend-tab,.assembly-category-rail-btn'))queueMicrotask(()=>{input.value=dictionaryInput.value;});});
 // Fold the original at its own header; only the unfold control remains when collapsed.
 const source=$('sourceViewer'),toggle=$('sourcePopupToggle'),foldAnchor=document.createElement('div');foldAnchor.id='sourceFoldAnchor';exampleStage.append(foldAnchor);toggle.classList.add('source-fold-toggle');
 function syncFold(){const available=!!previewImg.getAttribute('src')&&previewImg.style.display!=='none';toggle.disabled=!available;const folded=source.hidden;toggle.textContent=folded?'원본 펼치기':'원본 접기';toggle.setAttribute('aria-label',toggle.textContent);toggle.setAttribute('aria-expanded',String(!folded));toggle.title=available?toggle.textContent:'원본 이미지 폴더를 먼저 열어주세요.';(folded?foldAnchor:source.querySelector('.source-image-head')).append(toggle);foldAnchor.hidden=!folded;}
 new MutationObserver(syncFold).observe(source,{attributes:true,attributeFilter:['hidden']});previewImg.addEventListener('load',syncFold);syncFold();
 // A small navigator lives in the reserved right-hand gutter, not underneath the image.
 exampleStage.append($('referenceNavigation'));
 // Scores and weights update in place so an open weight editor does not lose its anchor.
 function decorateDeckRow(row){
   if(row.dataset.wildcardFolder||row.classList.contains('moss-inline-text'))return;
   const tag=row.dataset.tag;row.querySelector('.selected-tag-remove')?.remove();
   let score=row.querySelector('.selected-tag-covariance');if(!score){score=document.createElement('span');score.className='selected-tag-covariance';row.append(score);}
   const info=getTagEstimateForDisplay(tag),value=info?.combinedLift,valid=info&&!info.zeroFallback&&value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value));
   const managedCustom=window.__cardManager?.isCustom(tag);
   const custom=!managedCustom&&(window.__customForms?.isUnknown(tag)||false);
   if(custom){
     if(score.tagName!=='BUTTON'){const button=document.createElement('button');button.type='button';score.replaceWith(button);score=button;}
     score.className='selected-tag-covariance custom-tag-edit';score.innerHTML=window.__customForms.pencil;score.title='직접 입력 태그 수정';score.setAttribute('aria-label',tag+' 태그 수정');score.onpointerdown=event=>event.stopPropagation();score.onclick=event=>{event.preventDefault();event.stopPropagation();window.__deck.hideHover();window.__customForms.openEdit(tag);};
   }else{
     if(score.tagName==='BUTTON'){const text=document.createElement('span');score.replaceWith(text);score=text;}
     score.className='selected-tag-covariance';score.textContent=managedCustom?'-':valid?'×'+Number(value).toFixed(2):'—';score.title=valid?'현재 조합 기준 추천 배율':'추천 점수 데이터 없음';score.classList.toggle('score-high',valid&&Number(value)>=10);score.classList.toggle('score-low',valid&&Number(value)<.75);
   }
   row.classList.toggle('custom-unknown',custom);
   let weight=row.querySelector('.selected-tag-weight');if(!weight){weight=document.createElement('span');weight.setAttribute('role','button');weight.tabIndex=0;weight.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();weight.click();}});weight.className='selected-tag-weight tag-weight-badge';weight.textContent='w';weight.addEventListener('pointerdown',event=>event.stopPropagation());weight.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();window.__deck.hideHover();window.__tagWeights.open(tag,weight);});row.append(weight);}
   const current=window.__tagWeights.get(tag);weight.title=`가중치 ${current} · 클릭하여 수정`;weight.setAttribute('aria-label',`${tag} 가중치 수정`);weight.classList.toggle('weight-adjusted',Math.abs(current-1)>.001);weight.classList.toggle('weight-negative',current<0);weight.textContent=Math.abs(current-1)>.001?'w'+Number(current.toFixed(2)):'w';row.dataset.weight=String(current);row.classList.remove('negative-tag');window.__advanced?.decorateDependencies(row,tag);
 }
 function updateDeck(){document.querySelectorAll('#selectedDeckList .selected-tag-row').forEach(decorateDeckRow);}
 let deckQueued=false;function queueDecorate(){if(deckQueued)return;deckQueued=true;requestAnimationFrame(()=>{deckQueued=false;updateDeck();});}
 new MutationObserver(queueDecorate).observe($('selectedDeckList'),{childList:true});new MutationObserver(queueDecorate).observe($('promptOutputText'),{childList:true,characterData:true,subtree:true});const panels=renderRecommendationPanels;renderRecommendationPanels=function(){const result=panels.apply(this,arguments);queueDecorate();return result;};const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);queueDecorate();return result;};queueDecorate();
 // Keep each card at its original proportions; small cells scale the entire card uniformly.
 let fitQueued=false;function fitCards(){fitQueued=false;document.querySelectorAll('#autoRecommendHand>.tag-game-card,#categoryRecommendTags .browser-card').forEach(card=>{const grid=card.parentElement;if(!grid)return;const width=grid.getBoundingClientRect().width,gap=parseFloat(getComputedStyle(grid).columnGap)||8;if(grid.id==='autoRecommendHand'){const columns=4;grid.style.setProperty('--hand-columns',String(columns));const cell=(width-gap*(columns-1))/columns;card.style.setProperty('--card-ui-scale',String(Math.max(.05,Math.min(1.12,cell/123))));}else{const cell=(width-gap*3)/4;card.style.setProperty('--card-ui-scale',String(Math.min(1,Math.max(.45,cell/123))));}});}
 function queueFit(){if(fitQueued)return;fitQueued=true;requestAnimationFrame(fitCards);}
 const resize=new ResizeObserver(queueFit);resize.observe($('categoryRecommendTags'));resize.observe($('autoRecommendHand'));new MutationObserver(queueFit).observe($('categoryRecommendTags'),{childList:true,subtree:false});new MutationObserver(queueFit).observe($('autoRecommendHand'),{childList:true});window.addEventListener('resize',queueFit);queueFit();
 window.__workspaceDictionary={decorateDeckRow,updateDeck,fitCards,syncFold,routeSearchSelection};
})();

