
(()=>{
  if (!window.__taggerCoreReady) return;
  const characterDrawer=document.getElementById("characterDictionaryViewer");
  const characterButton=document.getElementById("characterDictionaryButton");
  if(!characterDrawer||!characterButton)return;

  const previousSetSidebarOpen=setSidebarOpen;
  setSidebarOpen=function setSidebarOpenWorkbench(name,open){
    if(name==="character"){
      previousSetSidebarOpen("",false);
      characterDrawer.classList.toggle("open",!!open);
      characterButton.classList.toggle("active",!!open);
      return;
    }
    characterDrawer.classList.remove("open");
    characterButton.classList.remove("active");
    return previousSetSidebarOpen(name,open);
  };
})();
