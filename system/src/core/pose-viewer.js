/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function getExplicitExamplePoints(person) {
      const saved = person?.custom_keypoints_2d;
      const out = {};
      if (!saved || typeof saved !== "object") return out;
      EXAMPLE_POINT_DEFS.forEach((def) => {
        const p = saved[def.key];
        if (!p || Array.isArray(p) || p.enabled !== true) return;
        if (!Number.isFinite(+p.x) || !Number.isFinite(+p.y)) return;
        const point = { ...p, x:+p.x, y:+p.y };
        if (exampleValid(point)) out[def.key] = point;
      });
      return out;
    }

function getVisibleExampleAnchorDefs() {
      if (!userSettings.showKeypoints) return [];
      return EXAMPLE_POINT_DEFS.filter((def) => exampleValid(currentExamplePoints?.[def.key]));
    }

function getKeypointScale() {
      const value = Number(userSettings.keypointScale);
      return [0.5, 1, 1.5].includes(value) ? value : 1;
    }

function renderExampleAnchorLegend() {
      if (!exampleAnchorLegend || !exampleAnchorHint) return;
      const defs = getVisibleExampleAnchorDefs();
      exampleAnchorLegend.innerHTML = "";
      if (!defs.length || !userSettings.showKeypointLegend) {
        exampleAnchorLegend.hidden = true;
        if (exampleAnchorHint) exampleAnchorHint.textContent = "";
        return;
      }

      const groups = [];
      const seen = new Set();
      defs.forEach((def) => {
        const key = def.legendKey || def.key;
        if (seen.has(key)) return;
        seen.add(key);
        groups.push(def);
      });

      groups.forEach((def) => {
        const item = document.createElement("span");
        item.className = "example-anchor-legend-item";
        item.style.color = def.color;

        const dot = document.createElement("span");
        dot.className = "example-anchor-legend-dot";

        const label = document.createElement("span");
        label.textContent = def.legendLabel || def.label;
        label.style.color = "";

        item.appendChild(dot);
        item.appendChild(label);
        exampleAnchorLegend.appendChild(item);
      });
      exampleAnchorLegend.hidden = false;
      if (exampleAnchorHint) exampleAnchorHint.textContent = "";
    }

function getExampleImageMode() {
      return userSettings.noDepth ? "original" : "openpose";
    }

function exampleImageAssetKey(base, mode = getExampleImageMode()) {
      return `${mode}:${String(base || "").toUpperCase()}`;
    }

function isValidExampleBase(base){const m=String(base||'').match(/^([SX]\d+)_A[1-4][1-3]$/);return !!m&&EXAMPLE_POSE_CATALOG.some(row=>row.code===m[1]);}
function exampleAssetBases(base){return isValidExampleBase(base)?[base]:[];}

function getExampleCodePrefixFromName(name) {
      const m = String(name || "").match(/((?:S|X|T)\d+_A[1-4][1-3])(?:_[^.]*)?\.(?:png|jpe?g|webp|txt)$/i);
      if(!m)return "";const [pose,angle]=m[1].toUpperCase().split("_");return isValidExampleBase(pose+"_"+angle)?pose+"_"+angle:"";
    }

function clearExampleAssetCaches() {
      exampleTextContentCache.clear();
      exampleImageFileByBase.clear();
      exampleTextFileByBase.clear();
      exampleImageWarmPromiseByBase.clear();
      exampleImageObjectUrlByBase.forEach((url) => {
        try { URL.revokeObjectURL(url); } catch (err) {}
      });
      exampleImageObjectUrlByBase.clear();
      exampleResolvedUrlByBase.clear();
    }

