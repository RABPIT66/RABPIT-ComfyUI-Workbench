/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function getComfyRegexPattern() {
      return userSettings.promptOutputStyle === "structured"
        ? "\\[P\\]\\s*([^\\r\\n]+)"
        : "([\\s\\S]+)";
    }

function getWorkflowPromptText() {
      return String(getPromptOutputText() || "").trim();
    }

function getComfySizeConfig() {
      const preset = String(userSettings.comfySizePreset || "1024x1024");
      let width = 1024;
      let height = 1024;
      let resolvedPreset = preset;

      if (preset === "auto") {
        const sourceW = Number(previewImg?.naturalWidth || 0);
        const sourceH = Number(previewImg?.naturalHeight || 0);
        const ratio = sourceW > 0 && sourceH > 0 ? sourceW / sourceH : 1;
        if (ratio >= 1.10) {
          width = 1216; height = 832; resolvedPreset = "1216x832";
        } else if (ratio <= (1 / 1.10)) {
          width = 832; height = 1216; resolvedPreset = "832x1216";
        } else {
          width = 1024; height = 1024; resolvedPreset = "1024x1024";
        }
      } else if (/^\d+x\d+$/i.test(preset)) {
        const [w, h] = preset.toLowerCase().split("x").map((v) => Number(v));
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
          width = w;
          height = h;
        }
      }

      const scale = [50, 75, 100].includes(Number(userSettings.comfySizeScale)) ? Number(userSettings.comfySizeScale) : 100;
      const applyScale = (value) => Math.max(64, Math.round((value * scale / 100) / 8) * 8);
      return {
        width: applyScale(width),
        height: applyScale(height),
        scale,
        preset,
        resolvedPreset,
        sourceWidth: Number(previewImg?.naturalWidth || 0),
        sourceHeight: Number(previewImg?.naturalHeight || 0),
      };
    }

function getComfyGenerationConfig() {
      const seedCfg = getComfySeedConfig();
      const sizeCfg = getComfySizeConfig();
      const steps = Math.max(1, Math.round(Number(userSettings.comfySteps) || 12));
      const cfg = Math.max(0, Number(userSettings.comfyCfg) || 1.2);
      const diffusionModel = String(userSettings.comfyDiffusionModel || "").trim() || COMFY_WORKFLOW_DEFAULTS.diffusionModel;
      const clipName = String(userSettings.comfyClipName || "").trim() || COMFY_WORKFLOW_DEFAULTS.clipName;
      const vaeName = String(userSettings.comfyVaeName || "").trim() || COMFY_WORKFLOW_DEFAULTS.vaeName;
      const savePath = String(userSettings.comfySavePath || "").trim() || COMFY_WORKFLOW_DEFAULTS.savePath;
      const loras = [];
      for (let i = 1; i <= 6; i++) {
        const active = !!userSettings[`comfyLora${i}Active`];
        const name = String(userSettings[`comfyLora${i}Name`] || "").trim();
        const rawWeight = Number(userSettings[`comfyLora${i}Weight`]);
        const weight = Number.isFinite(rawWeight) ? rawWeight : 1;
        if (active && name) loras.push({ slot:i, name, weight });
      }
      return { ...seedCfg, ...sizeCfg, steps, cfg, diffusionModel, clipName, vaeName, savePath, loras };
    }

function setApiWorkflowPrompt(workflow, promptText, regexPattern) {
      if (!workflow || typeof workflow !== "object") return workflow;
      if (workflow["11"]?.inputs) workflow["11"].inputs.text = promptText || "";
      if (workflow["12"]?.inputs) workflow["12"].inputs.regex_pattern = regexPattern;
      return workflow;
    }

