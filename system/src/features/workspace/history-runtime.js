(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id),norm=raw=>normalizeTag(window.__tagWeights.decode(raw).tag);
 let catalogSource=null,catalog=new Map();
 function describe(raw){const tag=window.__tagWeights.decode(raw).tag,key=norm(tag),entry=window.__dictionary?.meta(tag);const characterFields=parseTagText(userSettings.customPromptCharacter||'').some(value=>norm(value)===key);
  if(entry?.dictionaryKind==='characters'||characterFields||(userSettings.characterFavorites||[]).includes(key))return {key:'named-character',label:'캐릭터',accent:'201,163,255',character:true};
  const source=window.__autoRecommend?.getAllCards?.()||[];if(source!==catalogSource){catalogSource=source;catalog=new Map(source.map(card=>[normalizeTag(card.tag),card]));}
  let block=catalog.get(key)?.blockKey||getBlockKeyForCategoryTarget({groupId:getGroupIdForTag(tag)});
  if(!block||!TAG_DICTIONARY.assembly?.blocks?.[block]){for(const candidate of Object.keys(TAG_DICTIONARY.assembly?.blocks||{})){const config=getRecommendationBlockConfig(candidate);if(config?.groups.some(group=>tagMatchesAnyBlockMatcher(tag,group.matchers||[]))){block=candidate;break;}}}
  const cfg=getRecommendationBlockConfig(block),schema=TAG_DICTIONARY.assembly?.blocks?.[block];return {key:block||'misc',label:cfg?.label||schema?.label||'직접 입력',accent:cfg?.accent||schema?.accent||'150,170,190',character:false};
 }
 function refresh(){for(const row of $('selectedDeckList').querySelectorAll('.selected-tag-row')){const value=describe(row.dataset.tag);row.style.setProperty('--deck-color',row.classList.contains('auto-expr-tag-row')?'56,212,166':value.accent);row.dataset.tagKind=value.key;row.classList.toggle('named-character-tag',value.character);let badge=row.querySelector('.selected-character-badge');if(value.character){if(!badge){badge=document.createElement('span');badge.className='selected-character-badge';badge.textContent='캐릭터';badge.setAttribute('aria-label','캐릭터 태그');row.querySelector('.selected-tag-main').before(badge);}}else badge?.remove();}}
 window.__tagVisuals={describe,refresh};let queued=false;function queue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;refresh();});}
 new MutationObserver(queue).observe($('selectedDeckList'),{childList:true});const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);queue();return result;};queue();
})();