function indexExampleAssets(files) {
      clearExampleAssetCaches();

      const sorted = [...(files || [])].sort((a, b) =>
        getFileRelativePath(a).localeCompare(getFileRelativePath(b), undefined, { numeric:true })
      );

      sorted.forEach((file) => {
        const base = getExampleCodePrefixFromName(file.name);
        if (!base) return;
        if (/\.txt$/i.test(file.name)) {
          if (!exampleTextFileByBase.has(base)) exampleTextFileByBase.set(base, file);
          return;
        }
        if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
          const path = String(getFileRelativePath(file) || file.name || "").replace(/\\/g, "/").toLowerCase();
          let mode = "legacy";
          if (/(^|\/)original\//.test(path)) mode = "original";
          else if (/(^|\/)openpose\//.test(path)) mode = "openpose";
          const key = exampleImageAssetKey(base, mode);
          if (!exampleImageFileByBase.has(key)) exampleImageFileByBase.set(key, file);
        }
      });

      // TXT is tiny compared with image data. Warm every example TXT in idle time.
      scheduleIdleWork(() => {
        let i = 0;
        const entries = [...exampleTextFileByBase.entries()];
        const pump = () => {
          const end = Math.min(entries.length, i + 16);
          for (; i < end; i++) {
            const [base, file] = entries[i];
            if (!exampleTextContentCache.has(base)) {
              const promise = file.text().catch((err) => {
                exampleTextContentCache.delete(base);
                throw err;
              });
              exampleTextContentCache.set(base, promise);
            }
          }
          if (i < entries.length) scheduleIdleWork(pump);
        };
        pump();
      });
    }

function trimExampleImageCache() {
      const limit = Math.max(4, Number(userSettings.imageCacheSize) || 48);
      while (exampleImageObjectUrlByBase.size > limit) {
        const [oldKey, oldUrl] = exampleImageObjectUrlByBase.entries().next().value;
        if (exampleImg?.src === oldUrl) {
          exampleImageObjectUrlByBase.delete(oldKey);
          exampleImageObjectUrlByBase.set(oldKey, oldUrl);
          continue;
        }
        exampleImageObjectUrlByBase.delete(oldKey);
        exampleImageWarmPromiseByBase.delete(oldKey);
        try { URL.revokeObjectURL(oldUrl); } catch (err) {}
      }
    }

function getExampleImageObjectUrl(base, mode = getExampleImageMode()) {
      const key = exampleImageAssetKey(base, mode);
      if (exampleImageObjectUrlByBase.has(key)) {
        const url = exampleImageObjectUrlByBase.get(key);
        exampleImageObjectUrlByBase.delete(key);
        exampleImageObjectUrlByBase.set(key, url);
        return url;
      }
      const file = exampleImageFileByBase.get(key) || exampleImageFileByBase.get(exampleImageAssetKey(base, "legacy"));
      if (!file) return "";
      const url = file?.__bridgeRelativePath
        ? BridgeFileUrl(file.__bridgeRelativePath,file.__bridgeMtimeMs)
        : URL.createObjectURL(file);
      exampleImageObjectUrlByBase.set(key, url);
      trimExampleImageCache();
      return url;
    }

function warmExampleImage(base, mode = getExampleImageMode()) {
      if (!isValidExampleBase(base)) return null;
      const key = exampleImageAssetKey(base, mode);
      if (exampleImageWarmPromiseByBase.has(key)) return exampleImageWarmPromiseByBase.get(key);

      const localUrl = getExampleImageObjectUrl(base, mode);
      const candidates = localUrl ? [localUrl] : getExampleStaticCandidates(base, mode);
      const promise = new Promise((resolve) => {
        let i = 0;
        const tryNext = () => {
          if (i >= candidates.length) { resolve(false); return; }
          const url = candidates[i++];
          const img = new Image();
          img.onload = async () => {
            try { if (img.decode) await img.decode(); } catch (err) {}
            exampleResolvedUrlByBase.set(key, url);
            resolve(true);
          };
          img.onerror = tryNext;
          img.src = url;
        };
        tryNext();
      });
      exampleImageWarmPromiseByBase.set(key, promise);
      return promise;
    }

function getExamplePoseCodes() { return EXAMPLE_POSE_CATALOG.map(row=>row.code); }

function preloadExamplePoseCode(poseCode, mode) {
      if(!EXAMPLE_POSE_CATALOG.some(row=>row.code===poseCode))return;
      EXAMPLE_ANGLE_CODES.forEach((angleCode) => {
        const nextBase = poseCode + "_" + angleCode;
        warmExampleImage(nextBase, mode);
        if (!exampleTextContentCache.has(nextBase) && exampleTextFileByBase.has(nextBase)) {
          const promise = exampleTextFileByBase.get(nextBase).text().catch((err) => {
            exampleTextContentCache.delete(nextBase);
            throw err;
          });
          exampleTextContentCache.set(nextBase, promise);
        }
      });
    }

function preloadExampleFamily(base) {
      const policy = userSettings.examplePreload || "current";
      if (policy === "off") return;
      const poseCode = String(base || "").split("_A")[0];
      if (!EXAMPLE_POSE_CATALOG.some(row=>row.code===poseCode)) return;
      const mode = getExampleImageMode();
      scheduleIdleWork(() => {
        preloadExamplePoseCode(poseCode, mode);
        if (policy !== "nearby") return;
        const poseCodes = getExamplePoseCodes();
        const index = poseCodes.indexOf(poseCode);
        [poseCodes[index-1], poseCodes[index+1]].filter(Boolean).forEach((code) => preloadExamplePoseCode(code, mode));
      });
    }

function getExampleAngleCode(selectedTags) {
      let horizontal = 4;
      let vertical = 1;
      Object.entries(EXAMPLE_HORIZONTAL_ANGLE_CODES).forEach(([tag, code]) => {
        if (selectedTags.has(normalizeTag(tag))) horizontal = code;
      });
      Object.entries(EXAMPLE_VERTICAL_ANGLE_CODES).forEach(([tag, code]) => {
        if (selectedTags.has(normalizeTag(tag))) vertical = code;
      });
      return `A${horizontal}${vertical}`;
    }

function selectExampleCatalogCode(selectedTags,positions){const entries=EXAMPLE_POSE_CATALOG.filter(row=>row.code.startsWith('X')===positions&&row.tags.every(tag=>selectedTags.has(normalizeTag(tag))));entries.sort((a,b)=>b.tags.length-a.tags.length||Number(a.group==='base')-Number(b.group==='base'));return entries[0]?.code||"0";}
function getExampleStandalonePoseCode(selectedTags){return selectExampleCatalogCode(selectedTags,false);}
function getExamplePositionCode(selectedTags){return selectExampleCatalogCode(selectedTags,true);}

function getExamplePoseCode() {
      const selectedTags = getSelectedAssemblyTagSet();
      const poseCode = getExamplePositionCode(selectedTags) || getExampleStandalonePoseCode(selectedTags);
      const finalPoseCode = poseCode && poseCode !== "0" ? poseCode : getExampleStandalonePoseCode(selectedTags);
      const angleCode = getExampleAngleCode(selectedTags);
      return `${finalPoseCode && finalPoseCode !== "0" ? finalPoseCode : "0"}_${angleCode}`;
    }

function renderExampleMetaBox(base) {
      if (!exampleMetaBox || !exampleMetaPose || !exampleMetaHorizontal || !exampleMetaVertical) return;
      const info = EXAMPLE_CODE_META[base];
      if (!userSettings.showExampleMeta || !info || !isValidExampleBase(base)) {
        exampleMetaPose.textContent = info?.p || "자세 선택";
        exampleMetaHorizontal.textContent = Object.keys(EXAMPLE_HORIZONTAL_ANGLE_CODES).find(tag=>findAutoPromptItemByTag(tag)) || "three quarter view";
        exampleMetaVertical.textContent = Object.keys(EXAMPLE_VERTICAL_ANGLE_CODES).find(tag=>findAutoPromptItemByTag(tag)) || "기본 시점";
        exampleMetaBox.hidden = true;
        return;
      }

      exampleMetaPose.textContent = info.p || "-";

      // workbench: show the canonical selectable angle tags, rather than the older
      // metadata wording ("eye angle"). These values map 1:1 to the Axy code.
      const angleMatch = String(base || "").match(/_A([1-4])([1-3])$/);
      const horizontalLabels = ["straight-on", "from behind", "from side", "three quarter view"];
      const verticalLabels = ["기본 시점", "from above", "from below"];
      if (angleMatch) {
        exampleMetaHorizontal.textContent = Object.keys(EXAMPLE_HORIZONTAL_ANGLE_CODES).some(tag=>findAutoPromptItemByTag(tag)) ? (horizontalLabels[Math.max(0, Number(angleMatch[1]) - 1)] || info.h || "기본 시점") : "three quarter view";
        exampleMetaVertical.textContent = verticalLabels[Math.max(0, Number(angleMatch[2]) - 1)] || info.v || "기본 시점";
      } else {
        exampleMetaHorizontal.textContent = Object.keys(EXAMPLE_HORIZONTAL_ANGLE_CODES).some(tag=>findAutoPromptItemByTag(tag)) ? (info.h || "기본 시점") : "three quarter view";
        exampleMetaVertical.textContent = info.v === "eye angle" ? "기본 시점" : (info.v || "기본 시점");
      }

      [exampleMetaHorizontalRow, exampleMetaVerticalRow].forEach((row) => {
        if (!row) return;
        row.classList.remove("compat-low", "compat-incompatible");
        row.removeAttribute("title");
      });

      const warningClass = info.c === "incompatible"
        ? "compat-incompatible"
        : (info.c === "low" ? "compat-low" : "");

      if (warningClass) {
        [exampleMetaHorizontalRow, exampleMetaVerticalRow].forEach((row) => {
          if (!row) return;
          row.classList.add(warningClass);
          if (info.n) row.title = info.n;
        });
      }

      exampleMetaBox.hidden = false;
    }

async function loadExampleText(base) {
      if(!isValidExampleBase(base))return null;
      const imported=await TaggerAssets.readText(base);if(imported!==null)return imported;
      if (exampleTextContentCache.has(base)) {
        return await exampleTextContentCache.get(base);
      }

      const indexed = exampleTextFileByBase.get(base);
      if (indexed) {
        const promise = indexed.text().catch((err) => {
          exampleTextContentCache.delete(base);
          throw err;
        });
        exampleTextContentCache.set(base, promise);
        return await promise;
      }

      const loaded = findLoadedTextFileBySuffix("assets/pose_img/Original/" + base + ".txt") || findLoadedTextFileBySuffix(base + ".txt");
      if (loaded) {
        const promise = loaded.text().catch((err) => {
          exampleTextContentCache.delete(base);
          throw err;
        });
        exampleTextContentCache.set(base, promise);
        return await promise;
      }

      const wantedPrefix = String(base || "").toLowerCase() + "_";
      for (const [path, file] of Object.entries(textFilesByPath || {})) {
        const norm = String(path || "").replace(/\\/g, "/").toLowerCase();
        const name = norm.split("/").pop() || "";
        if (name.startsWith(wantedPrefix) && name.endsWith(".txt")) {
          const promise = file.text().catch((err) => {
            exampleTextContentCache.delete(base);
            throw err;
          });
          exampleTextContentCache.set(base, promise);
          return await promise;
        }
      }

      const promise = (async () => {
        if(IS_STANDALONE_HTML&&location.protocol==="file:")throw new Error("예시 이미지 폴더를 데이터 메뉴에서 불러오세요.");
        let status=404;
        for(const alias of exampleAssetBases(base)){const url=new URL(resolveProjectAssetUrl("pose_img/Original/"+encodeURIComponent(alias)+".txt")),res=await TaggerIO.fetch(url);if(res.ok)return await res.text();status=res.status;}
        throw new Error("TXT "+status);
      })().catch((err) => {
        exampleTextContentCache.delete(base);
        throw err;
      });
      exampleTextContentCache.set(base, promise);
      return await promise;
    }

function scheduleExampleAnchorSync() {
      requestAnimationFrame(() => requestAnimationFrame(resizeExampleCanvasToImage));
      clearTimeout(exampleAnchorSyncTimer);
      exampleAnchorSyncTimer = setTimeout(resizeExampleCanvasToImage, 220);
    }

function resizeExampleCanvasToImage() {
      if (!exampleImg || !exampleAnchorCanvas || !exampleStage || !exampleImg.naturalWidth) return;
      const imgRect=window.__imageGeometry?.keypointRect()||exampleImg.getBoundingClientRect();
      const stageRect=exampleStage.getBoundingClientRect();
      exampleAnchorCanvas.width=exampleImg.naturalWidth;
      exampleAnchorCanvas.height=Math.max(1,Math.round(exampleImg.naturalHeight*imgRect.height/Math.max(1,exampleImg.getBoundingClientRect().height)));
      exampleAnchorCanvas.style.width=imgRect.width+"px";
      exampleAnchorCanvas.style.height=imgRect.height+"px";
      exampleAnchorCanvas.style.left=(imgRect.left-stageRect.left)+"px";
      exampleAnchorCanvas.style.top=(imgRect.top-stageRect.top)+"px";
      drawExampleAnchors();
    }

function drawExampleAnchors() {
      if (!exampleAnchorCanvas) return;
      const ctx=exampleAnchorCanvas.getContext("2d");
      ctx.clearRect(0,0,exampleAnchorCanvas.width,exampleAnchorCanvas.height);
      const visibleDefs=getVisibleExampleAnchorDefs();
      exampleAnchorCanvas.style.display = (visibleDefs.length && exampleImg?.style.display !== "none") ? "block" : "none";
      if (!visibleDefs.length) return;
      const keypointScale=getKeypointScale();
      const r=Math.max(8, Math.min(exampleAnchorCanvas.width,exampleAnchorCanvas.height)*.015)*keypointScale;
      visibleDefs.forEach((def) => {
        const p=currentExamplePoints[def.key];
        if (!exampleValid(p)) return;
        const sourceW=Math.max(1,Number(currentExampleCoordinateSpace.width)||exampleAnchorCanvas.width);
        const sourceH=Math.max(1,Number(currentExampleCoordinateSpace.height)||exampleImg.naturalHeight);
        const px=p.x*(exampleAnchorCanvas.width/sourceW);
        const py=p.y*(exampleAnchorCanvas.height/sourceH);

        ctx.beginPath();
        ctx.arc(px,py,r,0,Math.PI*2);
        ctx.fillStyle=def.color+"77";
        ctx.fill();

        // Thin black edge keeps the enlarged touch target visible over bright images.
        ctx.lineWidth=Math.max(1.25,r*.075);
        ctx.strokeStyle="rgba(0,0,0,.88)";
        ctx.stroke();
      });
    }

function parseExampleKeypointText(raw) {
      const parsed=JSON.parse(raw);
      const root=Array.isArray(parsed) ? parsed[0] : parsed;
      const person=root?.people?.[0] || root;
      if (!person) throw new Error("people[0] 없음");
      currentExamplePoints=getExplicitExamplePoints(person);
      window.__keypointData={base:currentExampleBase,status:"ready"};
      document.dispatchEvent(new Event("tagger:keypoints-updated"));
      currentExampleCoordinateSpace={
        width:Number(root?.canvas_width || exampleImg?.naturalWidth || 0),
        height:Number(root?.canvas_height || exampleImg?.naturalHeight || 0),
      };
      renderExampleAnchorLegend();
      return root;
    }

function tryExampleImageSources(base, serial) {
      if (!exampleImg||!isValidExampleBase(base)) return;
      const mode = getExampleImageMode();
      const key = exampleImageAssetKey(base, mode);
      const resolved = exampleResolvedUrlByBase.get(key);
      const localUrl = getExampleImageObjectUrl(base, mode);
      const candidates = [];
      if (resolved) candidates.push(resolved);
      if (localUrl && !candidates.includes(localUrl)) candidates.push(localUrl);
      getExampleStaticCandidates(base, mode).forEach((url) => {
        if (!candidates.includes(url)) candidates.push(url);
      });
      // Flat pose_img folders are supported under the same canonical asset root.
      exampleAssetBases(base).forEach(alias=>["png","jpg","jpeg","webp"].forEach((ext) => candidates.push(resolveProjectAssetUrl("pose_img/"+encodeURIComponent(alias)+"."+ext))));
      let idx=0;

      const tryNext=()=>{
        if (serial!==exampleLoadSerial) return;
        if (idx>=candidates.length) {
          window.__depthMissing=true;
          exampleImg.style.display="none";
          if (exampleAnchorCanvas) exampleAnchorCanvas.style.display="none";
          if (exampleEmpty) {
            exampleEmpty.style.display="block";
            exampleEmpty.textContent=`예시 이미지 없음: assets/pose_img/${exampleFolderForMode(mode)}/${base}.(png/jpg/webp)`;
          }
          document.dispatchEvent(new Event("tagger:example-unavailable"));
          return;
        }
        exampleImg.src=candidates[idx++];
      };

      exampleImg.onload=()=>{
        if (serial!==exampleLoadSerial) return;
        exampleResolvedUrlByBase.set(key, exampleImg.src);
        exampleImg.style.display="block";
        if (exampleAnchorCanvas) {
          exampleAnchorCanvas.style.display = getVisibleExampleAnchorDefs().length ? "block" : "none";
        }
        if (exampleEmpty) exampleEmpty.style.display="none";
        renderExampleAnchorLegend();
        scheduleExampleAnchorSync();
        preloadExampleFamily(base);
      };
      exampleImg.onerror=tryNext;
      tryNext();
    }

async function updateExamplePosePreview() {
      if (!exampleImg || !exampleCode) return;
      const base=getExamplePoseCode();
      exampleCode.textContent=base;
      renderExampleMetaBox(base);
      if (base===currentExampleBase) {
        scheduleExampleAnchorSync();
        return;
      }
      currentExampleBase=base;
      const serial=++exampleLoadSerial;window.__depthMissing=false;
      window.__keypointData={base,status:"loading"};
      document.dispatchEvent(new Event("tagger:keypoints-updated"));
      currentExamplePoints={};
      currentExampleCoordinateSpace={ width:0, height:0 };
      renderExampleAnchorLegend();
      if (exampleAnchorCanvas) {
        exampleAnchorCanvas.style.display="none";
        exampleAnchorCanvas.getContext("2d")?.clearRect(0,0,exampleAnchorCanvas.width,exampleAnchorCanvas.height);
      }
      if (!isValidExampleBase(base)) {
        exampleImg.onload=null;exampleImg.onerror=null;exampleImg.removeAttribute("src");
        window.__keypointData={base,status:"unavailable"};
        window.__depthMissing=true;queueMicrotask(()=>document.dispatchEvent(new Event("tagger:example-unavailable")));
        exampleImg.style.display="none";
        if (exampleAnchorCanvas) exampleAnchorCanvas.style.display="none";
        if (exampleEmpty) {
          exampleEmpty.style.display="block";
          exampleEmpty.textContent="단독 자세 또는 체위 자세를 선택하면 예시 파일명을 계산합니다.";
        }
        return;
      }
      tryExampleImageSources(base,serial);
      try {
        const raw=await loadExampleText(base);
        if (serial!==exampleLoadSerial) return;
        parseExampleKeypointText(raw);
        scheduleExampleAnchorSync();
      } catch (err) {
        if(serial===exampleLoadSerial){window.__keypointData={base,status:"unavailable"};document.dispatchEvent(new Event("tagger:keypoints-updated"));}
        console.debug("예시 TXT 로드 실패:",base,err);
      }
    }

function handleExampleAnchorClick(ev) {
      if (!exampleAnchorCanvas || !exampleImg?.naturalWidth) return;
      const rect=exampleAnchorCanvas.getBoundingClientRect();
      const x=(ev.clientX-rect.left)*(exampleAnchorCanvas.width/rect.width);
      const y=(ev.clientY-rect.top)*(exampleAnchorCanvas.height/rect.height);
      const hitRadius=Math.max(36,Math.min(exampleAnchorCanvas.width,exampleAnchorCanvas.height)*.070)*getKeypointScale();
      let best=null;
      EXAMPLE_POINT_DEFS.forEach((def) => {
        const p=currentExamplePoints[def.key];
        if (!exampleValid(p)) return;
        const sourceW=Math.max(1,Number(currentExampleCoordinateSpace.width)||exampleAnchorCanvas.width);
        const sourceH=Math.max(1,Number(currentExampleCoordinateSpace.height)||exampleImg.naturalHeight);
        const px=p.x*(exampleAnchorCanvas.width/sourceW);
        const py=p.y*(exampleAnchorCanvas.height/sourceH);
        const d=Math.hypot(px-x,py-y);
        if (d<=hitRadius && (!best || d<best.d)) best={def,d};
      });
      if (best) setCategoryRecommendationTarget(best.def.category,best.def.categoryLabel);
    }

function forceReloadExampleImage() {
      currentExampleBase = "";
      updateExamplePosePreview();
    }

function installExampleLayoutObserver() {
      if (exampleLayoutObserver || typeof ResizeObserver === "undefined") return;
      exampleLayoutObserver = new ResizeObserver(() => scheduleExampleAnchorSync());
      if (exampleStage) exampleLayoutObserver.observe(exampleStage);
      if (exampleImg) exampleLayoutObserver.observe(exampleImg);
    }

function updateImageWorkspaceLayout() {
      if (!imageWorkspace) return;
      imageWorkspace.classList.remove("layout-portrait", "layout-landscape", "layout-square");
      const w = Number(previewImg?.naturalWidth || 0);
      const h = Number(previewImg?.naturalHeight || 0);
      const ratio = w > 0 && h > 0 ? w / h : 1.5;
      if (ratio < 0.90) imageWorkspace.classList.add("layout-portrait");
      else if (ratio > 1.15) imageWorkspace.classList.add("layout-landscape");
      else imageWorkspace.classList.add("layout-square");
      imageWorkspace.classList.toggle("example-focus", exampleFocusMode);
      if (exampleFocusToggle) {
        exampleFocusToggle.classList.toggle("active", exampleFocusMode);
        exampleFocusToggle.textContent = exampleFocusMode ? "자동 배치로 돌아가기" : "예시 크게 보기";
      }
      scheduleExampleAnchorSync();
    }

function getImageCacheLimit() {
      return Math.max(4, Number(userSettings.imageCacheSize) || 48);
    }