function applyComfyApiGenerationConfig(workflow, config) {
      if (!workflow || typeof workflow !== "object") return workflow;
      if (workflow["2"]?.inputs) workflow["2"].inputs.unet_name = config.diffusionModel;
      if (workflow["3"]?.inputs) workflow["3"].inputs.clip_name = config.clipName;
      if (workflow["1"]?.inputs) workflow["1"].inputs.vae_name = config.vaeName;
      if (workflow["9"]?.inputs) workflow["9"].inputs.filename_prefix = config.savePath;
      if (workflow["6"]?.inputs) {
        workflow["6"].inputs.seed = config.seed;
        workflow["6"].inputs.steps = config.steps;
        workflow["6"].inputs.cfg = config.cfg;
        workflow["6"].inputs.control_after_generate = config.controlAfterGenerate;
      }
      if (workflow["7"]?.inputs) {
        workflow["7"].inputs.width = config.width;
        workflow["7"].inputs.height = config.height;
      }

      const loraNodeIds = [10, 13, 14, 15, 16, 17];
      loraNodeIds.forEach((id) => delete workflow[String(id)]);
      let modelRef = ["2", 0];
      (config.loras || []).forEach((lora) => {
        const id = String(loraNodeIds[Math.max(0, Math.min(5, lora.slot - 1))]);
        workflow[id] = {
          inputs: {
            lora_name: lora.name,
            strength_model: lora.weight,
            model: modelRef,
          },
          class_type: "LoraLoaderModelOnly",
          _meta: { title: `LoRA ${lora.slot}` },
        };
        modelRef = [id, 0];
      });
      if (workflow["6"]?.inputs) workflow["6"].inputs.model = modelRef;
      return workflow;
    }

function setUiWorkflowPrompt(workflow, promptText, regexPattern) {
      if (!workflow || !Array.isArray(workflow.nodes)) return workflow;
      const findNode = (id, type) => workflow.nodes.find((node) => node && (node.id === id || node.type === type));
      const promptNode = findNode(11, "Text Multiline");
      const regexNode = findNode(12, "RegexExtract");
      if (promptNode) {
        if (Array.isArray(promptNode.widgets_values)) promptNode.widgets_values[0] = promptText || "";
        if (promptNode.widgets_values_named && typeof promptNode.widgets_values_named === "object") promptNode.widgets_values_named.text = promptText || "";
      }
      if (regexNode) {
        if (Array.isArray(regexNode.widgets_values)) {
          if (regexNode.widgets_values.length > 0) regexNode.widgets_values[0] = "";
          if (regexNode.widgets_values.length > 1) regexNode.widgets_values[1] = regexPattern;
        }
        if (regexNode.widgets_values_named && typeof regexNode.widgets_values_named === "object") {
          regexNode.widgets_values_named.string = "";
          regexNode.widgets_values_named.regex_pattern = regexPattern;
        }
      }
      return workflow;
    }

