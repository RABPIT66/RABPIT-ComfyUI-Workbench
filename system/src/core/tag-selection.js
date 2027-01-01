/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function refreshDependencyWarningStates() {}

function getSelectedTagsForMatcher(matcher) {
      if (!matcher) return [];
      const out = [];
      const seen = new Set();
      getSelectedAssemblyItems().forEach((item) => {
        const tag = String(item?.raw || "").trim();
        const norm = normalizeTag(tag);
        if (!norm || seen.has(norm) || !tagMatchesContext(tag, matcher)) return;
        seen.add(norm);
        out.push(tag);
      });
      return out;
    }

function setTriStateTagBox(box, state = "preview") {
      if (!box) return;
      box.classList.remove("tri-preview", "tri-expanded", "tri-collapsed");
      box.classList.add("tri-" + state);
      box.dataset.triState = state;
      const header = box.querySelector(":scope > .recommend-subgroup-title, :scope > .assembly-row-label");
      if (header) {
        const stateLabel = state === "expanded" ? "펼쳐짐" : (state === "collapsed" ? "접힘" : "기본 3줄");
        header.setAttribute("aria-label", `${(header.textContent || "태그 항목").trim()} · ${stateLabel}`);
      }
      scheduleAssemblyMasonryLayout();
    }

function resetOtherTriStateTagBoxes(exceptBox = null) {
      document.querySelectorAll('.tag-tri-box[data-tri-ready="1"]').forEach((box) => {
        if (box !== exceptBox) setTriStateTagBox(box, "preview");
      });
      if (activeTriStateTagBox && activeTriStateTagBox !== exceptBox) activeTriStateTagBox = null;
    }

function prepareTriStateTagBox(box, header, content, itemSelector) {
      if (!box || !header || !content) return;
      box.classList.add("tag-tri-box");
      box.dataset.triReady = "1";
      setTriStateTagBox(box, "preview");

      const rowCount = countWrappedTagRows(content, itemSelector);
      const toggleable = rowCount > 3;
      box.classList.toggle("tri-toggleable", toggleable);
      box.classList.toggle("tri-overflow", toggleable);
      header.title = toggleable
        ? "클릭: 펼치기 → 접기 → 기본 3줄"
        : "3줄 이내 항목";

      const cycleTriState = (ev) => {
        if (ev?.target?.closest?.("button,input,select,textarea,label,.assembly-info-wrap,.recommend-chip,.tag-search-chip,.assembly-chip")) return;
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        resetOtherTriStateTagBoxes(box);
        if (!toggleable) {
          activeTriStateTagBox = null;
          return;
        }
        const current = box.dataset.triState || "preview";
        const next = current === "preview" ? "expanded" : (current === "expanded" ? "collapsed" : "preview");
        setTriStateTagBox(box, next);
        activeTriStateTagBox = next === "preview" ? null : box;
      };
      header.addEventListener("click", cycleTriState);
      box.addEventListener("click", (ev) => {
        if (ev.target === box || ev.target === content || ev.target.closest?.(":scope > .recommend-subgroup-tags, :scope > .assembly-row-values")) cycleTriState(ev);
      });
    }

function initializeAssemblyTriStateBoxes(root) {
      if (!root) return;
      root.querySelectorAll(".assembly-row").forEach((row) => {
        row.classList.remove("tag-tri-box","tri-toggleable","tri-overflow","tri-preview","tri-collapsed");
        row.classList.add("tri-expanded");
        row.dataset.triReady = "0";
        row.dataset.triState = "expanded";
      });
    }

function replaceSingleChoiceSelectionIfNeeded(tag) {
      const active = categoryRecommendationFilters[0];
      const rule = getActiveSingleChoiceRule();
      if (!active?.target || !rule) return;

      const norm = normalizeTag(tag);
      getSelectedTagsForMatcher(active.target).forEach((selectedTag) => {
        if (normalizeTag(selectedTag) !== norm) deactivateTagEverywhere(selectedTag);
      });
    }

