
(function(){
  if (!window.__taggerCoreReady) return;
  const FORCED_DEPENDENCIES = (() => {
    const map = Object.create(null);

    // workbench: tag_dictionary.json is the source of truth for forced compatibility dependencies.
    // Register both the UI tag and promptTag aliases so weighted/escaped main tags work.
    (TAG_GROUPS || []).forEach((group) => {
      forEachGroupTagItem(group, (item) => {
        if (!Array.isArray(item?.forcedDependencies) || !item.forcedDependencies.length) return;
        const deps = item.forcedDependencies.map((tag) => String(tag || "").trim()).filter(Boolean);
        if (!deps.length) return;
        const uiKey = normalizeTag(item.tag || "");
        const promptKey = normalizeTag(item.promptTag !== undefined ? item.promptTag : item.tag || "");
        if (uiKey) map[uiKey] = deps;
        if (promptKey && !item.specialBackground) map[promptKey] = deps;
      });
    });

    return Object.freeze(map);
  })();

  // stateFromTags() is defined outside this IIFE and needs the same dependency map
  // when restoring a saved *_tag.txt. Export a read-only reference for that purpose.
  window.__taggerForcedDependencies = FORCED_DEPENDENCIES;

  function dependencyTagsFor(sourceTag) {
    const source = String(sourceTag || "").trim();
    const deps = FORCED_DEPENDENCIES[normalizeTag(source)] || [];
    const seen = new Set();
    const out = [];
    [source, ...deps].forEach((tag) => {
      const raw = String(tag || "").trim();
      const norm = normalizeTag(raw);
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      out.push(raw);
    });
    return out;
  }

  function applyForcedDependenciesToPromptItems() {
    const original = (currentAutoPromptItems || []).filter((item) => item?.kind !== "dependency_bundle");
    if (!original.length) return false;
    const selectedRaw = new Set(original.map((item) => normalizeTag(item?.raw || "")).filter(Boolean));
    const globallyEmitted = new Set();
    let changed = false;

    const next = original.map((item) => {
      const sourceNorm = normalizeTag(item?.raw || "");
      const deps = FORCED_DEPENDENCIES[sourceNorm];
      if (!deps || window.__dependencies?.enabled(item.raw)===false) {
        if (sourceNorm) globallyEmitted.add(sourceNorm);
        return item;
      }

      changed = true;
      const fullBundle = dependencyTagsFor(item.raw);
      const outputTags = [];

      fullBundle.forEach((tag, index) => {
        const semanticRaw = String(tag || "").trim();
        const outputRaw = index === 0
          ? (item.promptTagSuppressed ? "" : String(item.formatted || item.promptRaw || item.raw || "").trim())
          : semanticRaw;
        const norm = normalizeTag(index === 0 ? item.raw : semanticRaw);
        if (!norm) return;

        // If a dependency is explicitly selected elsewhere, that independent item owns its output.
        if (index > 0 && selectedRaw.has(norm)) return;
        // Shared dependencies between multiple forced bundles are emitted only once.
        if (globallyEmitted.has(norm)) return;

        globallyEmitted.add(norm);
        if (outputRaw) outputTags.push(outputRaw);
      });

      return {
        ...item,
        kind: "dependency_bundle",
        sourceKind: item.kind,
        bundleSource: item.raw,
        bundleTags: fullBundle,
        outputTags,
        formatted: outputTags.map((tag) => formatPromptPart(tag)).filter(Boolean).join(", ")
      };
    });

    if (!changed) return false;
    currentAutoPromptItems = next;
    promptPreview.dataset.value = joinPromptParts(next.map(getPromptItemOutputText).filter(Boolean));
    return true;
  }

  // Keep dependency bundle sources visible in the assembly board without activating dependency checkboxes.
  const _getSelectedAssemblyItems = getSelectedAssemblyItems;
  getSelectedAssemblyItems = function getSelectedAssemblyItemsDependencies() {
    const result = _getSelectedAssemblyItems.apply(this, arguments) || [];
    const seen = new Set(result.map((item) => normalizeTag(item?.raw || "")));
    (currentAutoPromptItems || []).forEach((item) => {
      if (item?.kind !== "dependency_bundle") return;
      const norm = normalizeTag(item.raw);
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      result.push(item);
    });
    return result;
  };

  // X-only removal in Auto Prompt. Clicking the chip itself does nothing.
  renderAutoPromptChips = function renderAutoPromptChipsDependencies() {
    promptPreview.innerHTML = "";
    if (!currentAutoPromptItems.length) {
      promptPreview.innerHTML = '<span class="empty">체크박스를 선택하면 여기에 태그가 표시됩니다.</span>';
      return;
    }

    const displayItems = currentAutoPromptItems || [];

    displayItems.forEach((item) => {

      const isBundle = item.kind === "dependency_bundle";
      const estimate = getTagEstimateForDisplay(item.raw);
      const recState = estimate ? classifyEstimate(estimate, true) : "neutral";
      const chip = document.createElement("span");
      chip.className = "auto-tag-chip"
        + (recState ? (" " + recState) : "")
        + (item.unstable ? " unstable" : "")
        + (item.representative ? " representative" : "")
        + (item.conflict ? " conflict" : "")
        + (isBundle ? " dependency-bundle-group" : "");

      if (isBundle) {
        chip.title = "강제 의존성 묶음\n" + (item.bundleTags || []).map((tag) => formatPromptPart(tag)).join(", ") + "\n설정한 삭제 방식으로 제거할 수 있습니다.";
      } else {
        chip.title = [
          "설명: " + getTagDescription(item.raw),
          estimate && !estimate.zeroFallback ? ("추천 배율: ×" + estimate.combinedLift.toFixed(2)) : "",
          "설정한 삭제 방식으로 제거할 수 있습니다."
        ].join("\n");
      }

      const label = document.createElement("span");
      label.textContent = (item.kind === "pose" ? item.formatted : getAssemblyChipLabel(item.raw));
      chip.appendChild(label);

      if (isBundle) {
        const count = document.createElement("span");
        count.className = "dependency-count";
        count.textContent = `묶음 ${Math.max(0, (item.bundleTags || []).length - 1)}`;
        chip.appendChild(count);
      }

      const score = document.createElement("span");
      score.className = "score";
      setTagScore(score, estimate);
      chip.appendChild(score);

      const close = document.createElement("span");
      close.className = "x";
      close.textContent = "×";
      close.setAttribute("role", "button");
      close.setAttribute("aria-label", `${item.raw || item.label || "태그"} 삭제`);
      close.title = "태그 삭제";
      close.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      close.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!confirmTagRemovalIfNeeded(item.raw)) return;
        removeAutoPromptItem(item);
      });
      chip.appendChild(close);

      enableDraggableText(chip, () => {
        if (isBundle) return (item.bundleTags || []).map((tag) => formatPromptPart(tag)).join(", ");
        return item.kind === "pose" ? item.formatted : getVisibleLabelForTag(item.raw);
      });
      promptPreview.appendChild(chip);
    });
  };

  /* ======================== per-image tag change log ======================== */
  const tagChangeLogsByImage = Object.create(null);
  const lastLoggedTagSetByImage = new Map();
  window.__taggerLogs = {
    restore(saved) {
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      Object.keys(tagChangeLogsByImage).forEach((key)=>delete tagChangeLogsByImage[key]);
      Object.entries(saved).forEach(([key,list])=>{
        if (Array.isArray(list)) tagChangeLogsByImage[key]=list.slice();
      });
      lastLoggedTagSetByImage.clear();
      renderTagLogSidebar();
    },
    flushTemplates: () => {if(tagLogTimer && (!window.__templates||window.__templates.logContextReady())){clearTimeout(tagLogTimer);tagLogTimer=null;flushTagLogDiff();}return flushTagLogs();},
    render: () => renderTagLogSidebar()
  };
  let activeTagLogFilter = "all";
  let tagLogTimer = null;

  function loadPersistedTagLogs() {
    // workbench: populated asynchronously from log/tag_change_logs.json.
  }

  let LogSaveTimer=null;
  const pendingTagLogs = new Map();let tagLogWriter=null;
  function persistTagLogs() {
    const file=imageFiles[currentIndex],path=file?getFileRelativePath(file):'',directory=String(WorkingDirectoryPath||WorkingDirectoryName||selectedDirectoryHandle?.name||'').replace(/\\/g,'/');
    if(!path||!directory)return;pendingTagLogs.set(JSON.stringify([directory,path]),{directory,path,logs:JSON.parse(JSON.stringify(tagChangeLogsByImage[currentImageLogKey()]||[]))});
    if(!tagLogWriter){clearTimeout(LogSaveTimer);LogSaveTimer=setTimeout(()=>void flushTagLogs(),120);}
  }
  function flushTagLogs(){
    clearTimeout(LogSaveTimer);
    if(tagLogWriter)return tagLogWriter;
    if(!pendingTagLogs.size)return Promise.resolve();
    tagLogWriter=Promise.resolve().then(async()=>{
      while(pendingTagLogs.size){
        const [key,row]=pendingTagLogs.entries().next().value;
        pendingTagLogs.delete(key);
        try{await window.__templates.saveTagLog(row.directory,row.path,row.logs);}
        catch(error){
          if(!pendingTagLogs.has(key))pendingTagLogs.set(key,row);
          console.warn('태그 로그 저장 실패:',error);
          window.__templates?.reportError('태그 로그 저장 실패: '+error.message);
          break;
        }
      }
    }).finally(()=>{tagLogWriter=null;});
    return tagLogWriter;
  }

  function currentImageLogKey() {
    const file = imageFiles?.[currentIndex] || null;
    const relative = file ? getFileRelativePath(file) : (currentFilename || "");
    const folder = WorkingDirectoryName || selectedDirectoryHandle?.name || "folder";
    return relative ? `${folder}::${relative}` : "";
  }

  function currentLogicalTagSet() {
    const set = new Set();
    (currentAutoPromptItems || []).forEach((item) => {
      if (!item) return;
      const norm = normalizeTag(item.raw || "");
      if (norm) set.add(norm);
    });
    return set;
  }

  function displayLogTag(norm) {
    const raw = String(norm || "");
    return getVisibleLabelForTag(raw) || raw;
  }

  const TAG_LOG_GROUP_WINDOW_MS = 3 * 60 * 1000;

  function compactTagLogSnapshot(provided=null) {
    if (!provided&&!currentFilename) return null;
    try {
      if(!provided)captureState(currentFilename);
      const state = provided||stateByFilename[currentFilename];
      if (!state) return null;

      const structuredMeta = {};
      Object.entries(state.structuredMeta || {}).forEach(([groupId, bundles]) => {
        const compactBundles = {};
        Object.entries(bundles || {}).forEach(([bundleKey, value]) => {
          const children = Array.isArray(value?.children) ? value.children.filter(Boolean) : [];
          if (value?.parent || children.length) compactBundles[bundleKey] = { parent:!!value?.parent, children };
        });
        if (Object.keys(compactBundles).length) structuredMeta[groupId] = compactBundles;
      });

      const checked = {};
      Object.entries(state.checked || {}).forEach(([key, value]) => { if (value) checked[key] = true; });
      const free = {};
      Object.entries(state.free || {}).forEach(([key, value]) => { if (String(value || "").trim()) free[key] = value; });
      const radio = {};
      Object.entries(state.radio || {}).forEach(([key, value]) => { if (String(value || "").trim()) radio[key] = value; });
      const custom = [];
      (state.custom || []).forEach((item, index) => {
        if (!item) return;
        if (item.checked || String(item.tag || "").trim() || String(item.desc || "").trim()) {
          custom.push({ index, checked:!!item.checked, tag:String(item.tag || ""), desc:String(item.desc || "") });
        }
      });
      const flags = {};
      Object.entries(state.interactionMeta?.flags || {}).forEach(([key, value]) => { if (value) flags[key] = true; });

      return {
        v:1,
        tagWeights:state.tagWeights ? {...state.tagWeights} : {},
        pose:String(state.pose || ""),
        accepted:Array.isArray(state.acceptedRecommendationTags) ? [...state.acceptedRecommendationTags] : [],
        blocks:Array.isArray(state.manualAssemblyBlocks) ? [...state.manualAssemblyBlocks] : [],
        counts:{ girls:Number(state.characterCounts?.girls)||0, boys:Number(state.characterCounts?.boys)||0 },

        interaction:{
          mode:String(state.interactionMeta?.mode || state.interactionMode || ""),
          modes:Array.isArray(state.interactionMeta?.modes) ? state.interactionMeta.modes.filter(Boolean) : [],
          flags
        },
        structured:structuredMeta,
        checked,
        free,
        radio,
        arm:state.armVariant ? JSON.parse(JSON.stringify(state.armVariant)) : {},
        custom
      };
    } catch (err) {
      console.warn("로그 스냅샷 생성 실패:", err);
      return null;
    }
  }

  function expandTagLogSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return null;
    const state = defaultState();
    state.pose = String(snapshot.pose || "");
    state.acceptedRecommendationTags = Array.isArray(snapshot.accepted) ? [...snapshot.accepted] : [];
    state.tagWeights = {...(snapshot.tagWeights || {})};
    state.manualAssemblyBlocks = Array.isArray(snapshot.blocks) ? [...snapshot.blocks] : [];
    state.characterCounts = {
      girls:Number(snapshot.counts?.girls)||0,
      boys:Number(snapshot.counts?.boys)||0
    };
    state.interactionMode = String(snapshot.interaction?.mode || "");
    state.interactionMeta = {
      mode:state.interactionMode,
      modes:Array.isArray(snapshot.interaction?.modes) ? [...snapshot.interaction.modes] : (state.interactionMode ? [state.interactionMode] : []),
      flags:{...(snapshot.interaction?.flags || {})}
    };
    state.structuredMeta = JSON.parse(JSON.stringify(snapshot.structured || {}));
    state.checked = {...(snapshot.checked || {})};
    state.free = {...(snapshot.free || {})};
    state.radio = {...(snapshot.radio || {})};
    state.armVariant = JSON.parse(JSON.stringify(snapshot.arm || {}));

    const baseCustom = Array.isArray(state.custom) ? state.custom : [];
    (snapshot.custom || []).forEach((item) => {
      const index = Math.max(0, Number(item?.index) || 0);
      while (baseCustom.length <= index) baseCustom.push({ checked:false, tag:"", desc:"" });
      baseCustom[index] = { checked:!!item?.checked, tag:String(item?.tag || ""), desc:String(item?.desc || "") };
    });
    state.custom = baseCustom;
    return state;
  }

  function makeTagLogChangeEvent(kind, payload, time) {
    const event = { kind, time };
    if (kind === "replace") {
      event.from = payload?.from || "";
      event.to = payload?.to || "";
    } else {
      event.tag = payload?.tag || "";
    }
    return event;
  }

  function canMergeTagLogChange(last, now) {
    if (!last || last.kind !== "change" || last.boundaryTemplates) return false;
    const start = Number(last.time) || now;
    const end = Number(last.endTime || last.time) || start;
    // A group is a true three-minute action window, not an indefinitely extended rolling session.
    return (now - start) <= TAG_LOG_GROUP_WINDOW_MS && (now - end) <= TAG_LOG_GROUP_WINDOW_MS;
  }

  function appendTagLog(kind, payload = {}) {
    if(window.__inpaint?.active)return;
    const key = currentImageLogKey();
    if (!key) return;
    const list = tagChangeLogsByImage[key] || (tagChangeLogsByImage[key] = []);
    const now = Date.now();
    const snapshot = kind === "load_error" ? null : compactTagLogSnapshot(payload.saveSnapshot?.state);
    const {saveOwner,saveSnapshot,...details}=payload;

    if (["add","remove","replace"].includes(kind)) {
      const event = makeTagLogChangeEvent(kind, payload, now);
      const last = list[list.length - 1];
      if (canMergeTagLogChange(last, now)) {
        last.events = Array.isArray(last.events) ? last.events : [];
        last.events.push(event);
        last.endTime = now;
        last.snapshot = snapshot;
      } else {
        list.push({ kind:"change", time:now, endTime:now, events:[event], snapshot });
      }
    } else {
      // Save/generate/rollback are hard boundaries. The next tag edit always starts a new group.
      list.push({ kind, time:now, ...details, snapshot });
    }


    persistTagLogs();
  }

  // Successful manual save/generation creates a hard log boundary.
  // Silent autosave is intentionally omitted, otherwise the 650 ms autosave would split every edit group.
  window.__taggerActivityLog = async (kind, payload = {}) => {
    if (kind === "save" && payload?.auto) return;
    if(payload.saveOwner&&(payload.saveOwner.directory!==WorkingDirectoryPath||payload.saveOwner.path!==getFileRelativePath(imageFiles[currentIndex]))){
      const {saveOwner:owner,saveSnapshot,...details}=payload;
      try{await flushTagLogs();const reply=await TaggerIO.json('/api/templates/tag-logs?'+new URLSearchParams({directory:owner.directory}));const key=(owner.name||owner.directory.split(/[\\/]/).pop())+'::'+owner.path;const rows=reply.logs?.[key]||[];rows.push({kind,time:Date.now(),...details,snapshot:compactTagLogSnapshot(saveSnapshot?.state)});await window.__templates.saveTagLog(owner.directory,owner.path,rows);}
      catch(error){console.warn('태그 저장 기록 실패:',error);window.__templates?.reportError('태그 저장 기록 실패: '+error.message);}return;
    }

    if (["save","generate"].includes(kind) && tagLogTimer) {
      clearTimeout(tagLogTimer);
      tagLogTimer = null;
      flushTagLogDiff();
    }
    if(kind === "generate"){const last=tagChangeLogsByImage[currentImageLogKey()]?.at(-1);if(last)last.boundaryTemplates=true;persistTagLogs();renderTagLogSidebar();return;}
    appendTagLog(kind, payload);
    renderTagLogSidebar();
  };

  function flushTagLogDiff() {
    if(window.__inpaint?.active)return;
    tagLogTimer = null;
    const key = currentImageLogKey();
    if (!key) return;
    const nowSet = currentLogicalTagSet();
    const previous = lastLoggedTagSetByImage.get(key);
    if (!previous) {
      lastLoggedTagSetByImage.set(key, nowSet);
      renderTagLogSidebar();
      return;
    }

    if (suppressAutoSave) {
      lastLoggedTagSetByImage.set(key, nowSet);
      renderTagLogSidebar();
      return;
    }

    const added = [...nowSet].filter((tag) => !previous.has(tag));
    const removed = [...previous].filter((tag) => !nowSet.has(tag));

    if (added.length === 1 && removed.length === 1) {
      appendTagLog("replace", { from: removed[0], to: added[0] });
    } else {
      removed.forEach((tag) => appendTagLog("remove", { tag }));
      added.forEach((tag) => appendTagLog("add", { tag }));
    }

    lastLoggedTagSetByImage.set(key, nowSet);
    renderTagLogSidebar();
  }

  function scheduleTagLogDiff() {
    if(window.__inpaint?.active)return;
    clearTimeout(tagLogTimer);
    tagLogTimer = setTimeout(flushTagLogDiff, 0);
  }

  function formatLogTime(ms) {
    try {
      return new Date(ms).toLocaleTimeString("ko-KR", { hour12:false, hour:"2-digit", minute:"2-digit", second:"2-digit" });
    } catch (_) {
      return "";
    }
  }

  function formatLogTimeRange(entry) {
    const start = formatLogTime(entry?.time);
    const endMs = Number(entry?.endTime || entry?.time || 0);
    const end = formatLogTime(endMs);
    if (!start || !end || start === end) return start;
    return `${start} ~\n${end}`;
  }

  function tagLogEntryMatchesFilter(entry) {
    if (activeTagLogFilter === "all") return true;
    if(activeTagLogFilter === "change")return ["change","add","remove","replace"].includes(entry?.kind);
    if (entry?.kind === "change") {
      return (entry.events || []).some((event) => event?.kind === activeTagLogFilter);
    }
    return entry?.kind === activeTagLogFilter;
  }

  function coalesceLegacyTagLogRows(list) {
    const out = [];
    (list || []).forEach((entry) => {
      if (!["add","remove","replace"].includes(entry?.kind)) {
        out.push(entry);
        return;
      }
      const now = Number(entry.time) || 0;
      const last = out[out.length - 1];
      const canMergeLegacy = !!last && last.kind === "change" && last.legacy === true
        && (now - Number(last.time || now)) <= TAG_LOG_GROUP_WINDOW_MS
        && (now - Number(last.endTime || last.time || now)) <= TAG_LOG_GROUP_WINDOW_MS;
      const event = makeTagLogChangeEvent(entry.kind, entry, now);
      if (canMergeLegacy) {
        last.events.push(event);
        last.endTime = now;
      } else {
        out.push({ kind:"change", time:now, endTime:now, events:[event], legacy:true, snapshot:null });
      }
    });
    return out;
  }

  function appendChangeEventContent(container, event) {
    const item = document.createElement("div");
    item.className = "tag-log-change-item";
    item.dataset.op = event.kind;
    const op = document.createElement("span");
    op.className = "tag-log-change-op";
    op.textContent = event.kind === "add" ? "+" : event.kind === "remove" ? "−" : "↔";
    const tag = document.createElement("span");
    tag.className = "tag-log-change-tag";
    if (event.kind === "replace") {
      tag.textContent = `${displayLogTag(event.from)} → ${displayLogTag(event.to)}`;
    } else {
      tag.textContent = displayLogTag(event.tag);
    }
    item.append(op, tag);
    container.appendChild(item);
  }

  function rollbackToTagLogEntry(entry, between = false) {
    if (!entry?.snapshot) return;
    const state = expandTagLogSnapshot(entry.snapshot);
    if (!state) return;
    const when = formatLogTime(entry.endTime || entry.time);
    const pointLabel = between
      ? `${when || "선택한 시점"} 직후(위 기록 적용 전)`
      : `${when || "선택한 시점"} 직후`;
    if (!confirm(`${pointLabel} 시점의 태그 상태로 롤백할까요?\n현재 선택 상태는 이 로그에 남고, 저장 파일은 직접 저장하기 전까지 덮어쓰지 않습니다.`)) return;

    clearTimeout(tagLogTimer);
    tagLogTimer = null;
    applyState(state);
    if (currentFilename) captureState(currentFilename);
    const key = currentImageLogKey();
    if (key) lastLoggedTagSetByImage.set(key, currentLogicalTagSet());
    scheduleRecommendations();
    appendTagLog("rollback", { sourceTime:Number(entry.endTime || entry.time) || Date.now() });
    renderTagLogSidebar();
  }

  const logPage={key:null,filter:null,limit:50};
  function renderTagLogSidebar() {
    const listEl = document.getElementById("tagLogList");
    const labelEl = document.getElementById("tagLogImageLabel");
    if (!listEl) return;
    const key = currentImageLogKey();
    const file = imageFiles?.[currentIndex] || null;
    if (labelEl) labelEl.textContent = file ? `${getFileRelativePath(file)} · 3분 단위 태그 변경 기록` : "현재 이미지의 태그 변경 기록";
    const sourceRows = key ? (tagChangeLogsByImage[key] || []) : [];
    const rows = coalesceLegacyTagLogRows(sourceRows)
      .filter(tagLogEntryMatchesFilter)
      .slice()
      .reverse();
    const scrollReady=listEl.scrollTop;
    listEl.innerHTML = "";
    if (!rows.length) {
      listEl.innerHTML = '<div class="tag-log-empty">이 필터에 표시할 변경 기록이 없습니다.</div>';
      return;
    }
    if(logPage.key!==key||logPage.filter!==activeTagLogFilter){Object.assign(logPage,{key,filter:activeTagLogFilter,limit:50});}
    rows.slice(0,logPage.limit).forEach((entry, idx) => {
      const checkpoint = document.createElement("div");
      checkpoint.className = "tag-log-checkpoint " + (idx === 0 ? "is-top" : "is-between");
      const whenLabel = formatLogTime(entry.endTime || entry.time);
      const rollback = document.createElement("button");
      rollback.type = "button";
      rollback.className = "tag-log-rollback-btn";
      rollback.textContent = `↶ 이 지점으로 롤백 (${whenLabel} 직후)`;
      rollback.title = entry.snapshot
        ? (idx === 0
          ? `${whenLabel} 기록이 끝난 직후의 태그 상태로 복원합니다.`
          : `아래 기록(${whenLabel})까지는 유지하고, 위 기록은 되돌린 상태로 복원합니다.`)
        : "이전 버전에서 생성된 로그라 태그 상태 스냅샷이 없습니다.";
      rollback.disabled = !entry.snapshot;
      rollback.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        rollbackToTagLogEntry(entry, idx > 0);
      });
      checkpoint.appendChild(rollback);
      listEl.appendChild(checkpoint);

      const row = document.createElement("div");
      row.className = "tag-log-entry";
      row.dataset.kind = entry.kind;

      const time = document.createElement("div");
      time.className = "tag-log-time tag-log-time-range";
      time.textContent = entry.kind === "change" ? formatLogTimeRange(entry) : formatLogTime(entry.time);

      const kind = document.createElement("div");
      kind.className = "tag-log-kind";
      kind.textContent = entry.kind === "change" ? `변경 ${(entry.events || []).length}`
        : entry.kind === "generate" ? "생성"
        : entry.kind === "save" ? "저장"
        : entry.kind === "rollback" ? "롤백"
        : entry.kind === "load_error" ? "읽기 오류"
        : "작업";

      const content = document.createElement("div");
      content.className = "tag-log-text";
      if (entry.kind === "change") {
        const changes = document.createElement("div");
        changes.className = "tag-log-change-list";
        (entry.events || []).forEach((event) => appendChangeEventContent(changes, event));
        changes.classList.add('is-collapsed');
        const more=document.createElement('button');more.type='button';more.className='tag-log-expand';more.textContent='펼치기';more.setAttribute('aria-expanded','false');
        more.onclick=()=>{const expanded=more.getAttribute('aria-expanded')==='true';changes.classList.toggle('is-collapsed',expanded);more.setAttribute('aria-expanded',String(!expanded));more.textContent=expanded?'펼치기':'접기';};
        content.append(changes,more);requestAnimationFrame(()=>{more.hidden=changes.scrollHeight<=changes.clientHeight+1;});
      } else if (entry.kind === "generate") {
        const count = Number(entry.batchCount) || 1;
        const width = Number(entry.width) || 0;
        const height = Number(entry.height) || 0;
        const ids = Array.isArray(entry.promptIds) ? entry.promptIds.filter(Boolean) : [];
        content.textContent = `이미지 생성 명령 · ${count}장${width && height ? ` · ${width}×${height}` : ""}`;
        if (ids.length) content.title = `Prompt ID: ${ids.join(", ")}`;
      } else if (entry.kind === "save") {
        content.textContent = `TXT 저장${entry.path ? ` · ${entry.path}` : ""}${entry.tagCount ? ` · ${entry.tagCount}태그` : ""}`;
      } else if (entry.kind === "load_error") {
        content.textContent = `${entry.path || "TXT"} · ${entry.message || "태그 불러오기 실패"}`;
      } else if (entry.kind === "rollback") {
        content.textContent = `이전 로그 시점(${formatLogTime(entry.sourceTime)})으로 태그 상태 복원`;
      } else {
        content.textContent = "작업 기록";
      }

      row.append(time, kind, content);
      listEl.appendChild(row);
    });
    const countReady=document.createElement('div');countReady.id='tagLogCount';countReady.className='tag-log-count';countReady.textContent=Math.min(logPage.limit,rows.length)+' / '+rows.length+'개 기록';listEl.append(countReady);
    if(logPage.limit<rows.length){const more=document.createElement('button');more.id='tagLogMore';more.type='button';more.textContent='이전 기록 50개 더 불러오기';more.onclick=()=>{logPage.limit+=50;renderTagLogSidebar();};listEl.append(more);}listEl.scrollTop=scrollReady;
  }

  function initializeTagLogUi() {
    const logSidebar = document.getElementById("tagLogSidebar");
    const logButton = document.getElementById("tagLogOpenBtn");
    const originalSetSidebarOpen = setSidebarOpen;
    setSidebarOpen = function setSidebarOpenDependencies(name, open) {
      const sidebarMap = { image:imageSidebar, custom:customTagsSidebar, allcards:allCardsSidebar, log:logSidebar };
      Object.entries(sidebarMap).forEach(([key,el]) => {
        if(!el)return;
        el.classList.toggle("open",!!open && key===name);
      });
      imageSidebarToggle?.classList.toggle("active",!!open && name==="image");
      customTagsOpenBtn?.classList.toggle("active",!!open && name==="custom");
      allCardsOpenBtn?.classList.toggle("active",!!open && name==="allcards");
      logButton?.classList.toggle("active",!!open && name==="log");
      if(open && name==="log")renderTagLogSidebar();
    };
    // Preserve a reference only to avoid aggressive minifiers treating it as unused in future edits.
    void originalSetSidebarOpen;

    logButton?.addEventListener("click", () => {
      const open = !logSidebar?.classList.contains("open");
      setSidebarOpen("log", open);
    });

    document.querySelectorAll("#tagLogFilterBar [data-log-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTagLogFilter = btn.dataset.logFilter || "all";
        document.querySelectorAll("#tagLogFilterBar [data-log-filter]").forEach((other) => other.classList.toggle("active", other === btn));
        renderTagLogSidebar();
      });
    });
  }

  // Existing Enter behavior already adds arbitrary tags; make clearing explicit and immediate.
  function ensureSearchEnterClears(input) {
    if (!input) return;
    input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      setTimeout(() => {
        input.value = "";
        renderRecommendationPanels();
      }, 0);
    });
  }

  loadPersistedTagLogs();
  initializeTagLogUi();
  ensureSearchEnterClears(globalRecommendSearchInput);
  ensureSearchEnterClears(categoryRecommendSearchInput);

  const _renderPrompt = renderPrompt;
  renderPrompt = function renderPromptDependencies() {
    const result = _renderPrompt.apply(this, arguments);
    const forced = applyForcedDependenciesToPromptItems();
    if (forced) {
      renderAutoPromptChips();
      renderPromptOutputText();
      renderAssemblyBoard();
      updateCombinedPrompt();
    }
    scheduleTagLogDiff();
    return result;
  };

  const _loadIndex = loadIndex;
  loadIndex = async function loadIndexDependencies() {
    const result = await _loadIndex.apply(this, arguments);
    const key = currentImageLogKey();
    if (key) lastLoggedTagSetByImage.set(key, currentLogicalTagSet());
    renderTagLogSidebar();
    return result;
  };

  // Re-render once so forced dependency output and the log baseline reflect the current state.
  renderPrompt();
  const initialKey = currentImageLogKey();
  if (initialKey) lastLoggedTagSetByImage.set(initialKey, currentLogicalTagSet());
  renderTagLogSidebar();
})();