function applyComfyUiGenerationConfig(workflow, config) {
      if (!workflow || !Array.isArray(workflow.nodes)) return workflow;
      const findNode = (id, type) => workflow.nodes.find((node) => node && (node.id === id || node.type === type));
      const latentNode = findNode(7, "EmptyLatentImage");
      const samplerNode = findNode(6, "KSampler");
      const unetNode = findNode(2, "UNETLoader");
      const clipNode = findNode(3, "CLIPLoader");
      const vaeNode = findNode(1, "VAELoader");
      const saveNode = findNode(9, "SaveImage");
      const originalLoraNode = findNode(10, "LoraLoaderModelOnly");

      const setWidgetName = (node, index, key, value) => {
        if (!node) return;
        if (Array.isArray(node.widgets_values) && node.widgets_values.length > index) node.widgets_values[index] = value;
        if (node.widgets_values_named && typeof node.widgets_values_named === "object") node.widgets_values_named[key] = value;
      };
      setWidgetName(unetNode, 0, "unet_name", config.diffusionModel);
      setWidgetName(clipNode, 0, "clip_name", config.clipName);
      setWidgetName(vaeNode, 0, "vae_name", config.vaeName);
      setWidgetName(saveNode, 0, "filename_prefix", config.savePath);

      if (latentNode) {
        if (Array.isArray(latentNode.widgets_values)) {
          latentNode.widgets_values[0] = config.width;
          latentNode.widgets_values[1] = config.height;
        }
        if (latentNode.widgets_values_named && typeof latentNode.widgets_values_named === "object") {
          latentNode.widgets_values_named.width = config.width;
          latentNode.widgets_values_named.height = config.height;
        }
      }
      if (samplerNode) {
        if (Array.isArray(samplerNode.widgets_values)) {
          samplerNode.widgets_values[0] = config.seed;
          if (samplerNode.widgets_values.length > 1) samplerNode.widgets_values[1] = config.controlAfterGenerate;
          if (samplerNode.widgets_values.length > 2) samplerNode.widgets_values[2] = config.steps;
          if (samplerNode.widgets_values.length > 3) samplerNode.widgets_values[3] = config.cfg;
        }
        if (samplerNode.widgets_values_named && typeof samplerNode.widgets_values_named === "object") {
          samplerNode.widgets_values_named.seed = config.seed;
          samplerNode.widgets_values_named.control_after_generate = config.controlAfterGenerate;
          samplerNode.widgets_values_named.steps = config.steps;
          samplerNode.widgets_values_named.cfg = config.cfg;
        }
      }

      const loraNodeIds = [10, 13, 14, 15, 16, 17];
      const loraIdSet = new Set(loraNodeIds);
      workflow.nodes = workflow.nodes.filter((node) => !loraIdSet.has(node?.id));
      workflow.links = (workflow.links || []).filter((link) => {
        if (!Array.isArray(link) || link.length < 5) return true;
        const origin = link[1], target = link[3], targetSlot = link[4];
        if (loraIdSet.has(origin) || loraIdSet.has(target)) return false;
        if (target === 6 && targetSlot === 0) return false;
        return true;
      });

      if (unetNode?.outputs?.[0]) unetNode.outputs[0].links = [];
      if (samplerNode?.inputs?.[0]) samplerNode.inputs[0].link = null;

      let nextLinkId = Math.max(Number(workflow.last_link_id) || 0, ...workflow.links.map((link) => Number(link?.[0]) || 0)) + 1;
      let previousNode = unetNode;
      let previousNodeId = 2;
      const activeLoras = config.loras || [];

      activeLoras.forEach((lora, activeIndex) => {
        const nodeId = loraNodeIds[Math.max(0, Math.min(5, lora.slot - 1))];
        const node = originalLoraNode ? deepCloneJson(originalLoraNode) : {
          type:"LoraLoaderModelOnly", size:[210,82], flags:{}, inputs:[], outputs:[{name:"MODEL",type:"MODEL",links:[]}], properties:{"Node name for S&R":"LoraLoaderModelOnly"}, widgets_values:["",1], widgets_values_named:{}
        };
        node.id = nodeId;
        node.type = "LoraLoaderModelOnly";
        node.title = `LoRA ${lora.slot}`;
        node.pos = [-150 + activeIndex * 225, 470 + (activeIndex % 2) * 105];
        node.order = 5 + activeIndex;
        node.inputs = [{ name:"model", type:"MODEL", link:null }];
        node.outputs = [{ name:"MODEL", type:"MODEL", links:[] }];
        node.widgets_values = [lora.name, lora.weight];
        node.widgets_values_named = { lora_name:lora.name, strength_model:lora.weight };

        const linkId = nextLinkId++;
        workflow.links.push([linkId, previousNodeId, 0, nodeId, 0, "MODEL"]);
        node.inputs[0].link = linkId;
        if (previousNode?.outputs?.[0]) {
          if (!Array.isArray(previousNode.outputs[0].links)) previousNode.outputs[0].links = [];
          previousNode.outputs[0].links.push(linkId);
        }
        workflow.nodes.push(node);
        previousNode = node;
        previousNodeId = nodeId;
      });

      if (samplerNode) {
        const linkId = nextLinkId++;
        workflow.links.push([linkId, previousNodeId, 0, 6, 0, "MODEL"]);
        if (samplerNode.inputs?.[0]) samplerNode.inputs[0].link = linkId;
        if (previousNode?.outputs?.[0]) {
          if (!Array.isArray(previousNode.outputs[0].links)) previousNode.outputs[0].links = [];
          previousNode.outputs[0].links.push(linkId);
        }
      }
      workflow.last_node_id = Math.max(Number(workflow.last_node_id) || 0, ...workflow.nodes.map((node) => Number(node?.id) || 0));
      workflow.last_link_id = Math.max(Number(workflow.last_link_id) || 0, nextLinkId - 1);
      return workflow;
    }

function buildComfyApiWorkflow() {
      const promptText = getWorkflowPromptText();
      const regexPattern = getComfyRegexPattern();
      const workflow = deepCloneJson(COMFY_API_WORKFLOW_TEMPLATE);
      const config = getComfyGenerationConfig();
      setApiWorkflowPrompt(workflow, promptText, regexPattern);
      return applyComfyApiGenerationConfig(workflow, config);
    }

