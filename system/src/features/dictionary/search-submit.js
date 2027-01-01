
(()=>{
  if(!window.__taggerCoreReady)return;
  function externalItem(row){return {tag:row.english_name,searchNames:[row.english_name,row.korean_name],searchAliases:[...(Array.isArray(row.keyword)?row.keyword:[row.keyword]),...(row.search_tags||[])].filter(Boolean)};}
  let candidatesCache=null, candidatesBase=null, candidatesRows=[], candidatesRevisions=[], knownTagsCache=new Set();
  function dictionaryCandidates(){
    const base=getAllSearchableTags(), stores=Object.values(window.__searchDictionaries?.stores||{});
    if(candidatesCache && candidatesBase===base && stores.length===candidatesRows.length && stores.every((store,i)=>store.rows===candidatesRows[i] && store.revision===candidatesRevisions[i]))return candidatesCache;
    candidatesBase=base;candidatesRows=stores.map(store=>store.rows);candidatesRevisions=stores.map(store=>store.revision);
    const byTag=new Map(base.map(item=>[normalizeTag(item.tag),item]));
    Object.values(window.__searchDictionaries?.stores||{}).forEach(store=>(store.rows||[]).forEach(row=>{
      const key=normalizeTag(row.english_name);if(!byTag.has(key))byTag.set(key,{...externalItem(row),external:true,desc:row.description});
    }));candidatesCache=[...byTag.values()];
    candidatesCache.forEach(prepareSearchItem);
    knownTagsCache=new Set(byTag.keys());return candidatesCache;
  }
  function canonicalKnownTag(raw){
    const alias=resolvePromptAliasToUiTag(raw);
    const match=String(alias||'').match(/^\((.*):\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\)$/);
    return resolvePromptAliasToUiTag(match?match[1]:alias);
  }
  function isKnownTag(raw){
    const tag=canonicalKnownTag(raw);
    dictionaryCandidates();return knownTagsCache.has(normalizeTag(tag));
  }
  let paintQueued=false;
  function paintUnknownTags(){
    paintQueued=false;dictionaryCandidates();const known=knownTagsCache;
    document.querySelectorAll('#recognizedPromptPreview .assembly-chip[data-tag],#promptPreview .auto-tag-chip[data-tag],#autoRecommendTagList .auto-recommend-temp-chip[data-tag],#autoRecommendHand .tag-game-card[data-tag]').forEach(chip=>{
      const raw=chip.dataset.rawTag||chip.dataset.tag;const tag=canonicalKnownTag(raw);
      chip.classList.toggle('unknown-dictionary-tag',!!tag&&!known.has(normalizeTag(tag)));
    });
    document.querySelectorAll('.custom-row').forEach(row=>{
      const input=row.querySelector('input[type="text"]');if(input)input.classList.toggle('unknown-dictionary-tag',!!input.value.trim()&&!isKnownTag(input.value));
    });
  }
  function queuePaint(){if(paintQueued)return;paintQueued=true;requestAnimationFrame(paintUnknownTags);}
  const observer=new MutationObserver(queuePaint);
  ['recognizedPromptPreview','promptPreview','autoRecommendTagList','autoRecommendHand'].forEach(id=>{const el=document.getElementById(id);if(el)observer.observe(el,{childList:true,subtree:true});});
  document.addEventListener('input',event=>{if(event.target.closest?.('.custom-row'))queuePaint();});queuePaint();
  const api=window.__searchDictionaries;
  if(api){const ensure=api.ensure;api.ensure=async function(kind){const rows=await ensure(kind);queuePaint();return rows;};}
  if(api)void Promise.all(["general","characters"].map(kind=>api.ensure(kind))).then(queuePaint);
  const multiDialog=document.createElement('dialog');multiDialog.id='searchTagSplitDialog';multiDialog.className='new-document-dialog';multiDialog.innerHTML='<form><h2>쉼표 태그 추가</h2><p>하나의 묶음으로 추가할까요, 개별 태그로 추가할까요?</p><p class="search-tag-split-preview"></p><div class="new-document-actions"><button type="button" data-choice="cancel">취소</button><button type="button" data-choice="split">개별 태그</button><button type="button" class="blue-action" data-choice="group">묶음 태그</button></div></form>';document.body.append(multiDialog);let resolveMulti=null;
  function finishMulti(choice){const done=resolveMulti;resolveMulti=null;multiDialog.close();done?.(choice);}
  function chooseMultiple(raw){multiDialog.querySelector('.search-tag-split-preview').textContent=raw;multiDialog.showModal();return new Promise(resolve=>resolveMulti=resolve);}
  multiDialog.querySelectorAll('[data-choice]').forEach(button=>button.onclick=()=>finishMulti(button.dataset.choice));multiDialog.addEventListener('cancel',event=>{event.preventDefault();finishMulti('cancel');});multiDialog.addEventListener('close',()=>{if(resolveMulti){const done=resolveMulti;resolveMulti=null;done('cancel');}});multiDialog.querySelector('form').onsubmit=event=>event.preventDefault();
  let submitting=false;
  handleRecommendSearchSubmit=async function handleRecommendSearchSubmitSupport(input){
    const raw=String(input?.value||'').trim();if(!raw||submitting)return false;
    submitting=true;
    try{
      const version=Object.values(api?.stores||{}).map(s=>s.revision).join(':');
      const loaded=api?await Promise.all(['general','characters'].map(kind=>api.ensure(kind))):[];
      if(input.value.trim()!==raw||version!==Object.values(api?.stores||{}).map(s=>s.revision).join(':'))return false;
      const parts=parseTagText(raw);
      if(raw.includes(',')&&parts.length>1){
        const choice=await chooseMultiple(raw);if(choice==='cancel'||input.value.trim()!==raw)return false;
        window.__tagUndoRedo?.commit();
        if(choice==='group'){if(!addCustomPromptTag(parts.join(', ')))return false;}
        else for(const part of parts){const decoded=window.__tagWeights.decode(part),known=dictionaryCandidates().find(item=>normalizeTag(item.tag)===normalizeTag(canonicalKnownTag(decoded.tag))),tag=known?.tag||canonicalKnownTag(decoded.tag);if(!tag)continue;if(!activateTagEverywhere(tag))addCustomPromptTag(tag,{desc:known?.desc||''});if(decoded.explicit)window.__tagWeights.set(tag,decoded.weight);}
        renderPrompt();window.__tagUndoRedo?.commit();input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));renderRecommendationPanels();queuePaint();return true;
      }
      const candidates=dictionaryCandidates().map(item=>({item,rank:getSearchMatchRank(item,raw)})).filter(x=>x.rank>=0);
      let chosen=null;
      if(candidates.length){
        const rank=Math.min(...candidates.map(x=>x.rank));const best=candidates.filter(x=>x.rank===rank);
        if(best.length!==1)return false;
        chosen=best[0].item;
      } else {
        const incomplete=loaded.some(rows=>!rows);
        const message=incomplete?`확장 사전 일부를 확인하지 못했습니다.\n검색 가능한 사전에는 없는 태그입니다. 직접 추가할까요?\n\n${raw}`:`모든 사전에 없는 태그입니다. 직접 추가할까요?\n\n${raw}`;
        if(!window.confirm(message))return false;
      }
      const tag=chosen?.tag||raw;
      if(!activateTagEverywhere(tag)&&!addCustomPromptTag(tag,{desc:chosen?.desc||''}))return false;
      input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));renderRecommendationPanels();queuePaint();return true;
    } finally{submitting=false;}
  };
  document.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing||!event.target.matches?.('#categoryRecommendSearchInput,#globalRecommendSearchInput,#allCardsSearch,.character-dictionary-query'))return;
    event.preventDefault();event.stopImmediatePropagation();void handleRecommendSearchSubmit(event.target);
  },true);
  window.__tagSearch={dictionaryCandidates,isKnownTag,paintUnknownTags,externalItem};
})();

