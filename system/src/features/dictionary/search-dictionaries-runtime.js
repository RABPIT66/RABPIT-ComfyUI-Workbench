
(function () {
  'use strict';
  if (!window.__taggerCoreReady) return;
  const PAGE_SIZE = 20;
  const AUTO_OPEN_BASIC_RESULT_LIMIT = 4;
  const stores = {
    general: {name:'search_dictionary.json', rows:null, promise:null, file:null, revision:0, error:''},
    characters: {name:'character_dictionary.json', rows:null, promise:null, file:null, revision:0, error:''}
  };
  const normalize = value => normalizeSearchText(value);

  function indexRows(rows,kind) {
    if (!Array.isArray(rows)) throw new Error('JSON 최상위는 태그 배열이어야 합니다.');
    const seen=new Set();
    return rows.map(row => {
      if (!row || typeof row.english_name!=='string' || !row.english_name.trim()) throw new Error('english_name이 없는 항목입니다.');
      row={...row,dictionaryKind:kind,english_name:canonicalTag(row.english_name.replace(/_/g,' '))};window.__dictionary?.register(row);
      const searchItem={tag:row.english_name,searchNames:[row.english_name,row.korean_name],
        searchAliases:[...(Array.isArray(row.keyword)?row.keyword:[row.keyword]),...(row.search_tags||[])].filter(Boolean)};
      prepareSearchItem(searchItem);
      return {...row, searchItem, count:Number(row.count)||0, norm:normalizeTag(row.english_name),
        search:normalize([row.english_name,row.korean_name,row.keyword,row.major_categories,row.minor_categories].filter(Boolean).join(' | '))};
    }).filter(row=>{if(!row.norm||row.norm==='hetero'||seen.has(row.norm))return false;seen.add(row.norm);return true;})
      .sort((a,b)=>b.count-a.count || a.english_name.localeCompare(b.english_name));
  }

  let baseCache=null, baseNorms=new Set();
  function basicNorms() {
    const base=getAllSearchableTags();
    if (base!==baseCache) {baseCache=base;baseNorms=new Set(base.map(row=>normalizeTag(row.tag)));}
    return baseNorms;
  }

  function countBasicMatches(query) {
    if (!query) return 0;
    // Only the <=4 decision is needed; stop after the fifth match.
    const compiled=prepareSearchQuery(query);
    let count=0;
    for(const item of getAllSearchableTags()){
      if(getSearchMatchRank(item,compiled)>=0 && ++count>AUTO_OPEN_BASIC_RESULT_LIMIT)break;
    }
    return count;
  }

  function matchingRows(kind,query) {
    const builtins=basicNorms();
    const compiled=prepareSearchQuery(query);
    const store=stores[kind];
    if(store.matchCache?.rows===store.rows && store.matchCache.base===baseCache && store.matchCache.query===query&&store.matchCache.advanced===!!userSettings.enableAdvancedTags)return store.matchCache.matches;
    const matches=(store.rows||[]).filter(row=>!builtins.has(row.norm) && (advancedAllowed(row.english_name)) && (!query || getSearchMatchRank(row.searchItem,compiled)>=0));
    store.matchCache={rows:store.rows,base:baseCache,query,matches,advanced:!!userSettings.enableAdvancedTags};
    return matches;

  }

  async function ensureDictionary(kind) {
    const store=stores[kind];
    if(store.rows)return store.rows;
    if(TaggerPlatform.browser&&store.error&&!store.file&&!TaggerData.peek(store.name))return null;
    if(store.promise)return store.promise;
    const revision=store.revision;
    const task=(async()=>{
      let rows;
      rows=await TaggerData.readJson(store.name,{file:store.file,url:resolveProjectAssetUrl('json/'+store.name)});
      const indexed=indexRows(rows,kind);window.__tagVisuals?.refresh();
      if(store.revision===revision) {store.rows=indexed;store.error='';}
      return indexed;
    })();
    store.promise=task.catch(error=>{if(store.revision===revision)store.error=String(error.message||error);return null;});
    try {return await store.promise;}
    catch(error) {if(store.revision===revision)store.error=String(error.message||error);return null;}
    finally {
      if(store.revision===revision) {store.promise=null;updateExtendedSearch();if(viewer?.classList.contains('open'))renderCharacters();}
    }
  }

  function setSource(kind,file) {
    const store=stores[kind];store.revision++;store.file=file;store.rows=null;store.promise=null;store.error='';
  }
  function selectSources(files) {
    const list=Array.from(files||[]);
    Object.entries(stores).forEach(([kind,store])=>{
      const file=list.find(f=>String(getFileRelativePath(f)||f.name).replace(/\\/g,'/').toLowerCase().split('/').pop()===store.name);
      if(file)setSource(kind,file);
    });
  }

  const section=document.createElement('section');
  section.id='extendedTagSearch';
  section.className='extended-tag-search';
  section.hidden=true;
  section.setAttribute('aria-label','확장 사전 검색 결과');
  section.innerHTML='<div class="extended-search-head"><strong>확장 사전</strong><button type="button" class="extended-search-expand" aria-label="확장 사전 크게 보기" aria-expanded="false">+</button></div><div class="extended-search-results"></div>';
  categoryRecommendTags?.after(section);

  const characterButton=document.getElementById('characterDictionaryButton');

  let currentQuery='',limit=PAGE_SIZE;
  const sectionResults=section.querySelector('.extended-search-results');
  const sectionExpandButton=section.querySelector('.extended-search-expand');
  let dictionaryExpanded=false;
  function setDictionaryExpanded(expanded){
    dictionaryExpanded=!!expanded;
    section.classList.toggle('expanded',dictionaryExpanded);
    if(sectionExpandButton){
      sectionExpandButton.textContent=dictionaryExpanded?'−':'+';
      sectionExpandButton.setAttribute('aria-expanded',String(dictionaryExpanded));
      sectionExpandButton.setAttribute('aria-label',dictionaryExpanded?'확장 사전 작게 보기':'확장 사전 크게 보기');
    }
    sectionResults.scrollTop=0;
  }
  sectionExpandButton?.addEventListener('click',()=>setDictionaryExpanded(!dictionaryExpanded));
  function selectedNorms(){return getCurrentAutoPromptSelectedNormSet();}

  function formatDictionaryDisplayTag(value) {
    return String(value || '').replace(/_/g, ' ');
  }

  function setDictionaryButtonSelected(button,selected) {
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-pressed',String(selected));
  }

  function toggleDictionaryRow(row,button) {
    window.__dictionary?.remember(row);
    const wasSelected=selectedNorms().has(row.norm);
    if(wasSelected)return;
    if(!activateTagEverywhere(row.english_name))addCustomPromptTag(row.english_name.replace(/_/g,' '),{desc:row.description});
    setDictionaryButtonSelected(button,selectedNorms().has(row.norm));
    renderRecommendationPanels();
    if(viewer?.classList.contains('open'))renderCharacters();
  }

  function appendRows(container,rows,selected,characterRows=false) {
    const fragment=document.createDocumentFragment();
    rows.forEach(row=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='dictionary-result';
      button.dataset.dictionaryTag=row.norm;
      setDictionaryButtonSelected(button,selected.has(row.norm));
      button.title=[row.description,row.keyword?'키워드: '+row.keyword:'',row.major_categories+' → '+row.minor_categories].filter(Boolean).join('\n');
      const labels=document.createElement('span');labels.className='dictionary-labels';
      const english=document.createElement('span');english.textContent=formatDictionaryDisplayTag(row.english_name);english.className='dictionary-english';
      const korean=document.createElement('span');korean.textContent=row.korean_name||'';korean.className='dictionary-korean';
      labels.append(english,korean);
      const count=document.createElement('span');count.className='dictionary-count';count.textContent=Number(row.count).toLocaleString();
      button.append(labels,count);
      button.addEventListener('click',()=>toggleDictionaryRow(row,button));
      if(characterRows){
        const wrapper=document.createElement('div');wrapper.className='dictionary-character-row';
        const link=document.createElement('a');link.className='dictionary-danbooru-link';
        const fallback='https://danbooru.donmai.us/posts?tags='+encodeURIComponent(row.english_name.trim().replace(/\s+/g,'_'));
        let url;
        try {url=new URL(row.danbooru_url || fallback);if(!['https:','http:'].includes(url.protocol))throw new Error('Invalid URL');}
        catch (_) {url=new URL(fallback);}
        link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='danbooru';
        link.title=formatDictionaryDisplayTag(row.english_name)+' · 단부루에서 확인';
        link.setAttribute('aria-label',link.title);
        link.addEventListener('click',event=>event.stopPropagation());
        wrapper.append(button,link);window.__workspaceCommands?.decorateCharacterRow(wrapper,row);fragment.append(wrapper);
      } else fragment.append(button);
    });
    container.replaceChildren(fragment);
  }

  function updateExtendedSearch() {
    const query=String(categoryRecommendSearchInput?.value||'').trim();
    const queryChanged=query!==currentQuery;
    if(queryChanged){
      currentQuery=query;
      limit=PAGE_SIZE;
      setDictionaryExpanded(false);
    }
    const basicMatchCount=countBasicMatches(query);
    const mode=userSettings.extendedDictionaryMode|| (userSettings.extendedDictionaryEnabled===false?'off':'below4');
    const dictionaryEnabled=mode!=='off';
    const autoOpen=dictionaryEnabled && !!query && (mode==='always'||basicMatchCount<=(mode==='below2'?2:4));
    section.hidden=!dictionaryEnabled || !query || !autoOpen;
    if(section.hidden){
      setDictionaryExpanded(false);
      sectionResults.replaceChildren();
      return;
    }

    const store=stores.general;
    const results=sectionResults;
    if(!store.rows){
      results.textContent=store.error?'사전을 불러오지 못했습니다: '+store.error:'사전 불러오는 중…';
      if(!store.promise&&!store.error)void ensureDictionary('general');
      return;
    }

    const rows=matchingRows('general',query);
    if(!rows.length){results.textContent='일치하는 확장 태그가 없습니다.';return;}
    appendRows(results,rows.slice(0,limit),selectedNorms());
    if(queryChanged)results.scrollTop=0;
  }

  // The card browser input handler updates this panel once, without a timer.
  sectionResults.addEventListener('scroll',()=>{
    if(sectionResults.scrollTop+sectionResults.clientHeight<sectionResults.scrollHeight-36)return;
    const rows=matchingRows('general',categoryRecommendSearchInput?.value||'');
    if(limit>=rows.length)return;
    limit=Math.min(limit+PAGE_SIZE,rows.length);
    updateExtendedSearch();
  });

  const oldPanels=renderRecommendationPanels;
  renderRecommendationPanels=function renderRecommendationPanelsRecommendations(){
    const result=oldPanels.apply(this,arguments);
    updateExtendedSearch();
    return result;
  };

  // Enter must select the original English token when a JSON English/Korean name matches.
  const oldSubmit=handleRecommendSearchSubmit;
  handleRecommendSearchSubmit=function handleRecommendSearchSubmitRecommendations(input,matcher){
    const raw=String(input?.value||'').trim();if(!raw)return false;
    if(findExactSearchableTag(raw,null))return oldSubmit.apply(this,arguments);
    const norm=normalizeTag(raw),query=normalize(raw);
    const row=(stores.general.rows||[]).find(row=>!basicNorms().has(row.norm) && (row.norm===norm||normalize(row.korean_name)===query));
    if(!row)return oldSubmit.apply(this,arguments);
    if(selectedNorms().has(row.norm)){
      const item=findAutoPromptItemByTag(row.english_name);
      if(item)removeAutoPromptItem(item);else deactivateTagEverywhere(row.english_name);
    } else if(!activateTagEverywhere(row.english_name)) {
      addCustomPromptTag(formatTagToken(row.english_name),{desc:row.description});
    }
    input.value='';renderRecommendationPanels();return true;
  };

  const oldLoad=loadSelectedFolderFiles;
  loadSelectedFolderFiles=async function loadSelectedFolderFilesRecommendations(files){
    selectSources(files);
    if(stores.general.file)await ensureDictionary('general');
    return oldLoad.apply(this,arguments);
  };

  const viewer=document.getElementById('characterDictionaryViewer');

  const characterInput=viewer.querySelector('input');
  const characterResults=viewer.querySelector('.character-dictionary-results');
  let characterLimit=PAGE_SIZE,characterTimer=0,lastCharacterQuery='';

  function renderCharacters(){
    const store=stores.characters;
    const results=characterResults;
    const status=viewer.querySelector('.character-dictionary-status');
    const query=characterInput.value;
    if(query!==lastCharacterQuery){lastCharacterQuery=query;characterLimit=PAGE_SIZE;results.scrollTop=0;}
    if(!store.rows){
      status.textContent=store.error?'사전 로드 실패: '+store.error:'캐릭터 사전 불러오는 중…';
      results.replaceChildren();
      return;
    }
    const matches=matchingRows('characters',query);
    const rows=window.__workspaceCommands?.orderedCharacters(store.rows,matches)||matches;
    const visible=Math.min(characterLimit,rows.length);
    status.textContent=rows.length>visible
      ? `${rows.length.toLocaleString()}개 · ${visible.toLocaleString()}개 표시 · 스크롤 시 자동 로드`
      : `${rows.length.toLocaleString()}개 · 클릭하여 추가/해제`;
    if(!rows.length){results.textContent='일치하는 캐릭터가 없습니다.';return;}
    appendRows(results,rows.slice(0,characterLimit),selectedNorms(),true);
  }

  window.__characterDictionary={render:renderCharacters};
  characterButton?.addEventListener('click',async()=>{
    const nextOpen=!viewer?.classList.contains('open');
    setSidebarOpen("character",nextOpen);
    if(!nextOpen)return;
    renderCharacters();
    await ensureDictionary('characters');
    if(viewer?.classList.contains('open'))renderCharacters();
    characterInput?.focus();
  });
  viewer?.querySelector('.character-dictionary-close')?.addEventListener('click',()=>{
    clearTimeout(characterTimer);
    setSidebarOpen("character",false);
  });
  characterInput?.addEventListener('input',()=>{
    renderCharacters();
  });
  characterResults?.addEventListener('scroll',()=>{
    if(characterResults.scrollTop+characterResults.clientHeight<characterResults.scrollHeight-36)return;
    const rows=matchingRows('characters',characterInput.value);
    if(characterLimit>=rows.length)return;
    characterLimit=Math.min(characterLimit+PAGE_SIZE,rows.length);
    renderCharacters();
  });
  viewer?.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault();
      event.stopPropagation();
      clearTimeout(characterTimer);
      setSidebarOpen("character",false);
    }
  });

  window.__searchDictionaries={stores,ensure:ensureDictionary,matching:matchingRows,refresh:updateExtendedSearch,countBasicMatches};
  // Standard dictionary is loaded once. Character data is loaded only on opening.
  void ensureDictionary('general');
})();
