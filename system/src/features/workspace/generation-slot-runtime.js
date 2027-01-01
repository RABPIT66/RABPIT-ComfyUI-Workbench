
(function(){
  if (!window.__taggerCoreReady) return;
  /* ---------- Assembly: body click never deletes; preserve scroll across re-render ---------- */
  recognizedPromptPreview?.addEventListener("click", (ev) => {
    const chip = ev.target.closest?.(".assembly-chip");
    if (!chip || chip.dataset.weightTag) return;
    if (ev.target.closest?.(".assembly-remove,.arm-chip-variant-toggle,button,input,select,textarea")) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, true);

  const assemblyScrollByImage = new Map();
  let assemblyScrollImageKey = String(currentFilename || "__none__");
  const _renderAssemblyBoardGeneration = renderAssemblyBoard;
  renderAssemblyBoard = function renderAssemblyBoardGeneration() {
    const scroller = recognizedPromptPreview;
    const oldKey = assemblyScrollImageKey;
    if (scroller && oldKey) {
      assemblyScrollByImage.set(oldKey, { top:scroller.scrollTop || 0, left:scroller.scrollLeft || 0 });
    }
    const nextKey = String(currentFilename || "__none__");
    const wanted = assemblyScrollByImage.get(nextKey) || { top:0, left:0 };
    const result = _renderAssemblyBoardGeneration.apply(this, arguments);
    assemblyScrollImageKey = nextKey;
    const restore = () => {
      if (!scroller || String(currentFilename || "__none__") !== nextKey) return;
      const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = Math.min(wanted.top, maxTop);
      scroller.scrollLeft = wanted.left;
    };
    restore();
    requestAnimationFrame(restore);
    requestAnimationFrame(() => requestAnimationFrame(restore));
    return result;
  };

  /* ---------- Generation slots ----------
     Each accepted prompt_id gets its own placeholder, AbortController, and polling loop.
     Therefore cancelling C cannot block D; D is polled independently and can complete first. */
  let GenerationSerial = 0;
  let GenerationRequestOrder = 0;
  const MAX_PENDING_GENERATIONS = 24;
  const RESULT_WAIT_LIMIT = 2 * 60 * 60 * 1000;
  function nextGenerationOrder(){
    GenerationRequestOrder=Math.max(GenerationRequestOrder,Number(window.__templates?.maximumOrder?.())||0);
    for(const item of generationPreviewItems){const order=Number(item.requestOrder);if(Number.isFinite(order))GenerationRequestOrder=Math.max(GenerationRequestOrder,order);}
    return ++GenerationRequestOrder;
  }
  // The preview timer measures the current "wait segment".
  // It resets whenever a new image result is received. Completed images
  // keep their own frozen elapsed time.
  let GenerationCycleStartedAt = 0;
  let LastFrozenElapsedMs = 0,LastEstimatedSeconds=null;
  function estimateGeneration(item){if(Number(item?.estimatedSeconds)>0)return Number(item.estimatedSeconds);const ip=!!item?.snapshot?.inpaintMask,info=item?.snapshot?.generationMetadata;if(!ip){const configured=Number(document.getElementById('sizeMultiplier')?.dataset.estimateSeconds);if(configured>0)return configured;}const samples=generationPreviewItems.filter(row=>row.status==='done'&&!!row.snapshot?.inpaintMask===ip&&Number(row.elapsedMs)>0&&Number(row.snapshot?.generationMetadata?.width)>0&&Number(row.snapshot?.generationMetadata?.height)>0).sort((a,b)=>(b.finishedAt||b.startedAt)-(a.finishedAt||a.startedAt));const last=samples[0],old=last?.snapshot?.generationMetadata;return last&&info?.width>0&&info?.height>0?last.elapsedMs/1000*(info.width*info.height)/(old.width*old.height):null;}
  window.__generationEstimate=estimateGeneration;

  function pendingGenerationItems() {
    return generationPreviewItems.filter((item) => item?.status === "pending" && !item.cancelled);
  }

  function failedGenerationItems() {
    return generationPreviewItems.filter((item) => item?.status === "failed");
  }
  function failGeneration(item, message) {
    item.status = "failed";
    item.error = message;
    delete item.controller;
    const expired = new Set(failedGenerationItems().sort(generationCommandNewest).slice(MAX_PENDING_GENERATIONS));
    for(let i=generationPreviewItems.length-1;i>=0;i--)if(expired.has(generationPreviewItems[i]))generationPreviewItems.splice(i,1);
    GenerationCycleStartedAt = Date.now();
    renderGenerationPreview();
  }

  function completedGenerationItems() {
    return generationPreviewItems.filter((item) => !item?.status || item.status === "done");
  }

  function updateComfySendButton() {
    if (!comfyRunBtn) return;
    const pending = pendingGenerationItems().length;
    comfyRunBtn.disabled = !comfyBridgeAvailable;
    comfyRunBtn.classList.toggle('bridge-offline',!comfyBridgeAvailable);
    const isPending = pending > 0;
    comfyRunBtn.classList.toggle("pending", isPending);

    // workbench: the 0.1s elapsed-time repaint must not recreate the spinner node.
    // Recreating it resets the CSS animation and makes the rotation look jerky.
    if(comfyRunBtn.classList.contains('unified-rail-button')){
      if(isPending){
        if(!comfyRunBtn.querySelector('.send-spinner'))comfyRunBtn.innerHTML='<span class="send-spinner" aria-hidden="true"></span><span>생성 중</span>';
      }else if(comfyRunBtn.querySelector('.send-spinner') || !comfyRunBtn.querySelector('svg')){
        comfyRunBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 12 8-12 8z"/></svg><span>생성 실행</span>';
      }
    }else{
      if(isPending){if(!comfyRunBtn.querySelector('.send-spinner'))comfyRunBtn.innerHTML='<span class="send-spinner" aria-hidden="true"></span>';}
      else if(comfyRunBtn.querySelector('.send-spinner') || comfyRunBtn.textContent!=="▶")comfyRunBtn.textContent="▶";
    }

    comfyRunBtn.title = isPending
      ? `생성 ${pending}장 대기 중 · 클릭하면 추가 명령 전송`
      : (comfyBridgeAvailable ? "ComfyUI에서 즉시 실행" : "Python 로컬 브리지가 없어 즉시 실행을 사용할 수 없습니다.");
    comfyRunBtn.setAttribute("aria-label", comfyRunBtn.title);
  }

  function updateGenerationStatus() {
    const pendingItems = pendingGenerationItems();
    const pending = pendingItems.length;
    const failed = failedGenerationItems().length;
    const completed = completedGenerationItems().length;
    if (pending > 0) {
      if (!GenerationCycleStartedAt) {
        GenerationCycleStartedAt = Math.min(...pendingItems.map((item) => Number(item.startedAt) || Date.now()));
      }
      const elapsedSeconds = Math.max(0, Date.now() - GenerationCycleStartedAt) / 1000;
      const estimate=estimateGeneration(pendingItems[0]);LastEstimatedSeconds=estimate;
      const waiting = pendingItems.find(item => item.resultWait)?.resultWait;
      setGenerationPreviewStatus(`${elapsedSeconds.toFixed(1)} s / ${estimate!=null?estimate.toFixed(1)+' s':'—'} · ${waiting || pending+' 개 대기중'}`);
    } else if (completedGenerationItems().some(item => item.id === selectedGenerationPreviewId && item.resultWarnings?.length)) {
      setGenerationPreviewStatus("생성 완료 · 일부 결과 확인 필요", "error");
    } else if (failed > 0) {
      setGenerationPreviewStatus(`일부 실패\n완료 ${completed}장`, "error");
    } else if (LastFrozenElapsedMs > 0 && completed > 0) {
      // Freeze the last completed image's recorded generation time.
      setGenerationPreviewStatus(`${(LastFrozenElapsedMs / 1000).toFixed(1)} s / ${LastEstimatedSeconds!=null?LastEstimatedSeconds.toFixed(1)+' s':'—'} · 0 개 대기중`);
    } else if (completed > 0) {
      setGenerationPreviewStatus(`생성 완료\n${completed}장`);
    } else {
      setGenerationPreviewStatus("대기 중");
    }
    updateComfySendButton();
  }

  function ensureGenerationSelection() {
    if (selectedGenerationPreviewId && generationPreviewItems.some((item) => item.id === selectedGenerationPreviewId)) return;
    selectedGenerationPreviewId = generationPreviewItems[0]?.id || null;
  }

  renderGenerationPreview = function renderGenerationPreviewGeneration() {
    if (!generationPreviewMain || !generationPreviewThumbs) return;
    const visibleItems=window.__workspaceOwnership?.visibleItems(window.__inpaint?.previewKind)||generationPreviewItems.slice().sort(generationCommandNewest);
    if (!visibleItems.length) {
      generationPreviewMain.innerHTML = '<div class="generation-preview-empty">아직 생성된 이미지가 없습니다.<br>좌측 태그를 고른 뒤 사이드바의 이미지 생성 버튼을 눌러주세요.</div>';
      generationPreviewThumbs.innerHTML = "";
      selectedGenerationPreviewId = null;
      updateGenerationStatus();
      return;
    }

    if(!visibleItems.some(item=>item.id===selectedGenerationPreviewId))selectedGenerationPreviewId=visibleItems[0]?.id||null;
    const selected = visibleItems.find((item) => item.id === selectedGenerationPreviewId) || visibleItems[0];
    selectedGenerationPreviewId = selected?.id || null;

    if (selected?.status === "pending") {
      generationPreviewMain.innerHTML = `<div class="main-pending"><span class="main-spinner" aria-hidden="true"></span><div>${escapeHtml(selected.resultWait || "ComfyUI 결과 대기 중")}<br>${escapeHtml(selected.batchLabel || "")}</div></div>`;
    } else if (selected?.status === "failed") {
      generationPreviewMain.innerHTML = `<div class="main-failed"><div>결과 확인 실패</div><div>${escapeHtml(selected.error || "ComfyUI 작업 실패")}</div></div>`;
    } else if (selected?.url) {
      generationPreviewMain.innerHTML = `<img src="${escapeHtml(selected.url)}" alt="Generated preview" />`;
    } else {
      generationPreviewMain.innerHTML = '<div class="generation-preview-empty">이미지 결과가 없습니다.</div>';
    }

    generationPreviewThumbs.innerHTML = visibleItems.map((item) => {
      const active = item.id === selectedGenerationPreviewId ? " active" : "";
      const label = escapeHtml(item.label || (item.status === "pending" ? "생성 대기" : "생성 이미지"));
      if (item.status === "pending") {
        return `<div class="generation-preview-thumb-wrap" data-preview-wrap="${escapeHtml(item.id)}">
          <button type="button" class="generation-preview-thumb pending${active}" data-preview-id="${escapeHtml(item.id)}" title="${label}" aria-label="${label}">
            <span class="thumb-spinner" aria-hidden="true"></span>
            <span class="thumb-state">대기 중</span>
            <span class="thumb-badge">${escapeHtml(item.batchLabel || "")}</span>
          </button>
          <button type="button" class="thumb-cancel" data-cancel-preview-id="${escapeHtml(item.id)}" title="이 이미지 결과 받기 취소" aria-label="이 이미지 결과 받기 취소">×</button>
        </div>`;
      }
      if (item.status === "failed") {
        return `<div class="generation-preview-thumb-wrap" data-preview-wrap="${escapeHtml(item.id)}">
          <button type="button" class="generation-preview-thumb failed${active}" data-preview-id="${escapeHtml(item.id)}" title="${label}" aria-label="${label}">
            <span class="thumb-state">오류</span>
            <span class="thumb-badge">${escapeHtml(item.batchLabel || "")}</span>
          </button>
          <button type="button" class="thumb-cancel" data-cancel-preview-id="${escapeHtml(item.id)}" title="이 항목 닫기" aria-label="이 항목 닫기">×</button>
        </div>`;
      }
      const frozenTime = Number(item.elapsedMs) > 0 ? `${(Number(item.elapsedMs) / 1000).toFixed(1)} s` : "";
      return `<div class="generation-preview-thumb-wrap" data-preview-wrap="${escapeHtml(item.id)}">
        <button type="button" class="generation-preview-thumb${active}" data-preview-id="${escapeHtml(item.id)}" title="${label}${frozenTime ? ` · ${frozenTime}` : ""}" aria-label="${label}">
          <img src="${escapeHtml(item.url || "")}" alt="${label}" />
          <span class="thumb-badge">${escapeHtml(item.batchLabel || "")}</span>
          ${frozenTime ? `<span class="thumb-time">${escapeHtml(frozenTime)}</span>` : ""}
        </button>
        <button type="button" class="thumb-cancel" data-cancel-preview-id="${escapeHtml(item.id)}" title="이 이미지를 미리보기에서 제거" aria-label="이 이미지를 미리보기에서 제거">×</button>
      </div>`;
    }).join("");

    generationPreviewThumbs.querySelectorAll("[data-preview-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedGenerationPreviewId = btn.dataset.previewId || null;
        renderGenerationPreview();
      });
    });
    generationPreviewThumbs.querySelectorAll("[data-cancel-preview-id]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        cancelGenerationSlot(btn.dataset.cancelPreviewId || "");
      });
    });
    updateGenerationStatus();
  };


  function addPendingGenerationSlot(promptId, baseUrl, batchLabel, requestOrder, requestedAt, snapshot) {
    const controller = new AbortController();
    if (!pendingGenerationItems().length || !GenerationCycleStartedAt) {
      GenerationCycleStartedAt = Date.now();
    }
    const item = {
      id:`pending_${Date.now()}_${++GenerationSerial}_${Math.random().toString(36).slice(2)}`,
      promptId,
      snapshot,
      estimatedSeconds:estimateGeneration({snapshot}),
      owner:snapshot?.owner||window.__workspaceOwnership?.currentOwner(),
      requestOrder,
      requestedAt,
      baseUrl,
      batchLabel:String(batchLabel || GenerationSerial),
      label:`ComfyUI ${batchLabel || GenerationSerial}`,
      status:"pending",
      cancelled:false,
      startedAt:Date.now(),
      controller,
      url:"",
      error:""
    };
    generationPreviewItems.push(item);
    trimGenerationItems();
    if (!selectedGenerationPreviewId) selectedGenerationPreviewId = item.id;
    renderGenerationPreview();
    // The accepted-command UI opens the preview independently of result auto-follow.
    pollGenerationSlot(item);
    return item;
  }

  function cancelGenerationSlot(id) {
    const index = generationPreviewItems.findIndex((item) => item.id === id);
    if (index < 0) return;
    const item = generationPreviewItems[index];
    item.cancelled = true;
    try { item.controller?.abort(); } catch (_) {}
    generationPreviewItems.splice(index, 1);
    if (selectedGenerationPreviewId === id) {
      selectedGenerationPreviewId = generationPreviewItems[Math.min(index, generationPreviewItems.length - 1)]?.id || generationPreviewItems[0]?.id || null;
    }
    if (!pendingGenerationItems().length) GenerationCycleStartedAt = 0;
    renderGenerationPreview();
  }

  const clearedPreviewItems=new Set();
  const previewItemKey=item=>(item?.owner?.key||item?.snapshot?.owner?.key||'')+'|'+item?.id;
  window.__generationJobs={cancel:cancelGenerationSlot,isPreviewHidden:item=>clearedPreviewItems.has(previewItemKey(item))};
  function clearGenerationPreview() {
    // Invalidate automatic history restores and cached viewer selections too.
    window.__generationEpoch=(window.__generationEpoch||0)+1;
    window.__templates?.invalidatePreview?.();
    window.__workspaceOwnership?.clearPreview?.();
    window.__libraryLibrary?.clearPreview?.();
    // Clear is preview-only: remove completed images, but never cancel or
    // discard commands that are still being generated. Failed slots are also
    // kept so the user can inspect/close them individually.
    const kind=window.__inpaint?.previewKind;
    const visible=new Set(window.__workspaceOwnership?.visibleItems(kind)||generationPreviewItems);
    for (let i = generationPreviewItems.length - 1; i >= 0; i--) {
      const item = generationPreviewItems[i];
      if ((!item?.status || item.status === "done") && visible.has(item)) {
        clearedPreviewItems.add(previewItemKey(item));
        generationPreviewItems.splice(i, 1);
      }
    }

    if (!generationPreviewItems.some((item) => item.id === selectedGenerationPreviewId)) {
      selectedGenerationPreviewId = generationPreviewItems.find(item=>!window.__workspaceOwnership||window.__workspaceOwnership.isCurrent(item))?.id || null;
    }
    if (!pendingGenerationItems().length) GenerationCycleStartedAt = 0;
    LastFrozenElapsedMs = 0;
    if(kind==='inpaint')window.__inpaint?.clearResult?.();
    else window.__example?.clear?.();
    renderGenerationPreview();
  }

  async function fetchComfyResultGeneration(item) {
    const res = await TaggerIO.fetch(`/api/comfy/result?prompt_id=${encodeURIComponent(item.promptId)}&comfyui_address=${encodeURIComponent(item.baseUrl)}${(item.snapshot?.workflowOutputNodes||[]).map(id=>'&output_node='+encodeURIComponent(id)).join('')}`, {
      cache:"no-store",
      signal:AbortSignal.any([item.controller.signal,AbortSignal.timeout(20000)])
    });
    const raw = await res.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (_) {}
    if (!res.ok || typeof data?.done !== "boolean" || data.ok === false) {
      const detail = data?.error || raw || (res.status + " " + res.statusText);
      const error = new Error(detail);
      error.retryable = res.ok || res.status >= 500 || [408, 429].includes(res.status);
      throw error;
    }
    return data;
  }

  async function sleep(ms, signal) {
    return await new Promise((resolve, reject) => {
      if (signal.aborted) {reject(new DOMException("cancelled", "AbortError"));return;}
      const onAbort = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(new DOMException("cancelled", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal?.addEventListener("abort", onAbort, { once:true });
    });
  }

  function replacePendingWithImages(item, images, warnings) {
    if (item.cancelled) return;
    const index = generationPreviewItems.findIndex((candidate) => candidate.id === item.id);
    if (index < 0) return;
    const valid = (Array.isArray(images) ? images : []).filter((img) => img?.url);
    if (!valid.length) {
      failGeneration(item,"완료 응답에 이미지가 없습니다.");
      return;
    }

    window.__generationEpoch=(window.__generationEpoch||0)+1;
    const finishedAt = Date.now();
    const bridgeElapsedMs = Number(item.serverElapsedMs);
    const elapsedMs = Number.isFinite(bridgeElapsedMs) && bridgeElapsedMs >= 0
      ? bridgeElapsedMs
      : Math.max(0, finishedAt - (Number(item.startedAt) || finishedAt));
    LastFrozenElapsedMs = elapsedMs;
    // The visible timer and each queued slot now measure one image at a time, not time since batch submission.
    GenerationCycleStartedAt = finishedAt;

    const replacements = valid.map((img, idx) => ({
      id: idx === 0 ? item.id : `gen_${Date.now()}_${Math.random().toString(36).slice(2)}_${idx}`,
      owner:item.owner||item.snapshot?.owner,
      snapshot:item.snapshot,
      url:img.url,
      label:img.filename || `generated_${item.batchLabel}_${idx + 1}`,
      batchLabel:item.batchLabel,
      requestOrder:item.requestOrder,
      requestedAt:item.requestedAt,
      outputIndex:idx,
      status:"done",
      startedAt:item.startedAt,
      imageInfoMetadata:{filename:img.filename||"",subfolder:img.subfolder||"",type:img.type||"output",generation_id:img.generation_id||""},
      fileIdentity:img.fileIdentity,
      localPath:img.localPath,
      resultWarnings:Array.isArray(warnings)&&warnings.length ? warnings : undefined,
      baseUrl:item.baseUrl,
      finishedAt,
      elapsedMs
    }));
    // Keep each result in its original command slot, even if later commands finish first.
    generationPreviewItems.splice(index, 1, ...replacements);
    if(userSettings.followGeneration !== false || !selectedGenerationPreviewId) selectedGenerationPreviewId = replacements[0].id;
    if(userSettings.followGeneration!==false)window.__workspaceOwnership?.followResult(replacements[0]);
    trimGenerationItems();
    renderGenerationPreview();
    if(!replacements[0].snapshot?.inpaintMask && userSettings.followGeneration!==false && window.__workspaceOwnership?.isCurrent(replacements[0]) && window.__example && (window.__example.selected!==replacements[0].id || document.getElementById('exampleGeneratedToggle').checked))window.__example.showGenerated(replacements[0].id);
    // Reveal the embedded results without changing the active sidebar.
    if (userSettings.followGeneration !== false && userSettings.comfyAutoOpenOnResult !== false) window.__workspaceCommands?.expandGenerationPreview();
  }

  async function pollGenerationSlot(item) {
    let retryCount = 0;
    const deadline = performance.now() + RESULT_WAIT_LIMIT;
    function showWait(text) {
      if (item.resultWait === text) return;
      item.resultWait = text;
      renderGenerationPreview();
    }
    try {
      while (performance.now() < deadline) {
        if (item.cancelled) return;
        let data;
        try {
          data = await fetchComfyResultGeneration(item);
        } catch (error) {
          if (item.cancelled || error?.name === "AbortError") return;
          if (error.retryable === false) throw error;
          showWait("ComfyUI 결과 조회 재시도 중");
          await sleep(Math.min(5000, 500 * 2 ** Math.min(++retryCount, 4)), item.controller.signal);
          continue;
        }
        if (item.cancelled) return;
        retryCount = 0;
        const reportedElapsedMs = data.elapsed_ms;
        if (Number.isFinite(reportedElapsedMs) && reportedElapsedMs >= 0) item.serverElapsedMs = reportedElapsedMs;
        if (data?.done) {
          replacePendingWithImages(item, data.images || [], data.warnings);
          return;
        }
        if (data?.failed) {
          failGeneration(item,data.error || "ComfyUI 작업 실패");
          return;
        }
        showWait(data.files_pending ? `완료 이미지 파일 ${data.files_pending}장 확인 중` : "");
        await sleep(500*Math.ceil(pendingGenerationItems().length/6), item.controller.signal);
      }
      throw new Error("결과 확인 시간이 초과되었습니다. ComfyUI 대기열과 출력 폴더를 확인하세요.");
    } catch (err) {
      if (item.cancelled || err?.name === "AbortError") return;
      // Network/bridge errors are local to this image slot; other slots keep polling.
      failGeneration(item,err?.message || String(err || "결과 확인 실패"));
    }
  }

  addGenerationPreviewImages = function addGenerationPreviewImagesGeneration(images, meta = {}) {
    // Compatibility path for any old caller: completed images are appended to the same strip.
    if (!Array.isArray(images) || !images.length) return;
    const batchLabel = meta.batchLabel || "1";
    const requestedAt = meta.requestedAt ?? Date.now();
    const requestOrder = meta.requestOrder ?? nextGenerationOrder();
    const prepared = images.map((img, idx) => ({
      id:`gen_${Date.now()}_${Math.random().toString(36).slice(2)}_${idx}`,
      url:img.url,
      label:img.filename || `generated_${batchLabel}_${idx + 1}`,
      batchLabel:String(batchLabel),
      requestOrder,
      requestedAt,
      outputIndex:idx,
      status:"done"
    })).filter((item) => item.url);
    if (!prepared.length) return;
    generationPreviewItems.push(...prepared);
    selectedGenerationPreviewId = prepared[0].id;
    trimGenerationItems();
    renderGenerationPreview();
    if (userSettings.followGeneration !== false && userSettings.comfyAutoOpenOnResult !== false) window.__workspaceCommands?.expandGenerationPreview();
  };

  // Old global running state is no longer authoritative: pending image slots are.
  setGenerationButtonsRunning = function setGenerationButtonsRunningGeneration() {
    comfyGenerationRunning = pendingGenerationItems().length > 0;
    updateComfySendButton();
  };

  const generationRetryStore = "tagger.recent-generation-keys";
  const fingerprintStore = "tagger.recent-generation-fingerprints";
  function loadRecentKeys(storeKey) {
    try {
      const saved = JSON.parse(TaggerStore.getItem(storeKey) || "[]");
      if (Array.isArray(saved)) return new Set(saved.slice(-80).filter(key => typeof key === "string"));
    } catch {}
    return new Set();
  }
  function rememberRecentKey(keys, storeKey, key) {
    keys.delete(key);
    keys.add(key);
    if (keys.size > 80) keys.delete(keys.values().next().value);
    try { TaggerStore.setItem(storeKey, JSON.stringify([...keys])); } catch {}
  }
  const recentGenerationKeys = loadRecentKeys(generationRetryStore);
  const recentFingerprints = loadRecentKeys(fingerprintStore);
  const submittingGenerationKeys = new Map();

  async function generationHash(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function generationFingerprint(workflow, baseUrl, assetHash) {
    const nodes = Object.fromEntries(Object.entries(workflow).map(([id, node]) => [id, [node.class_type, node.inputs]]));
    const ordered = (_, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
    return generationHash(JSON.stringify([baseUrl, assetHash, nodes], ordered));
  }

  function generationRetryKey(profile, workflow, positive, negative) {
    const field = window.__generationQuick?.seedField(profile, workflow);
    const seedInput = field && workflow[field.id]?.inputs[field.key];
    const linked = Array.isArray(seedInput) && seedInput[1] === 0 ? workflow[seedInput[0]] : null;
    const seed = linked?.class_type === "PrimitiveInt" ? linked.inputs.value : seedInput;
    if (!Number.isSafeInteger(seed)) return null;
    if (profile && !profile.bindings.positive?.some(binding => binding.node)) return null;
    const hasNegative = !profile || profile.bindings.negative?.some(binding => binding.node);
    return JSON.stringify([seed, positive, hasNegative ? negative : ""]);
  }

  async function submitGeneration(payload, key, commandKeys) {
    if (key) {
      if (!commandKeys.has(key) && (recentGenerationKeys.has(key) || submittingGenerationKeys.has(key))) {
        window.__topNotice?.warn("같은 프롬프트와 시드로 다시 생성합니다.");
      }
      commandKeys.add(key);
      submittingGenerationKeys.set(key, (submittingGenerationKeys.get(key) || 0) + 1);
    }
    try {
      const res = await TaggerIO.fetch("/api/comfy/run", {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body:JSON.stringify(payload)
      });
      const raw = await res.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch {}
      if (!res.ok || data?.ok === false) {
        const nodeErrors=data?.detail?.node_errors||{};
        const extra=Object.entries(nodeErrors).flatMap(([id,node])=>(node.errors||[]).map(error=>`#${id}: ${error.message||''} ${error.details||''}`)).join('\n');
        const detail = data?.error || data?.message || raw || (res.status + " " + res.statusText);
        throw new Error(detail+(extra?'\n'+extra:''));
      }
      const promptId = (data?.response || data)?.prompt_id;
      if (!promptId) throw new Error("ComfyUI prompt_id를 받지 못했습니다.");
      if (key) rememberRecentKey(recentGenerationKeys, generationRetryStore, key);
      return promptId;
    } finally {
      if (key) {
        const remaining = submittingGenerationKeys.get(key) - 1;
        if (remaining) submittingGenerationKeys.set(key, remaining);
        else submittingGenerationKeys.delete(key);
      }
    }
  }

  runPromptInComfyUI = async function runPromptInComfyUIGeneration(button) {
    // Historical orders must exist before reserving any new command slots.
    await window.__history?.ready;
    if (!window.__inpaint?.active && (currentIndex < 0 || !imageFiles[currentIndex])) {
      window.__topNotice?.warn('새로 만들기로 템플릿을 먼저 만든 뒤 생성하세요.');
      return;
    }
    const promptText = getWorkflowPromptText();
    if (!promptText && !window.__wildcardsSequence?.hasBlocks()) {
      window.__taggerSound?.cue('warning');
      alert("전송할 프롬프트가 없습니다. 태그를 먼저 선택해주세요.");
      return;
    }
    if (!comfyBridgeAvailable) {
      const ok = await checkComfyBridgeAvailability();
      if (!ok) {
        window.__taggerSound?.cue('warning');
        alert("Python 로컬 브리지가 실행 중이 아닙니다.\n즉시 실행 기능만 사용할 수 없습니다.");
        return;
      }
    }

    // 생성 실행 시 현재 템플릿의 태그를 비동기 자동 저장 (전송 지연 없이 분실 방지)
    if (!window.__inpaint?.active && currentIndex >= 0 && imageFiles[currentIndex] && typeof saveCurrentTags === "function") {
      void Promise.resolve(saveCurrentTags({ silent: true, single: true, advance: false })).catch(() => {});
    }

    const baseUrl = sanitizeComfyBaseUrl(userSettings.comfyuiAddress);
    let batchCount = Math.max(1, Math.min(12, Math.round(Number(userSettings.comfyBatchCount) || 1)));
    let inpaint;try{inpaint=await window.__inpaint?.prepareGeneration?.();}catch(error){window.showComfyCommandNotice?.({type:'error',title:'인페인트 입력 확인',lines:[error.message]});return;}
    if(inpaint?.cancelled)return;
    if(inpaint)batchCount=Math.max(1,Math.min(12,Math.trunc(inpaint.batchCount)||1));
    if(window.__templates?.historyBacklogged?.()){
      void window.__templates.flush();
      window.__topNotice?.warn("저장 대기 중인 생성 기록이 많습니다. 저장을 확인한 뒤 다시 요청하세요.");
      return;
    }
    if(pendingGenerationItems().length+batchCount>MAX_PENDING_GENERATIONS){
      window.__topNotice?.warn("생성 결과 대기는 최대 "+MAX_PENDING_GENERATIONS+"건입니다. 작업이 끝난 뒤 다시 요청하세요.");
      return;
    }
    const sizeCfg = inpaint?{width:inpaint.width,height:inpaint.height}:getComfySizeConfig();
    const promptIds = [];
    const commandKeys = new Set();
    const commandSnapshot=window.__workspaceCommands.captureGeneration();
    const commandNegative=inpaint?.negative??window.__negative.negativePrompt();
    const commandRegex=getComfyRegexPattern();

    try {
      if(!inpaint&&window.__i2i?.prepare)await window.__i2i.prepare();
      const workflowProfile=inpaint?.profile||window.__workflow?.capture();
      if(workflowProfile?.specialInput)commandSnapshot.workflowInputs=JSON.parse(JSON.stringify(workflowProfile.specialInput));
      const sequence=window.__workflow?.incrementSequence(workflowProfile,!!inpaint);
      const commandFingerprints=new Set();
      let assetHash=null, allowRecentDuplicate=false, skippedDuplicate=false;
      if(inpaint){commandSnapshot.inpaintMask=true;commandSnapshot.owner=inpaint.owner;}
      if(workflowProfile){commandSnapshot.workflowProfile={id:workflowProfile.id,name:workflowProfile.name,revision:workflowProfile.revision};commandSnapshot.workflowOutputNodes=(workflowProfile.bindings.output||[]).filter(b=>b.node).map(b=>b.node);}
      const previewOptions = await window.__livePreview?.requestOptions(baseUrl);
      const specialPayload = workflowProfile ? (window.__specialWorkflow?.payload(workflowProfile) || {}) : {};
      const i2iPayload = workflowProfile && !inpaint ? (window.__i2i?.payload(workflowProfile) || {}) : {};
      const queuedJobs = [];
      for (let i = 0; i < batchCount; i++) {
        const wildcardPlan=window.__wildcardsSequence?.prepare(commandSnapshot.prompt,commandNegative)??null;
        const resolvedPrompt=window.__recommendation?.groupText(wildcardPlan?.prompt??commandSnapshot.prompt)??(wildcardPlan?.prompt??commandSnapshot.prompt),resolvedNegative=wildcardPlan?.negativePrompt??commandNegative;
        const workflow = workflowProfile?window.__workflow.build(workflowProfile,resolvedPrompt,resolvedNegative,i,(sequence?.offset??0)+i):buildComfyApiWorkflow();
        const generationSnapshot=JSON.parse(JSON.stringify(commandSnapshot));
        if(wildcardPlan){generationSnapshot.prompt=resolvedPrompt;generationSnapshot.negativePrompt=resolvedNegative;generationSnapshot.wildcardsSequence=wildcardPlan.selections;generationSnapshot.tags=parseTagText(resolvedPrompt).map(raw=>{const decoded=window.__tagWeights.decode(raw);return {tag:decoded.tag,weight:decoded.weight,grouped:decoded.tag.includes(',')&&parseTagText(decoded.tag).length>1,raw};});}
        if(window.__generationInfo)generationSnapshot.generationMetadata=window.__generationInfo.capture(workflowProfile,workflow);
        if(!workflowProfile){setApiWorkflowPrompt(workflow,resolvedPrompt,commandRegex);workflow["5"].inputs.text=resolvedNegative;}
        const key = generationRetryKey(workflowProfile, workflow, resolvedPrompt, resolvedNegative);
        let fingerprint=null;
        if(key&&crypto.subtle){
          if(inpaint&&!assetHash){
            const {image,mask,image_node,mask_node,save_beside_source}=inpaint.assets;
            assetHash=[await generationHash(image),await generationHash(mask),image_node,mask_node,save_beside_source];
          }
          fingerprint=await generationFingerprint(workflow,baseUrl,assetHash);
          if(commandFingerprints.has(fingerprint)){skippedDuplicate=true;continue;}
          if(recentFingerprints.has(fingerprint)&&!allowRecentDuplicate){
            if(!window.confirm("같은 시드와 설정으로 이미 요청한 생성입니다.\n이 생성 명령에서 동일한 요청을 다시 보낼까요?")){
              window.__topNotice?.warn("동일한 생성 요청을 보내지 않았습니다.");
              break;
            }
            allowRecentDuplicate=true;
          }
          commandFingerprints.add(fingerprint);
        }
        queuedJobs.push({
          index: i,
          workflow,
          generationSnapshot,
          wildcardPlan,
          key,
          fingerprint,
          requestOrder: nextGenerationOrder(),
          requestedAt: Date.now(),
          payload: {
            comfyui_address: baseUrl,
            workflow,
            ...(inpaint ? { inpaint_assets: inpaint.assets } : {}),
            ...specialPayload,
            ...i2iPayload,
            ...previewOptions
          }
        });
      }
      // Submit jobs in strict order before starting result polling so ComfyUI queue order matches preview order.
      const submittedIds = [];
      for (const job of queuedJobs) {
        submittedIds.push(await submitGeneration(job.payload, job.key, commandKeys));
      }
      for (let j = 0; j < queuedJobs.length; j++) {
        const job = queuedJobs[j];
        const promptId = submittedIds[j];
        promptIds.push(promptId);
        sequence?.commit();
        if(job.fingerprint){
          rememberRecentKey(recentFingerprints,fingerprintStore,job.fingerprint);
        }
        window.__generationQuick?.record(workflowProfile,job.workflow,!!inpaint);
        job.wildcardPlan?.commit();
        const acceptedSlot=addPendingGenerationSlot(promptId, baseUrl, `${job.index + 1}`, job.requestOrder, job.requestedAt, job.generationSnapshot);
        if(j===0){window.__workspaceCommands.acceptGeneration(job.generationSnapshot);window.__tagMotion?.generation(button||comfyRunBtn,{batchCount,...sizeCfg,slotId:acceptedSlot.id});}
      }

      if(skippedDuplicate)window.__topNotice?.warn("한 번의 생성 명령에 포함된 동일 요청을 건너뛰었습니다.");
      if(promptIds.length)window.__taggerActivityLog?.("generate", {
        batchCount:promptIds.length,
        width:sizeCfg.width,
        height:sizeCfg.height,
        promptIds:[...promptIds]
      });


      updateGenerationStatus();
    } catch (err) {
      console.error("ComfyUI 명령 전송 실패:", err);
      setGenerationPreviewStatus("명령 전송 실패", "error");
      window.showComfyCommandNotice?.({
        type: "error",
        title: "ComfyUI 명령 전송 실패",
        lines: [err?.message || String(err)]
      });
      // Existing accepted slots keep running even if a later submission failed.
      await checkComfyBridgeAvailability();
    }
  };

  const _setComfyBridgeAvailability = setComfyBridgeAvailability;
  setComfyBridgeAvailability = function setComfyBridgeAvailabilityGeneration() {
    const result = _setComfyBridgeAvailability.apply(this, arguments);
    updateComfySendButton();
    return result;
  };

  setInterval(() => {
    // UI-only repaint at 0.1 s. Server polling remains 0.5 s inside pollGenerationSlot().
    if (pendingGenerationItems().length > 0) updateGenerationStatus();
  }, 100);

  document.getElementById("generationPreviewClearBtn")?.addEventListener("click", clearGenerationPreview);

  renderGenerationPreview();
})();
