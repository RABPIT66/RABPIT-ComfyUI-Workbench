
(()=>{
  "use strict";
  if (!window.__taggerCoreReady) return;

  function findTagRemover(chip){
    if(!chip)return null;
    return (
      chip.querySelector(":scope > .assembly-remove") ||
      chip.querySelector(":scope > .x") ||
      chip.querySelector(":scope > .auto-recommend-temp-remove")
    );
  }

  document.addEventListener("contextmenu",(event)=>{
    if(event.__tagRemovalHoldApproved!==true)return;
    const chip=event.target.closest?.(
      "#recognizedPromptPreview .assembly-chip," +
      "#promptPreview .auto-tag-chip," +
      "#autoRecommendTagList .auto-recommend-temp-chip"
    );
    if(!chip)return;

    const remover=findTagRemover(chip);
    if(!remover)return;

    event.preventDefault();
    event.stopImmediatePropagation();

    // Reuse each chip's existing removal/confirmation logic.
    remover.click();
  },true);
})();