function buildComfyUiWorkflow() {
      const promptText = getWorkflowPromptText();
      const regexPattern = getComfyRegexPattern();
      const workflow = deepCloneJson(COMFY_UI_WORKFLOW_TEMPLATE);
      const config = getComfyGenerationConfig();
      setUiWorkflowPrompt(workflow, promptText, regexPattern);
      return applyComfyUiGenerationConfig(workflow, config);
    }

function sanitizeComfyBaseUrl(value) {
      const raw = String(value || DEFAULT_USER_SETTINGS.comfyuiAddress || "").trim();
      return raw.replace(/\/+$/, "") || DEFAULT_USER_SETTINGS.comfyuiAddress;
    }

function setComfyBridgeAvailability(available, detail = "") {
      comfyBridgeAvailable = !!available;
      comfyRunBtn?.classList.toggle('bridge-offline',!comfyBridgeAvailable);
      if (comfyRunBtn) {
        comfyRunBtn.disabled = !comfyBridgeAvailable;
        comfyRunBtn.title = comfyBridgeAvailable
          ? "ComfyUI에서 즉시 실행"
          : "Python 로컬 브리지가 없어 즉시 실행을 사용할 수 없습니다.";
      }
      if (comfyBridgeStatus) {
        comfyBridgeStatus.classList.toggle("ok", comfyBridgeAvailable);
        comfyBridgeStatus.classList.toggle("off", !comfyBridgeAvailable);
        comfyBridgeStatus.textContent = comfyBridgeAvailable
          ? "Python 브리지 연결됨 · 즉시 실행 사용 가능"
          : (detail || "Python 브리지 없음 · 즉시 실행만 비활성화");
      }
    }

function trimGenerationItems() {
      window.__templates?.recordAll(generationPreviewItems);
      const groups=new Map();for(const item of generationPreviewItems){if(item.status&&item.status!=="done")continue;const key=item.owner?.key||item.snapshot?.owner?.key||"legacy";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
      const expired=new Set();for(const items of groups.values())items.filter(item=>!item.historyTemplates).sort(generationCommandNewest).slice(GENERATION_IMAGE_LIMIT).forEach(item=>expired.add(item));for(let i=generationPreviewItems.length-1;i>=0;i--)if(expired.has(generationPreviewItems[i]))generationPreviewItems.splice(i,1);
    }

function setGenerationButtonsRunning(running) {
      comfyGenerationRunning = !!running;
      [imageGenRailBtn, comfyRunBtn].forEach((btn) => {
        if (!btn) return;
        btn.disabled = running ? true : !comfyBridgeAvailable;
      });
      if (imageGenRailBtn) {
        imageGenRailBtn.classList.toggle("is-running", !!running);
        const icon = imageGenRailBtn.querySelector(".rail-icon");
        if (icon && !running) icon.textContent = "🖼";
      }
      if (comfyRunBtn) comfyRunBtn.textContent = running ? "…" : "▶";
    }

function setGenerationPreviewStatus(text, tone = "") {
      if (!generationPreviewStatus) return;
      generationPreviewStatus.textContent = String(text || "대기 중");
      generationPreviewStatus.classList.toggle("error", tone === "error");
    }

function renderGenerationPreview() {
      if (!generationPreviewMain || !generationPreviewThumbs) return;
      if (!generationPreviewItems.length) {
        generationPreviewMain.innerHTML = '<div class="generation-preview-empty">아직 생성된 이미지가 없습니다.<br>좌측 태그를 고른 뒤 사이드바의 이미지 생성 버튼을 눌러주세요.</div>';
        generationPreviewThumbs.innerHTML = "";
        return;
      }
      const selected = generationPreviewItems.find((item) => item.id === selectedGenerationPreviewId) || generationPreviewItems[0];
      selectedGenerationPreviewId = selected?.id || null;
      generationPreviewMain.innerHTML = selected ? `<img src="${escapeHtml(selected.url)}" alt="Generated preview" />` : "";
      generationPreviewThumbs.innerHTML = generationPreviewItems.map((item) => `
        <button type="button" class="generation-preview-thumb${item.id === selectedGenerationPreviewId ? ' active' : ''}" data-preview-id="${escapeHtml(item.id)}" title="${escapeHtml(item.label || '생성 이미지')}" aria-label="${escapeHtml(item.label || '생성 이미지')}" >
          <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.label || 'generated')}" />
          <span class="thumb-badge">${escapeHtml(item.batchLabel || '')}</span>
        </button>`).join("");
      generationPreviewThumbs.querySelectorAll("[data-preview-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedGenerationPreviewId = btn.dataset.previewId || null;
          renderGenerationPreview();
        });
      });
    }

