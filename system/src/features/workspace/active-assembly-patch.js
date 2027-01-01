
(function(){
  if (!window.__taggerCoreReady) return;
  let activeAssemblyEditBlock = null;

  function setActiveAssemblyEditBlock(block) {
    document.querySelectorAll("#recognizedPromptPreview .assembly-block.ux-edit-active").forEach((el) => {
      if (el !== block) el.classList.remove("ux-edit-active");
    });
    activeAssemblyEditBlock = block || null;
    if (activeAssemblyEditBlock) activeAssemblyEditBlock.classList.add("ux-edit-active");
    scheduleAssemblyMasonryLayout?.();
  }

  recognizedPromptPreview?.addEventListener("pointerdown", (ev) => {
    const block = ev.target.closest?.(".assembly-block");
    if (!block || ev.target.closest?.(".assembly-chip[data-weight-tag]")) return;
    setActiveAssemblyEditBlock(block);
  }, true);

  document.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest?.("#recognizedPromptPreview .assembly-block")) return;
    if (ev.target.closest?.(".category-recommend-card,#tagWeightPopover")) return;
    if (activeAssemblyEditBlock) setActiveAssemblyEditBlock(null);
  });

  // Re-renders replace block DOM nodes. Preserve the active block by block key when possible.
  const _renderAssemblyBoardAssemblyLayout = renderAssemblyBoard;
  renderAssemblyBoard = function renderAssemblyBoardAssemblyLayout() {
    const activeKey = activeAssemblyEditBlock?.dataset?.blockKey || "";
    const result = _renderAssemblyBoardAssemblyLayout.apply(this, arguments);
    if (activeKey) {
      const next = recognizedPromptPreview?.querySelector?.(`.assembly-block[data-block-key="${CSS.escape(activeKey)}"]`) || null;
      activeAssemblyEditBlock = next;
      if (next) next.classList.add("ux-edit-active");
    }
    return result;
  };
})();