function activateTagEverywhere(tag) {
      if(!tagLoadPending&&!window.__tagWeights?.restoring&&!window.__tagWeights?.decode(tag).explicit&&!findAutoPromptItemByTag(tag))window.__tagWeights?.clear(tag);
      const norm = normalizeTag(tag);
      let activated = false;

      const girlCountMatch = norm.match(/^([1-5])girls?$/);
      const boyCountMatch = norm.match(/^([1-5])boys?$/);
      if (girlCountMatch && characterCountRegistry.girls?.set) {
        characterCountRegistry.girls.set(Number(girlCountMatch[1]));
        activated = true;
      } else if (boyCountMatch && characterCountRegistry.boys?.set) {
        characterCountRegistry.boys.set(Number(boyCountMatch[1]));
        activated = true;
      }
      if (activated) {
        renderPrompt();
        syncRecommendCharacterControls();
        scheduleRecommendations();
        showTagActivationFeedback(tag, "on");
        return true;
      }

      checkboxRegistry.forEach((entry) => {
        const possible = entry.getPossibleTags
          ? entry.getPossibleTags()
          : [(entry.getTag ? entry.getTag() : entry.tag)];
        const match = possible.find((v) => normalizeTag(v) === norm);
        if (!match) return;

        if (entry.groupId === "arm_pose" && armVariantRegistry[entry.groupId]) {
          armVariantRegistry[entry.groupId].setMode(
            normalizeTag(match).startsWith("arm ") ? "arm" : "arms"
          );
        }
        entry.el.checked = true;
        entry.el.closest(".tag-chip")?.classList.add("checked");
        entry.openParent?.();
        activated = true;
      });

      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => normalizeTag(o.tag) === norm);
        if (!chosen) return;
        options.forEach((o) => {
          const selected = o === chosen;
          o.el.checked = selected;
          o.el.closest(".tag-chip")?.classList.toggle("checked", selected);
        });
        activated = true;
      });

      if (!activated && interactionMetaRegistry.activatePromptTag?.(tag)) {
        activated = true;
      }
      if (!activated) {
        for (const registry of Object.values(structuredMetaRegistries)) {
          if (registry.activatePromptTag?.(tag)) { activated = true; break; }
        }
      }

      if (activated) {
        renderPrompt();
        scheduleRecommendations();
        showTagActivationFeedback(tag, "on");
        return true;
      }

      const meta=findExactSearchableTag(tag,null);
      const added=addCustomPromptTag(tag,{desc:meta?.desc||""});
      if(added)showTagActivationFeedback(tag,"on");
      return added;
    }

function deactivateTagEverywhere(tag) {
      window.__tagWeights?.clear(tag);
      const norm = normalizeTag(tag);
      acceptedRecommendationTags.delete(norm);

      const girlCountMatch = norm.match(/^([1-5])girls?$/);
      const boyCountMatch = norm.match(/^([1-5])boys?$/);
      if (girlCountMatch && characterCountRegistry.girls?.set) {
        const current = characterCountRegistry.girls?.get ? Number(characterCountRegistry.girls.get()) : 0;
        if (current === Number(girlCountMatch[1])) characterCountRegistry.girls.set(0);
        renderPrompt();
        syncRecommendCharacterControls();
        scheduleRecommendations();
        showTagActivationFeedback(tag, "off");
        return;
      }
      if (boyCountMatch && characterCountRegistry.boys?.set) {
        const current = characterCountRegistry.boys?.get ? Number(characterCountRegistry.boys.get()) : 0;
        if (current === Number(boyCountMatch[1])) characterCountRegistry.boys.set(0);
        renderPrompt();
        syncRecommendCharacterControls();
        scheduleRecommendations();
        showTagActivationFeedback(tag, "off");
        return;
      }

      checkboxRegistry.forEach((entry) => {
        const possible = entry.getPossibleTags
          ? entry.getPossibleTags()
          : [(entry.getTag ? entry.getTag() : entry.tag)];
        if (!possible.some((v) => normalizeTag(v) === norm)) return;
        entry.el.checked = false;
        entry.el.closest(".tag-chip")?.classList.remove("checked");
      });

      Object.values(radioGroups).forEach((options) => {
        options.forEach((o) => {
          if (normalizeTag(o.tag) !== norm) return;
          o.el.checked = false;
          o.el.closest(".tag-chip")?.classList.remove("checked");
        });
      });

      interactionMetaRegistry.deactivatePromptTag?.(tag);
      Object.values(structuredMetaRegistries).forEach((registry)=>registry.deactivatePromptTag?.(tag));

      const customItem=findAutoPromptItemByTag(tag);
      if(customItem?.kind==="custom" || (customItem?.kind==="dependency_bundle" && customItem.sourceKind==="custom")){
        const row=customRows[customItem.index];
        if(row){
          row.checkboxEl.checked=false;
          row.tagInputEl.value="";
          row.descInputEl.value="";
          row.tagInputEl.closest(".custom-row")?.setAttribute("title","");
        }
      }

      renderPrompt();
      scheduleRecommendations();
      showTagActivationFeedback(tag,"off");
    }

