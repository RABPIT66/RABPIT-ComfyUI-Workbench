
(function(){
  if (!window.__taggerCoreReady) return;
  function autoPromptCategory(item) {
    if (!item) return "basic";
    if (item.kind === "count") return "basic";
    if (item.groupId === "character") return "basic";

    try {
      const matches = inferOptionalAssemblyBlocksFromItems([item]) || [];
      if (matches.length) return matches[0];
    } catch (_) {}

    const gid = String(item.groupId || "");
    if (gid === "expression_meta") return "expression_view";
    if (gid === "interaction") return "interaction";
    if (gid === "arm_pose" || gid === "leg_pose") return "limbs";
    if (gid === "detail_effects") return "effects";
    if (gid === "tentacle_meta") return "tentacles";
    if (gid === "bondage_props") return "bondage";
    if (gid === "toy_piercing") return "genitals";
    if (gid === "animal_cosplay") return "animal";
    return "basic";
  }

  function getAutoPromptDisplayItems() {
    return currentAutoPromptItems || [];
  }

  const _renderAutoPromptChipsCategoryColors = renderAutoPromptChips;
  renderAutoPromptChips = function renderAutoPromptChipsCategoryColors() {
    const result = _renderAutoPromptChipsCategoryColors.apply(this, arguments);
    const items = getAutoPromptDisplayItems();
    const chips = [...promptPreview.querySelectorAll(":scope > .auto-tag-chip")];
    chips.forEach((chip, index) => {
      [...chip.classList].forEach((name) => {
        if (name.startsWith("auto-cat-")) chip.classList.remove(name);
      });
      chip.classList.add(`auto-cat-${autoPromptCategory(items[index])}`);
    });
    return result;
  };

  /* Confirm only when deleting an entire assembly/tag box.
     Individual tag X controls keep their existing behavior. */
  document.addEventListener("click", (ev) => {
    const close = ev.target.closest?.(".assembly-block-close");
    if (!close) return;
    if (close.dataset.Confirmed === "1") {
      close.dataset.Confirmed = "";
      return;
    }

    const block = close.closest(".assembly-block");
    let hasTags = !!block?.querySelector(".assembly-chip, .assembly-direct-tag.active");
    const blockKey = block?.dataset?.blockKey || "";
    if (!hasTags && blockKey && typeof getAssemblyTagsForCategory === "function") {
      try { hasTags = (getAssemblyTagsForCategory(blockKey) || []).length > 0; } catch (_) {}
    }

    // Empty optional blocks close immediately; confirmation is only for blocks
    // that actually contain one or more selected tags.
    if (!hasTags) return;

    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (!confirm("정말 삭제하시겠습니까?")) return;
    close.dataset.Confirmed = "1";
    close.click();
  }, true);

  renderAutoPromptChips();
})();