function addGenerationPreviewImages(images, meta = {}) {
      if (!Array.isArray(images) || !images.length) return;
      const batchLabel = meta.batchLabel || "1";
      const prepared = images.map((img, idx) => ({
        id: `gen_${Date.now()}_${Math.random().toString(36).slice(2)}_${idx}`,
        url: img.url,
        label: img.filename || `generated_${batchLabel}_${idx+1}`,
        batchLabel: `${batchLabel}`,
      })).filter((item) => item.url);
      if (!prepared.length) return;
      generationPreviewItems.push(...prepared);
      if(userSettings.followGeneration!==false || !selectedGenerationPreviewId)selectedGenerationPreviewId = prepared[0].id;
      trimGenerationItems();
      renderGenerationPreview();
      if (userSettings.followGeneration !== false && userSettings.comfyAutoOpenOnResult !== false) window.__workspaceCommands?.expandGenerationPreview();
    }

async function fetchComfyResult(promptId, baseUrl) {
      const res = await TaggerIO.fetch(`/api/comfy/result?prompt_id=${encodeURIComponent(promptId)}&comfyui_address=${encodeURIComponent(baseUrl)}`, { cache:"no-store" });
      const raw = await res.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (err) {}
      if (!res.ok || data?.ok === false) {
        const detail = data?.error || raw || (res.status + " " + res.statusText);
        throw new Error(detail);
      }
      return data;
    }

async function waitForComfyPromptResult(promptId, baseUrl, batchIndex, batchTotal) {
      const maxTries = 360;
      for (let attempt = 0; attempt < maxTries; attempt++) {
        const data = await fetchComfyResult(promptId, baseUrl);
        const suffix = batchTotal > 1 ? ` (${batchIndex}/${batchTotal})` : "";
        if (data?.done) {
          setGenerationPreviewStatus(`생성 완료${suffix}\n이미지 ${data.images?.length || 0}장`);
          return data;
        }
        if (data?.failed) {
          throw new Error(data.error || `ComfyUI 작업 실패${suffix}`);
        }
        setGenerationPreviewStatus(`생성 중${suffix}\n${attempt + 1}회 확인`);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      throw new Error("ComfyUI 결과 대기 시간이 초과되었습니다.");
    }

async function checkComfyBridgeAvailability() {
      if (IS_STANDALONE_HTML) {
        setComfyBridgeAvailability(false, "Python 없이 직접 실행 중 · 즉시 실행만 비활성화");
        return false;
      }
      if (comfyBridgeCheckPromise) return comfyBridgeCheckPromise;
      comfyBridgeCheckPromise = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1400);
        try {
          const res = await TaggerIO.fetch("/api/bridge/status", { cache:"no-store", signal:controller.signal });
          if (!res.ok) throw new Error("bridge status " + res.status);
          const data = await res.json();
          const ok = !!data?.available;
          setComfyBridgeAvailability(ok, ok ? "" : "Python 브리지 응답 없음 · 즉시 실행만 비활성화");
          return ok;
        } catch (err) {
          setComfyBridgeAvailability(false, "Python 브리지 없음 · 즉시 실행만 비활성화");
          return false;
        } finally {
          clearTimeout(timer);
          comfyBridgeCheckPromise = null;
        }
      })();
      return comfyBridgeCheckPromise;
    }

