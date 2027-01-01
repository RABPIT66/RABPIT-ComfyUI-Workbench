
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;
  // Preserve old auxiliary tags by moving them into the remaining bottom field.
  const oldExtra=String(userSettings.customPromptExtra || "").trim();
  if (oldExtra) {
    const bottom=String(userSettings.customPromptBottom || "").trim();
    userSettings.customPromptBottom=joinPromptParts([oldExtra,bottom]);
    userSettings.customPromptExtra="";
    persistUserSettings();
  }
  Object.values(customPromptPresets || {}).forEach((preset)=>{
    if (!preset || typeof preset!=="object" || !preset.extra) return;
    preset.bottom=joinPromptParts([String(preset.extra || ""),String(preset.bottom || "")]);
    delete preset.extra;
  });
  persistCustomPromptPresets();
  syncCustomPromptSidebarFromSettings();
  renderPromptOutputText();
  updateCombinedPrompt();

  // The current gallery is the single generated-image viewer.
  function openGeneratedImage() { window.__gallery?.openGenerated(); }
  generationPreviewMain?.addEventListener("click",(ev)=>{
    if (ev.target.closest?.("img")) openGeneratedImage();
  });
  window.__generatedImageViewer={open:openGeneratedImage,close:()=>document.getElementById("generatedImageDialog")?.close()};
})();

