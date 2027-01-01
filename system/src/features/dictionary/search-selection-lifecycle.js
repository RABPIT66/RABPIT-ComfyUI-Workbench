
(()=>{
  if(!window.__taggerCoreReady)return;
  function clearTagSearches(){
    let hadQuery=false;
    document.querySelectorAll('#categoryRecommendSearchInput,#globalRecommendSearchInput,#allCardsSearch,.extended-tag-search input[type="search"],.character-dictionary-query').forEach(input=>{
      if(input.value){input.value="";hadQuery=true;input.dispatchEvent(new Event('input',{bubbles:true}));}
    });
    if(hadQuery)window.__cardBrowser?.clearSearch?.();
  }
  const sidebar=setSidebarOpen;
  setSidebarOpen=function setSidebarAndClearSearch(name,open){
    const ids={image:'imageSidebar',custom:'customTagsSidebar',allcards:'allCardsSidebar',recommend:'autoRecommendSidebar',character:'characterDictionaryViewer',log:'tagLogSidebar'};
    const target=document.getElementById(ids[name] || '');
    if(!target || target.classList.contains('open')!==!!open)clearTagSearches();
    return sidebar.apply(this,arguments);
  };
})();