function getDisplayStateForTag(tag) {
      const info = getTagEstimateForDisplay(tag);
      if (!info) return { state: "neutral", info: null };
      return { state: classifyEstimate(info, true), info };
    }

function getSelectedAssemblyTagSet() {
      return new Set(getSelectedAssemblyItems().map((item) => normalizeTag(item?.raw || "")).filter(Boolean));
    }

function defaultState() {
      return {
        pose: "",
        acceptedRecommendationTags: [],
        characterCounts: { girls: 0, boys: 0 },

        interactionMode: "",
        interactionMeta: { mode: "", modes: [], flags: {} },
        structuredMeta: {},
        checked: {},
        free: {},
        radio: {},
        armVariant: {},
        custom: TAG_GROUPS.find((g) => g.type === "checkbox_editable")?.slots.map(() => ({
          checked: false, tag: "", desc: "",
        })),
      };
    }

function captureState(filename) {
      if (tagLoadPending) return stateByFilename[filename];
      const state = defaultState();
      state.selectionOrder=[...tagSelectionOrder].sort((a,b)=>a[1]-b[1]).map(([tag])=>tag);
      state.pose = poseFreeText.value;
      state.acceptedRecommendationTags = [...acceptedRecommendationTags];
      state.characterCounts = {
        girls: characterCountRegistry.girls?.get ? characterCountRegistry.girls.get() : 0,
        boys: characterCountRegistry.boys?.get ? characterCountRegistry.boys.get() : 0,
      };
      state.interactionMode = interactionMetaRegistry.getMode ? interactionMetaRegistry.getMode() : "";
      state.interactionMeta = interactionMetaRegistry.getState ? interactionMetaRegistry.getState() : { mode: state.interactionMode, modes: state.interactionMode ? [state.interactionMode] : [], flags: {} };
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        state.structuredMeta[groupId] = registry.getState ? registry.getState() : {};
      });
      checkboxRegistry.forEach(({ key, el }) => { state.checked[key] = el.checked; });
      Object.entries(freeInputs).forEach(([groupId, input]) => { state.free[groupId] = input.value; });
      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => o.el.checked);
        state.radio[groupId] = chosen ? chosen.tag : "";
      });
      Object.entries(armVariantRegistry).forEach(([groupId, api]) => {
        state.armVariant[groupId] = api.getMode();
      });
      customRows.forEach((row, i) => {
        state.custom[i] = {
          checked: row.checkboxEl.checked,
          tag: row.tagInputEl.value,
          desc: row.descInputEl.value,
        };
      });
      stateByFilename[filename] = state;
    }

