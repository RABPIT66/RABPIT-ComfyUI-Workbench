
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;

  const BONDAGE_BASE_TAGS = new Set(["bondage","restrained"]);

  function enforceBondageBaseExclusive(preferredTag="") {
    const preferred = normalizeTag(preferredTag);
    const options = radioGroups?.bondage_props || [];
    if (!options.length) return;

    let checked = options.filter((o)=>o.el.checked && BONDAGE_BASE_TAGS.has(normalizeTag(o.tag)));
    if (checked.length <= 1) return;

    let keep = checked.find((o)=>normalizeTag(o.tag)===preferred) || checked[0];
    checked.forEach((o)=>{
      const on = o === keep;
      o.el.checked = on;
      o.el.closest(".tag-chip")?.classList.toggle("checked",on);
    });
  }

  /* Programmatic tag activation (recommendations / restores) also respects the
     bondage-vs-restrained exclusivity, not only direct dictionary clicks. */
  const _activateTagEverywhere = activateTagEverywhere;
  activateTagEverywhere = function activateTagEverywhereExclusiveSelection(tag) {
    const n = normalizeTag(tag);
    if (BONDAGE_BASE_TAGS.has(n)) {
      const other = [...BONDAGE_BASE_TAGS].find((x)=>x!==n);
      const options = radioGroups?.bondage_props || [];
      options.forEach((o)=>{
        if (normalizeTag(o.tag)!==other) return;
        o.el.checked=false;
        o.el.closest(".tag-chip")?.classList.remove("checked");
      });
    }
    const result = _activateTagEverywhere.apply(this,arguments);
    if (BONDAGE_BASE_TAGS.has(n)) enforceBondageBaseExclusive(n);
    return result;
  };

  /* A click anywhere on the non-interactive part of a tag row delegates to the
     row's existing title click. This reuses the current block-switch/glow logic,
     but restores the broad horizontal hit area the former fold control had. */
  recognizedPromptPreview?.addEventListener("click",(ev)=>{
    if (ev.target.closest?.(
      ".assembly-row-label," +
      ".assembly-chip," +
      ".assembly-info-wrap," +
      ".assembly-remove," +
      "button,input,select,textarea,.assembly-switch"
    )) return;

    const row = ev.target.closest?.(".assembly-row");
    if (!row || !recognizedPromptPreview.contains(row)) return;

    const title = row.querySelector(":scope > .assembly-row-label .assembly-row-label-text");
    if (!title) return;

    ev.preventDefault();
    ev.stopImmediatePropagation();
    title.click();
  },true);
/* Rebuild once so the header radio/exclusive state and normalized tags are
     reflected immediately by dictionary, prompt, assembly and recommendation UI. */
  try {
    enforceBondageBaseExclusive();
    renderPrompt();
  } catch(err) {
    console.error("workbench refresh failed",err);
  }
})();
