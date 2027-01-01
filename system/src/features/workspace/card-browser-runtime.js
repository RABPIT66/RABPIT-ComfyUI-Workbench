
(()=>{
  if (!window.__taggerCoreReady) return;
  window.__cardBrowserOwnsRecommendationPanel=true;
  const tabBar=document.getElementById("RecommendTabBar");
  const resultArea=document.getElementById("categoryRecommendTags");
  const searchInput=document.getElementById("categoryRecommendSearchInput");
  const titleEl=document.querySelector(".category-recommend-card .recommend-work-title");
  const recommendCard=document.querySelector(".category-recommend-card");
  if(!tabBar || !resultArea)return;

  const expandedSecondaryCategories=new Map();
  let activeCategory="";
  let activeGroupKey="";
  let activeTarget=null;
  let groupsCache=[];
  let renderQueued=false;
  let lastCatalogKey="";
  let frozenViewSignature="";
  let frozenCardOrder=[];

  let browserCardsCache=null, browserCardsSource=null, browserCandidateCount=-1;
  const browserScoreCache=new Map();
  let searchPageCards=[], searchPageShown=0, searchPageGrid=null, searchPageMore=null;
  const SEARCH_PAGE_SIZE=20;
  function allCards(force=false){
    const api=window.__autoRecommend;
    if(!api?.getAllCards)return[];
    const source=getAllSearchableTags(), count=Number(recommendationCandidateMap?.size||0);
    if(force || !browserCardsCache || browserCardsSource!==source || browserCandidateCount!==count){
      browserCardsCache=api.getAllCards(force).filter(card=>normalizeTag(card.tag)!=='hetero').map(card=>({...card}));
      browserCardsSource=source;browserCandidateCount=count;browserScoreCache.clear();
    }
    return browserCardsCache;
  }

  function cardScore(card){
    const norm=normalizeTag(card.tag);
    if(browserScoreCache.has(norm))return browserScoreCache.get(norm);
    const score=computeCardScore(card);browserScoreCache.set(norm,score);return score;
  }
  function computeCardScore(card){
    const info=typeof getTagEstimateForDisplay==="function"
      ? getTagEstimateForDisplay(card.tag)
      : null;
    const score=Number(info?.combinedLift);
    if(Number.isFinite(score))return score;
    const fallback=Number(card.rawScore);
    return Number.isFinite(fallback)?fallback:0;
  }

  function categoryConfig(key=activeCategory){
    return key ? getRecommendationBlockConfig(key) : null;
  }

  function buildGroups(cards){
    resultArea.dataset.dictionaryCategory=activeCategory;
    const cfg=categoryConfig();
    const options=cfg?.groups||Object.keys(TAG_DICTIONARY?.assembly?.blocks||{}).filter(key=>key!=='misc').map(key=>{const block=getRecommendationBlockConfig(key);return block?{key,label:block.label,matchers:block.groups.flatMap(group=>group.matchers||[])}:null;}).filter(Boolean);
    groupsCache=options.filter((group)=>
      cards.some((card)=>tagMatchesAnyBlockMatcher(card.tag,group.matchers||[]))
    );
    if(activeGroupKey && !groupsCache.some((group)=>group.key===activeGroupKey)){
      activeGroupKey="";
    }
  }

  function clearBrowserSearch(){
    if(searchInput)searchInput.value="";
    recommendCard?.classList.remove("search-active");
    window.__autoRecommend?.hideCardHover?.();
  }

  function updateSearchAppearance(query,count){
    const searching=!!query;
    recommendCard?.classList.toggle("search-active",searching);
    searchInput?.setAttribute("aria-label",searching?`태그 검색 중: ${query}`:"태그 검색");
    const status=document.getElementById("categoryRecommendStatus");
    if(searching){
      if(titleEl)titleEl.textContent=`태그 검색 · ${query}`;
      if(status)status.textContent=`검색 결과 ${count}개 · 전체 태그`;
    } else if(status) {
      status.textContent=activeCategory?`${categoryConfig()?.label || "분류"} 태그`:"전체 태그";
    }
  }

  function syncSecondaryTabState(){
    tabBar.querySelectorAll(".recommend-tab").forEach((btn)=>{
      const key=String(btn.dataset.groupKey||"");
      const active=key===String(activeGroupKey||"");
      btn.classList.toggle("active",active);
      btn.setAttribute("aria-selected",String(active));
    });
  }

  function refreshVisibleCardsInPlace(){
    const scrollTop=resultArea.scrollTop;
    document.querySelectorAll("#recognizedPromptPreview .assembly-chip[data-tag]").forEach(chip=>{
      const score=chip.querySelector(".assembly-score");
      if(score)setTagScore(score,getTagEstimateForDisplay(chip.dataset.rawTag || chip.dataset.tag));
    });
    resultArea.querySelectorAll(".browser-card").forEach((visual)=>{
      const card=visual._tagCardMeta;
      if(!card?.tag)return;
      const score=cardScore(card);
      card.rawScore=score;
      card.adjustedScore=score;
      const scoreEl=visual.querySelector(".tag-game-card-score");
      if(scoreEl)scoreEl.textContent=formatTagDisplayScore(card.tag);
      syncNormalSelection(visual,card.tag);
    });
    resultArea.scrollTop=scrollTop;
    renderTopRecommendations();
    updateSearchAppearance(String(searchInput?.value||"").trim(),searchPageGrid ? searchPageCards.length : resultArea.querySelectorAll(".browser-card").length);
  }

  function syncLegacyFilter(target,label=""){
    if(!target){
      categoryRecommendationFilters=[];
      updateCategoryFilterButtons();
      applyRecommendationBlockTheme("");
      return;
    }
    categoryRecommendationFilters=[{
      target:{...target},
      label:String(label || getRecommendationBlockConfig(target.blockKey)?.label || "선택 카테고리")
    }];
    updateCategoryFilterButtons();
    applyRecommendationBlockTheme(target.blockKey||"");
  }

  function renderTabs(){
    tabBar.replaceChildren();tabBar.setAttribute('role','navigation');tabBar.setAttribute('aria-label','태그군 바로가기');
    const title=document.createElement('strong');title.className='dictionary-nav-title';title.textContent=categoryConfig()?.label||'전체 태그';tabBar.append(title);
    const groups=[{key:'recommended',label:'추천 태그'},...groupsCache];
    for(const group of groups){
      const link=document.createElement('a');link.href='#dictionary-section-'+group.key;link.dataset.groupKey=group.key;
      link.className='dictionary-nav-link';link.classList.toggle('category-divider-before',!!group.separatorBefore);link.textContent=group.label;
      link.onclick=event=>{event.preventDefault();if(searchInput?.value){clearBrowserSearch();renderCardBrowser(false,true,false,false);}jumpToGroup(group.key);};
      tabBar.append(link);
    }
  }
  function jumpToGroup(key){
    const section=[...resultArea.querySelectorAll('.dictionary-section')].find(el=>el.dataset.groupKey===key);
    if(!section)return;
    resultArea.scrollTop+=section.getBoundingClientRect().top-resultArea.getBoundingClientRect().top-5;
    syncSectionNav();
  }
  function syncSectionNav(){
    const sections=[...resultArea.querySelectorAll('.dictionary-section')];
    const top=resultArea.getBoundingClientRect().top;
    const current=sections.filter(el=>el.getBoundingClientRect().top<=top+30).pop()||sections[0];
    for(const link of tabBar.querySelectorAll('.dictionary-nav-link')){const active=link.dataset.groupKey===current?.dataset.groupKey;link.classList.toggle('active',active);if(active)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');}
  }
  function applyCategoryTheme(){
    const cfg=categoryConfig();
    const peopleKind=activeCategory==="people"
      ? (activeGroupKey==="female_age"?"female":activeGroupKey==="male_age"?"male":"neutral") : "";
    if(recommendCard)recommendCard.dataset.peopleTheme=peopleKind;
    if(!cfg){
      recommendCard?.classList.remove("category-themed","block-filter-active");
      recommendCard?.style.setProperty("--recommend-accent-rgb","106,126,190");
      if(titleEl)titleEl.textContent="ALL";
      const iconBar=document.getElementById("assemblyCategorySidebar");
      iconBar?.style.setProperty("--recommend-accent-rgb","106,126,190");
      renderAssemblyCategorySidebar();
      return;
    }
    applyRecommendationBlockTheme(activeCategory,false);
    recommendCard?.classList.add("category-themed");
    recommendCard?.style.setProperty("--recommend-accent-rgb",cfg.accent||"95,179,163");
    const iconBar=document.getElementById("assemblyCategorySidebar");
    iconBar?.style.setProperty("--recommend-accent-rgb",cfg.accent||"95,179,163");
    if(titleEl)titleEl.textContent=`${cfg.groups.find(group => group.key === activeGroupKey)?.label || cfg.label}`;
    renderAssemblyCategorySidebar();
  }

  function isNormalSelected(tag){
    return !!findAutoPromptItemByTag(tag);
  }

  function syncNormalSelection(visual,tag){
    const selected=isNormalSelected(tag);
    visual.classList.toggle("selected",selected);
    visual.setAttribute("aria-pressed",String(selected));
    return selected;
  }

  function selectNormalTag(card,visual){
    if(!card?.tag)return false;
    if(isNormalSelected(card.tag)){
      syncNormalSelection(visual,card.tag);
      return true;
    }
    let ok=activateTagEverywhere(card.tag);
    if(!ok){
      ok=addCustomPromptTag(card.tag,{desc:card.description||""});
    }
    syncNormalSelection(visual,card.tag);
    return !!ok && isNormalSelected(card.tag);
  }

  function deselectNormalTag(card,visual){
    if(!card?.tag)return false;
    if(!isNormalSelected(card.tag)){
      syncNormalSelection(visual,card.tag);
      return true;
    }
    const item=findAutoPromptItemByTag(card.tag);
    if(item)removeAutoPromptItem(item);
    else deactivateTagEverywhere(card.tag);
    syncNormalSelection(visual,card.tag);
    return !isNormalSelected(card.tag);
  }

  function makeCardVisual(card){
    const api=window.__autoRecommend;
    if(!api?.buildCard)return null;

    const currentScore=cardScore(card);
    card.rawScore=currentScore;
    card.adjustedScore=currentScore;

    const visual=api.buildCard(card);
    visual.classList.remove("tag-card-standalone-visual");
    visual.classList.add("browser-card");
    visual.disabled=false;
    visual.removeAttribute("aria-hidden");
    visual._tagCardMeta=card;
    visual.dataset.hoverExpand = "false";
    api.attachCardDetailButton(visual,card);
    visual.title="좌클릭 선택 · 설정한 태그 삭제 방식로 선택 취소 · 중앙 + 버튼으로 자세히 보기";
    visual.setAttribute("aria-label",`${formatTagToken(card.tag)} 카드`);

    const art=visual.querySelector(".tag-game-card-art");
    if(art)art.loading="lazy";

    visual.addEventListener("pointerenter",()=>api.showCardHover?.(visual,true));
    visual.addEventListener("focus",()=>api.showCardHover?.(visual));
    visual.addEventListener("blur",()=>api.hideCardHover?.());

    visual.addEventListener("click",(event)=>{
      event.preventDefault();
      event.stopPropagation();
      if(isNormalSelected(card.tag)){
        syncNormalSelection(visual,card.tag);
        return;
      }
      if(selectNormalTag(card,visual))refreshVisibleCardsInPlace();
    });

    visual.addEventListener("contextmenu",(event)=>{
      if(event.__tagRemovalHoldApproved!==true)return;
      if(!isNormalSelected(card.tag))return;
      event.preventDefault();
      event.stopPropagation();
      api.hideCardHover?.();
      if(deselectNormalTag(card,visual))refreshVisibleCardsInPlace();
    });

    syncNormalSelection(visual,card.tag);
    return visual;
  }

  function currentFilterPredicate(card){
    // Group navigation scrolls within the whole primary category.

    if(activeCategory){
      const cfg=categoryConfig();
      return !!cfg && cfg.groups.some((group)=>tagMatchesAnyBlockMatcher(card.tag,group.matchers||[]));
    }
    return true;
  }

  function targetSignature(){
    if(!activeTarget)return "";
    const keys=Object.keys(activeTarget).sort();
    return keys.map((key)=>`${key}:${JSON.stringify(activeTarget[key])}`).join("|");
  }

  function currentViewSignature(query){
    return [activeCategory,activeGroupKey,targetSignature(),query].join("::");
  }

  function invalidateFrozenOrder(){
    frozenViewSignature="";
    frozenCardOrder=[];
  }

  function sortWithFrozenOrder(cards,viewSignature,forceResort=false){
    if(forceResort || frozenViewSignature!==viewSignature || !frozenCardOrder.length){
      cards.sort((a,b)=>
        Number(a._searchRank||0)-Number(b._searchRank||0)
        || Number(b._Score||0)-Number(a._Score||0)
        || String(formatTagToken(a.tag)||a.tag).localeCompare(
          String(formatTagToken(b.tag)||b.tag),undefined,{numeric:true}
        )
      );
      frozenViewSignature=viewSignature;
      frozenCardOrder=cards.map((card)=>normalizeTag(card.tag));
      return cards;
    }

    const order=new Map(frozenCardOrder.map((norm,index)=>[norm,index]));
    const known=[];
    const added=[];
    cards.forEach((card)=>{
      if(order.has(normalizeTag(card.tag)))known.push(card);
      else added.push(card);
    });
    known.sort((a,b)=>order.get(normalizeTag(a.tag))-order.get(normalizeTag(b.tag)));
    added.sort((a,b)=>
      Number(a._searchRank||0)-Number(b._searchRank||0)
      || Number(b._Score||0)-Number(a._Score||0)
      || String(formatTagToken(a.tag)||a.tag).localeCompare(
        String(formatTagToken(b.tag)||b.tag),undefined,{numeric:true}
      )
    );
    const result=[...known,...added];
    frozenCardOrder=result.map((card)=>normalizeTag(card.tag));
    return result;
  }

  function renderCardBrowser(forceCards=false,resetScroll=false,rebuild=true,forceResort=false){
    renderQueued=false;

    const catalogKey=`${getAllSearchableTags().length}:${Number(recommendationCandidateMap?.size||0)}:${!!userSettings.enableAdvancedTags}`;
    const sourceChanged=catalogKey!==lastCatalogKey;
    if(sourceChanged){
      lastCatalogKey=catalogKey;
      invalidateFrozenOrder();
    }

    const cards=allCards(forceCards||sourceChanged);
    if(sourceChanged||rebuild){
      buildGroups(cards.filter(card=>advancedAllowed(card.tag)));
      renderTabs();
    }

    applyCategoryTheme();

    const queryRaw=String(searchInput?.value||"").trim();
    const query=normalizeSearchText(queryRaw);
    let filtered;

    if(query){
      const compiled=prepareSearchQuery(queryRaw);
      filtered=cards.filter((card)=>{
        if(!advancedAllowed(card.tag))return false;
        card._searchRank=getDictionarySearchRank(card.tag,compiled);
        return card._searchRank >= 0;
      });
    }else{
      cards.forEach(card=>card._searchRank=0);
      filtered=cards.filter(card=>advancedAllowed(card.tag)&&currentFilterPredicate(card));
    }

    updateSearchAppearance(queryRaw,filtered.length);
    const helpAnchor=document.getElementById("recommendHelpAnchor");
    if(helpAnchor){
      helpAnchor.replaceChildren();
      appendAssemblyInfoButton(helpAnchor,titleEl?.textContent || "ALL","",
        query ? {tags:filtered.map(card=>card.tag)} : activeTarget || {tags:cards.map(card=>card.tag)});
    }
    filtered.forEach((card)=>{card._Score=cardScore(card);});
    filtered=sortWithFrozenOrder(
      filtered,
      currentViewSignature(query),
      forceResort
    );

    const previousScroll=resultArea.scrollTop;
    searchPageCards=query ? filtered : [];
    searchPageShown=0;searchPageGrid=null;searchPageMore=null;
    resultArea.replaceChildren();
    const grid=document.createElement("div");
    grid.className="card-browser-grid";

    if(!filtered.length){
      const empty=document.createElement("div");
      empty.className="card-browser-empty";
      empty.textContent=query
        ? `"${queryRaw}"에 해당하는 기본 태그가 없습니다. 아래 확장 사전도 함께 검색합니다.`
        : "현재 필터에 표시할 태그가 없습니다.";
      grid.appendChild(empty);
    }else{
      const frag=document.createDocumentFragment();
      const visibleCards=query ? filtered.slice(0,SEARCH_PAGE_SIZE) : filtered;
      if(query){searchPageShown=visibleCards.length;searchPageGrid=grid;}
      visibleCards.forEach((card)=>{
        const visual=makeCardVisual(card);
        if(visual)frag.appendChild(visual);
      });
      grid.appendChild(frag);
      if(query && searchPageShown<searchPageCards.length){
        searchPageMore=document.createElement("button");
        searchPageMore.type="button";searchPageMore.className="search-results-more";
        searchPageMore.textContent=`20개 더 보기 (${searchPageShown}/${searchPageCards.length})`;
        searchPageMore.addEventListener("click",appendSearchPage);
        grid.appendChild(searchPageMore);
      }
    }

    if(!query && filtered.length){
      const used=new Set();
      const sections=groupsCache.map(group=>({...group,cards:filtered.filter(card=>{const norm=normalizeTag(card.tag);if(used.has(norm)||!tagMatchesAnyBlockMatcher(card.tag,group.matchers||[]))return false;used.add(norm);return true;})})).filter(group=>group.cards.length);
      const remaining=filtered.filter(card=>!used.has(normalizeTag(card.tag))&&!window.__cardManager?.isCustom(card.tag));
      if(remaining.length)sections.push({key:'other',label:'기타 태그',cards:remaining});
      const customCards=filtered.filter(card=>window.__cardManager?.isCustom(card.tag));
      if(!activeCategory&&customCards.length)sections.push({key:'custom',label:'커스텀 카드',cards:customCards});
      const visuals=new Map([...grid.children].map(el=>[normalizeTag(el._tagCardMeta?.tag),el]));
      for(const group of sections){
        const section=document.createElement('section');section.className='dictionary-section';section.id='dictionary-section-'+group.key;section.dataset.groupKey=group.key;
        section.dataset.dictionaryPath=activeCategory+'/'+group.key;
        section.classList.toggle('category-divider-before',!!group.separatorBefore);const title=document.createElement('h3');title.textContent=group.label;
        section.append(title);
        const sectionGrid=document.createElement('div');sectionGrid.className='card-browser-grid';
        const tagOrder=new Map((group.tagOrder||[]).map((tag,i)=>[normalizeTag(tag),i]));if(tagOrder.size)group.cards.sort((a,b)=>(tagOrder.get(normalizeTag(a.tag))??Infinity)-(tagOrder.get(normalizeTag(b.tag))??Infinity));
        for(const card of group.cards){const visual=visuals.get(normalizeTag(card.tag));if(visual)sectionGrid.append(visual);}
        section.append(sectionGrid);resultArea.append(section);
      }
      if(remaining.length&&!tabBar.querySelector('[data-group-key="other"]')){const link=document.createElement('a');link.href='#dictionary-section-other';link.dataset.groupKey='other';link.className='dictionary-nav-link';link.textContent='기타 태그';link.onclick=event=>{event.preventDefault();jumpToGroup('other');};tabBar.append(link);}
      if(!activeCategory&&customCards.length){const link=document.createElement('a');link.href='#dictionary-section-custom';link.dataset.groupKey='custom';link.className='dictionary-nav-link';link.textContent='커스텀 카드';link.onclick=event=>{event.preventDefault();jumpToGroup('custom');};tabBar.append(link);}
    }else resultArea.appendChild(grid);
    recommendCard.classList.toggle('dictionary-query-active',!!query);

    renderTopRecommendations();
    const desiredScroll=resetScroll?0:previousScroll;
    resultArea.scrollTop=desiredScroll;
    if(!resetScroll){
      requestAnimationFrame(()=>{ resultArea.scrollTop=desiredScroll; });
    }
    syncSectionNav();
    if(resetScroll&&activeGroupKey&&!query)jumpToGroup(activeGroupKey);
  }

  const recommendationShelfHistory=new Map();
  let recommendationShelfContext=null;
  let recommendationShelfSeed=0;
  let recommendationShelfCurrentTags=[];
  const recommendationShelfSeen=new Set();

  function shuffleRecommendations(){
    recommendationShelfCurrentTags.forEach(n=>{if(n)recommendationShelfSeen.add(n);});
    recommendationShelfSeed+=1;
    window.__taggerSound?.cue?.('draw');
    renderTopRecommendations(true);
  }

  function renderTopRecommendations(fromShuffle=false){
    if(String(searchInput?.value||'').trim())return;
    let section=resultArea.querySelector('.dictionary-recommended-section');
    if(!section){
      section=document.createElement('section');section.id='dictionary-section-recommended';section.className='dictionary-section dictionary-recommended-section';section.dataset.groupKey='recommended';
      const title=document.createElement('h3');
      title.innerHTML='<span class="recommend-shelf-title"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 2.2 5.8L18 10l-5.8 2.2L10 18l-2.2-5.8L2 10l5.8-2.2Z"/></svg>추천 태그</span><span class="recommend-shelf-controls"><span class="recommend-shelf-status">현재 태그 기준</span><button type="button" class="recommend-shelf-reload" title="다른 추천 태그 8종 불러오기" aria-label="추천 태그 새로고침">↻</button></span>';
      title.querySelector('.recommend-shelf-reload')?.addEventListener('click',(ev)=>{ev.stopPropagation();shuffleRecommendations();});
      const grid=document.createElement('div');grid.className='card-browser-grid';section.append(title,grid);resultArea.prepend(section);
    }
    const context=activeCategory||'all',sameContext=recommendationShelfContext===context;recommendationShelfContext=context;
    if(!sameContext){
      recommendationShelfCurrentTags=[];
      recommendationShelfSeen.clear();
      recommendationShelfSeed=0;
    }

    const cardsByNorm=new Map();
    allCards().forEach(card=>{
      if(advancedAllowed(card.tag)&&currentFilterPredicate(card)){
        cardsByNorm.set(normalizeTag(card.tag),card);
      }
    });

    const pool=[...cardsByNorm.entries()]
      .filter(([norm])=>!window.__autoRecommend?.isSelected?.(norm))
      .map(([norm,card])=>({card,norm,score:cardScore(card)}))
      .filter(({score})=>Number.isFinite(score)&&score>=1.5)
      .sort((a,b)=>b.score-a.score||a.norm.localeCompare(b.norm));

    let ranked;
    if(fromShuffle){
      const prevSet=new Set(recommendationShelfCurrentTags);
      let unseen=pool.filter(item=>!recommendationShelfSeen.has(item.norm)&&!prevSet.has(item.norm));
      if(unseen.length<Math.min(8,pool.length)){
        recommendationShelfSeen.clear();
        prevSet.forEach(n=>recommendationShelfSeen.add(n));
        unseen=pool.filter(item=>!prevSet.has(item.norm));
        if(unseen.length<Math.min(8,pool.length))unseen=pool;
      }
      const slicePool=[...unseen.slice(0,48)];
      const picked=[];
      while(picked.length<8 && slicePool.length){
        const totalW=slicePool.reduce((s,it)=>s+Math.max(0.1,it.score),0);
        let r=Math.random()*totalW,chosenIdx=slicePool.length-1;
        for(let i=0;i<slicePool.length;i++){r-=Math.max(0.1,slicePool[i].score);if(r<=0){chosenIdx=i;break;}}
        picked.push(slicePool.splice(chosenIdx,1)[0]);
      }
      ranked=picked.sort((a,b)=>b.score-a.score||a.norm.localeCompare(b.norm));
      recommendationShelfCurrentTags=ranked.map(item=>item.norm);
    }else if(recommendationShelfCurrentTags.length){
      // Keep the current shelf intact when user selects/deselects tags (no jump back to initial Top 8)
      ranked=recommendationShelfCurrentTags
        .map(norm=>cardsByNorm.get(norm))
        .filter(Boolean)
        .map(card=>({card,norm:normalizeTag(card.tag),score:cardScore(card)}));
      if(!ranked.length){
        ranked=pool.slice(0,8);
        recommendationShelfCurrentTags=ranked.map(item=>item.norm);
      }
    }else{
      ranked=pool.slice(0,8);
      recommendationShelfCurrentTags=ranked.map(item=>item.norm);
    }

    const signature=ranked.map(({norm})=>norm).join('|')+'#'+recommendationShelfSeed;
    const grid=section.querySelector('.card-browser-grid');
    if(!fromShuffle && section.dataset.signature===signature && grid.children.length){
      // Refresh selection/score badges in-place without rebuilding DOM
      grid.querySelectorAll('.browser-card').forEach(cardEl=>{
        const meta=cardEl._tagCardMeta;
        if(!meta)return;
        const selected=window.__autoRecommend?.isSelected?.(normalizeTag(meta.tag));
        cardEl.classList.toggle('selected',!!selected);
        cardEl.classList.toggle('applied',!!selected);
        cardEl.setAttribute('aria-pressed',String(!!selected));
      });
      return;
    }
    section.dataset.signature=signature;
    const previous=recommendationShelfHistory.get(context);
    const tags=new Set(ranked.map(({norm})=>norm));
    recommendationShelfHistory.set(context,{signature,tags});
    const status=section.querySelector('.recommend-shelf-status');
    if(fromShuffle && status){clearTimeout(status._updateTimer);status.textContent='새 추천 목록';status.classList.add('is-updated');status._updateTimer=setTimeout(()=>{if(status.isConnected){status.textContent='현재 태그 기준';status.classList.remove('is-updated');}},1800);}
    grid.replaceChildren();
    if(!ranked.length){const empty=document.createElement('div');empty.className='card-browser-empty';empty.textContent='1.5점 이상인 추천 태그가 없습니다.';grid.append(empty);}
    for(const {card} of ranked){
      const visual=makeCardVisual({...card});if(!visual)continue;
      if(fromShuffle&&(!previous||!previous.tags.has(normalizeTag(card.tag)))&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const flash=document.createElement('span');flash.className='recommend-arrival-flash';flash.setAttribute('aria-hidden','true');visual.append(flash);flash.addEventListener('animationend',()=>flash.remove(),{once:true});
      }
      grid.append(visual);
    }
  }
  function appendSearchPage(){
    if(!searchPageGrid || searchPageShown>=searchPageCards.length)return;
    const fragment=document.createDocumentFragment();
    const end=Math.min(searchPageShown+SEARCH_PAGE_SIZE,searchPageCards.length);
    for(const card of searchPageCards.slice(searchPageShown,end)){
      const visual=makeCardVisual(card);if(visual)fragment.appendChild(visual);
    }
    searchPageShown=end;
    searchPageGrid.insertBefore(fragment,searchPageMore);
    if(searchPageMore){
      if(end>=searchPageCards.length){searchPageMore.remove();searchPageMore=null;}
      else searchPageMore.textContent=`20개 더 보기 (${end}/${searchPageCards.length})`;
    }
  }
  resultArea.addEventListener("scroll",()=>{
    syncSectionNav();
    if(resultArea.scrollTop+resultArea.clientHeight>=resultArea.scrollHeight-36)appendSearchPage();
  });

  function queueRender(){
    if(renderQueued)return;
    renderQueued=true;
    requestAnimationFrame(()=>{
      renderQueued=false;
      refreshVisibleCardsInPlace();
    });
  }

  function setCategory(key,{fromLegacy=false}={}){
    const cfg=getRecommendationBlockConfig(key);
    if(!cfg)return false;
    activeCategory=key;
    activeGroupKey="";
    activeTarget={blockKey:key,groupKey:activeGroupKey};
    if(!fromLegacy)syncLegacyFilter(activeTarget,cfg.label);
    clearBrowserSearch();
    invalidateFrozenOrder();
    renderCardBrowser(false,true,true,true);
    return true;
  }

  function setTarget(target,label="",options={}){
    const categoryKey=options.categoryKey||getBlockKeyForCategoryTarget(target)||target?.blockKey||"";
    activeCategory=categoryKey;
    activeTarget=target?{...target}:null;
    activeGroupKey=String(target?.groupKey||"");

    if(activeCategory){
      const cfg=getRecommendationBlockConfig(activeCategory);
      if(cfg && !activeGroupKey && label){
        const wanted=normalizeUiText(label);
        const group=cfg.groups.find((item)=>normalizeUiText(item.label)===wanted);
        if(group)activeGroupKey=group.key;
      }
    }

    if(categoryConfig()?.groups.some(group=>group.key===activeGroupKey && group.secondary))expandedSecondaryCategories.set(activeCategory,true);
    if(!options.fromLegacy)syncLegacyFilter(activeTarget,label);
    clearBrowserSearch();
    invalidateFrozenOrder();
    renderCardBrowser(false,true,true,true);
    return true;
  }

  function clearFilter({fromLegacy=false}={}){
    activeCategory="";
    activeGroupKey="";
    activeTarget=null;
    if(!fromLegacy)syncLegacyFilter(null,"");
    clearBrowserSearch();
    invalidateFrozenOrder();
    renderCardBrowser(false,true,true,true);
    return true;
  }

  const previousPanels=renderRecommendationPanels;
  renderRecommendationPanels=function renderRecommendationPanelsWorkbench(){
    browserScoreCache.clear();
    const result=previousPanels.apply(this,arguments);
    // Keep the current card DOM and scroll position. Only score/selection visuals change.
    requestAnimationFrame(refreshVisibleCardsInPlace);
    return result;
  };

  document.addEventListener("tagger:recommendation-data-loaded",()=>{
    lastCatalogKey="";
    invalidateFrozenOrder();
    renderCardBrowser(true,false,true,true);
  });

  searchInput?.addEventListener("input",()=>{
    invalidateFrozenOrder();
    renderCardBrowser(false,true,false,true);
    window.__searchDictionaries?.refresh?.();
  });

  function goToTagRestore(tag){
    window.__unifiedWorkspace?.showTask('dictionary');
    const norm=normalizeTag(tag),entry=Object.entries(ASSEMBLY_BLOCK_RECOMMENDATION_CONFIG).find(([,cfg])=>cfg.groups.some(g=>tagMatchesAnyBlockMatcher(tag,g.matchers||[])));
    if(entry){expandedSecondaryCategories.set(entry[0],true);setCategory(entry[0]);}else{clearFilter();if(searchInput){searchInput.value=tag;searchInput.dispatchEvent(new Event('input',{bubbles:true}));}}
    requestAnimationFrame(()=>{let cards=[...resultArea.querySelectorAll('.browser-card')],card=cards.find(el=>normalizeTag(el._tagCardMeta?.tag)===norm&&!el.closest('.dictionary-recommended-section'))||cards.find(el=>normalizeTag(el._tagCardMeta?.tag)===norm);if(!card&&entry&&searchInput){searchInput.value=tag;searchInput.dispatchEvent(new Event('input',{bubbles:true}));card=[...resultArea.querySelectorAll('.browser-card')].find(el=>normalizeTag(el._tagCardMeta?.tag)===norm);}if(card){const a=card.getBoundingClientRect(),b=resultArea.getBoundingClientRect();resultArea.scrollTo({top:resultArea.scrollTop+a.top-b.top-16,behavior:'smooth'});card.classList.remove('tag-location');void card.offsetWidth;card.classList.add('tag-location');}});
  }

  function openRecommendedAll(){
    clearFilter();
    requestAnimationFrame(()=>{
      resultArea.scrollTop=0;
      const sec=resultArea.querySelector('.dictionary-recommended-section');
      if(sec){
        sec.classList.remove('recommend-shelf-pulse');
        void sec.offsetWidth;
        sec.classList.add('recommend-shelf-pulse');
      }
    });
  }

  window.__cardBrowser={
    render:()=>renderCardBrowser(true,false,true,true),
    setCategory,
    goToTag:goToTagRestore,
    setTarget,
    clearFilter,
    openRecommendedAll,
    shuffleRecommendations,
    clearSearch:()=>{clearBrowserSearch();invalidateFrozenOrder();renderCardBrowser(false,true,false,true);},
    refreshScores:refreshVisibleCardsInPlace,
    get activeCategory(){return activeCategory;},
    get activeGroup(){return activeGroupKey;},
    get activeTarget(){return activeTarget?{...activeTarget}:null;}
  };

  // Default state: ALL -> all tags sorted by recommendation score.
  clearFilter({fromLegacy:true});
})();