async function runPromptInComfyUI(button) {
      const promptText = getWorkflowPromptText();
      if (!promptText) {
        alert("전송할 프롬프트가 없습니다. 태그를 먼저 선택해주세요.");
        return;
      }
      if (!comfyBridgeAvailable) {
        const ok = await checkComfyBridgeAvailability();
        if (!ok) {
          alert("Python 로컬 브리지가 실행 중이 아닙니다.\n즉시 실행 기능만 사용할 수 없으며, 나머지 기능과 워크플로 내보내기는 정상적으로 사용할 수 있습니다.");
          return;
        }
      }
      if (comfyGenerationRunning) return;

      const baseUrl = sanitizeComfyBaseUrl(userSettings.comfyuiAddress);
      const batchCount = Math.max(1, Math.min(12, Math.round(Number(userSettings.comfyBatchCount) || 1)));
      const sizeCfg = getComfySizeConfig();
      const sentPromptIds = [];
      setGenerationButtonsRunning(true);
      setGenerationPreviewStatus(batchCount > 1 ? `명령 전송 중\n0 / ${batchCount}` : "명령 전송 중");

      try {
        // First enqueue every requested generation command.
        for (let i = 0; i < batchCount; i++) {
          const workflow = buildComfyApiWorkflow();
          setGenerationPreviewStatus(batchCount > 1 ? `명령 전송 중\n${i + 1} / ${batchCount}` : "명령 전송 중");
          const res = await TaggerIO.fetch("/api/comfy/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ comfyui_address: baseUrl, workflow })
          });
          const raw = await res.text();
          let data = null;
          try { data = raw ? JSON.parse(raw) : null; } catch (err) {}
          if (!res.ok || data?.ok === false) {
            const detail = data?.error || data?.message || raw || (res.status + " " + res.statusText);
            throw new Error(detail);
          }
          const comfyData = data?.response || data;
          const promptId = comfyData?.prompt_id;
          if (!promptId) throw new Error("ComfyUI prompt_id를 받지 못했습니다.");
          sentPromptIds.push(promptId);
        }

        const idText = sentPromptIds.map((id, idx) => `${idx + 1}. ${id}`).join("\n");
        window.__taggerActivityLog?.("generate", {
          batchCount,
          width: sizeCfg.width,
          height: sizeCfg.height,
          promptIds: [...sentPromptIds]
        });
        alert(`프롬프트 전송 완료.\nID:\n${idText}\n\n장수: ${batchCount}장\n이미지 크기: ${sizeCfg.width} x ${sizeCfg.height}`);

        // Keep the loading state while ComfyUI actually processes the queued jobs.
        setGenerationPreviewStatus(batchCount > 1 ? `생성 중\n0 / ${batchCount}` : "생성 중");
        let completed = 0;
        for (let i = 0; i < sentPromptIds.length; i++) {
          const result = await waitForComfyPromptResult(sentPromptIds[i], baseUrl, i + 1, batchCount);
          completed += 1;
          if (Array.isArray(result?.images) && result.images.length) {
            addGenerationPreviewImages(result.images, { batchLabel: `${i + 1}` });
          }
          setGenerationPreviewStatus(batchCount > 1 ? `생성 완료\n${completed} / ${batchCount}` : "생성 완료");
        }
      } catch (err) {
        console.error("ComfyUI 생성 실패:", err);
        const bridgeStillUp = await checkComfyBridgeAvailability();
        setGenerationPreviewStatus("생성 실패", "error");
        alert("ComfyUI 생성에 실패했습니다.\n주소: " + baseUrl + "\n오류: " + (err?.message || err)
          + (bridgeStillUp ? "" : "\n\nPython 브리지 연결도 끊어졌습니다."));
      } finally {
        setGenerationButtonsRunning(false);
      }
    }

function exportWorkflowJson() {

      const promptText = getWorkflowPromptText();
      if (!promptText) {
        alert("내보낼 프롬프트가 없습니다. 태그를 먼저 선택해주세요.");
        return;
      }
      const workflow = buildComfyUiWorkflow();
      const content = JSON.stringify(workflow, null, 2);
      const filename = getPromptOutputBaseName() + "_workflow.json";
      triggerDownload(filename, content, "application/json;charset=utf-8");
    }

function setComfySettingsOpen(open) {
      if (!comfySettingsBackdrop) return;
      comfySettingsBackdrop.hidden = !open;
      if (open) {
        if (settingsBackdrop) settingsBackdrop.hidden = true;
        syncSettingsControls();
        checkComfyBridgeAvailability();
      }
    }