function applyState(state) {
      const previousSuppressAutoSave = suppressAutoSave;
      suppressAutoSave = true;
      poseFreeText.value = state.pose || "";
      acceptedRecommendationTags = new Set(state.acceptedRecommendationTags || []);

      if (characterCountRegistry.girls?.set) characterCountRegistry.girls.set(state.characterCounts?.girls || 0);
      if (characterCountRegistry.boys?.set) characterCountRegistry.boys.set(state.characterCounts?.boys || 0);
      if (interactionMetaRegistry.setState) interactionMetaRegistry.setState(state.interactionMeta || { mode: state.interactionMode || "", modes: state.interactionMode ? [state.interactionMode] : [], flags: {} });
      else if (interactionMetaRegistry.setMode) interactionMetaRegistry.setMode(state.interactionMode || "");
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        registry.setState?.((state.structuredMeta && state.structuredMeta[groupId]) || {});
      });

      Object.entries(armVariantRegistry).forEach(([groupId, api]) => {
        const mode = state.armVariant ? state.armVariant[groupId] : "";
        if (mode) api.setMode(mode);
      });

      checkboxRegistry.forEach(({ key, el }) => {
        el.checked = !!state.checked[key];
        el.closest(".tag-chip").classList.toggle("checked", el.checked);
      });
      Object.entries(freeInputs).forEach(([groupId, input]) => {
        input.value = (state.free && state.free[groupId]) || "";
      });
      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const val = state.radio ? state.radio[groupId] : "";
        options.forEach(({ tag, el }) => {
          el.checked = tag === val;
          el.closest(".tag-chip").classList.toggle("checked", el.checked);
        });
      });
      customRows.forEach((row, i) => {
        const c = (state.custom && state.custom[i]) || { checked: false, tag: "", desc: "" };
        row.checkboxEl.checked = c.checked;
        row.tagInputEl.value = c.tag;
        row.descInputEl.value = c.desc;
        row.tagInputEl.closest(".custom-row").title = c.desc || "";
      });
      tagSelectionOrder.clear();
      (state.selectionOrder||[]).forEach(tag=>{const key=promptOrderKey(tag);if(key&&!tagSelectionOrder.has(key))tagSelectionOrder.set(key,++tagSelectionOrderCounter);});
      renderPrompt();
      suppressAutoSave = previousSuppressAutoSave;
    }

function getSelectedAssemblyItems() {
      const items = (currentAutoPromptItems || []).filter((item) =>
        item
        && ["tag", "interaction_mode", "free", "custom", "count"].includes(item.kind)
      );
      const seen = new Set(items.map((item) => normalizeTag(item.raw)));
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        (registry.getSelectedUiTags?.() || []).forEach((tag) => {
          const norm = normalizeTag(tag);
          if (!norm || seen.has(norm)) return;
          seen.add(norm);
          items.push({ raw: tag, formatted: formatPromptPart(tag), kind: "ui_only", groupId });
        });
      });
      return items;
    }

function isAssemblyTagSelected(tag) {
      return !!findAutoPromptItemByTag(tag);
    }

function syncTagSelectionOrder(items) {
      const active = new Set();
      const all=[...(items||[])];
      for(const key of ['customPromptTop','customPromptCharacter','customPromptBottom','customPromptNegative'])for(const raw of parseTagText(userSettings[key]||''))all.push({raw});
      all.forEach((item) => {
        const norm = promptOrderKey(item?.raw || "");
        if (!norm) return;
        active.add(norm);
        if (!tagSelectionOrder.has(norm)) tagSelectionOrder.set(norm, ++tagSelectionOrderCounter);
      });
      [...tagSelectionOrder.keys()].forEach((norm) => {
        if (!active.has(norm)) tagSelectionOrder.delete(norm);
      });
    }

function defaultState() {
      return {
        pose: "",
        acceptedRecommendationTags: [],
        manualAssemblyBlocks: [],
        characterCounts: { girls: 0, boys: 0 },

        interactionMode: "",
        interactionMeta: { mode: "", modes: [], flags: {} },
        structuredMeta: {},
        checked: {},
        free: {},
        radio: {},
        armVariant: {},
        custom: (TAG_GROUPS.find((g) => g.type === "checkbox_editable")?.slots || []).map(() => ({ checked: false, tag: "", desc: "" })),
      };
    }

function captureState(filename) {
      if (tagLoadPending) return stateByFilename[filename];
      const state = defaultState();
      state.selectionOrder=[...tagSelectionOrder].sort((a,b)=>a[1]-b[1]).map(([tag])=>tag);
      state.pose = poseFreeText.value;
      state.acceptedRecommendationTags = [...acceptedRecommendationTags];
      state.manualAssemblyBlocks = [...assemblyOptionalBlockOrder];
      state.characterCounts = {
        girls: characterCountRegistry.girls?.get ? characterCountRegistry.girls.get() : 0,
        boys: characterCountRegistry.boys?.get ? characterCountRegistry.boys.get() : 0,
      };
      state.interactionMode = interactionMetaRegistry.getMode ? interactionMetaRegistry.getMode() : "";
      state.interactionMeta = interactionMetaRegistry.getState ? interactionMetaRegistry.getState() : { mode: state.interactionMode, modes: state.interactionMode ? [state.interactionMode] : [], flags: {} };
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        state.structuredMeta[groupId] = registry.getState ? registry.getState() : {};
      });
      checkboxRegistry.forEach(({ key, el }) => { state.checked[key] = el.checked; });
      Object.entries(freeInputs).forEach(([groupId, input]) => { state.free[groupId] = input.value; });
      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => o.el.checked);
        state.radio[groupId] = chosen ? chosen.tag : "";
      });
      Object.entries(armVariantRegistry).forEach(([groupId, api]) => { state.armVariant[groupId] = api.getMode(); });
      customRows.forEach((row, i) => {
        state.custom[i] = { checked: row.checkboxEl.checked, tag: row.tagInputEl.value, desc: row.descInputEl.value };
      });
      stateByFilename[filename] = state;
    }

function applyState(state) {
      const previousSuppressAutoSave = suppressAutoSave;
      suppressAutoSave = true;
      poseFreeText.value = state.pose || "";
      acceptedRecommendationTags = new Set(state.acceptedRecommendationTags || []);
      assemblyOptionalBlockOrder = Array.isArray(state.manualAssemblyBlocks) ? [...state.manualAssemblyBlocks] : [];
      if (characterCountRegistry.girls?.set) characterCountRegistry.girls.set(state.characterCounts?.girls || 0);
      if (characterCountRegistry.boys?.set) characterCountRegistry.boys.set(state.characterCounts?.boys || 0);
      if (interactionMetaRegistry.setState) interactionMetaRegistry.setState(state.interactionMeta || { mode: state.interactionMode || "", modes: state.interactionMode ? [state.interactionMode] : [], flags: {} });
      else if (interactionMetaRegistry.setMode) interactionMetaRegistry.setMode(state.interactionMode || "");
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => { registry.setState?.((state.structuredMeta && state.structuredMeta[groupId]) || {}); });
      Object.entries(armVariantRegistry).forEach(([groupId, api]) => { const mode = state.armVariant ? state.armVariant[groupId] : ""; if (mode) api.setMode(mode); });
      checkboxRegistry.forEach(({ key, el }) => { el.checked = !!state.checked[key]; el.closest(".tag-chip").classList.toggle("checked", el.checked); });
      Object.entries(freeInputs).forEach(([groupId, input]) => { input.value = (state.free && state.free[groupId]) || ""; });
      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const val = state.radio ? state.radio[groupId] : "";
        options.forEach(({ tag, el }) => { el.checked = tag === val; el.closest(".tag-chip").classList.toggle("checked", el.checked); });
      });
      const requestedCustomRows = Array.isArray(state.custom) ? state.custom.length : 0;
      while (customRows.length < requestedCustomRows) {
        createEditableCustomRow(customEditableHost || detachedCustomEditableHost || null, {});
      }
      customRows.forEach((row, i) => {
        const c = (state.custom && state.custom[i]) || { checked: false, tag: "", desc: "" };
        row.checkboxEl.checked = c.checked;
        row.tagInputEl.value = c.tag;
        row.descInputEl.value = c.desc;
        row.tagInputEl.closest(".custom-row").title = c.desc || "";
      });
      tagSelectionOrder.clear();
      (state.selectionOrder||[]).forEach(tag=>{const key=promptOrderKey(tag);if(key&&!tagSelectionOrder.has(key))tagSelectionOrder.set(key,++tagSelectionOrderCounter);});
      renderPrompt();
      suppressAutoSave = previousSuppressAutoSave;
    }
