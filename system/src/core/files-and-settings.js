/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function normalizeTagSavePolicy(saved={}){return {...DEFAULT_USER_SETTINGS,...saved,...(saved.tagSavePolicyVersion===2?{}:{autoSave:false,tagSavePolicyVersion:2})};}
function loadUserSettings() {
      // workbench: persistent settings are loaded asynchronously from user_data/settings.json.
      const saved=TaggerIO.preferences.get("settings")||{};
      return normalizeTagSavePolicy(saved);
    }

function loadCustomPromptPresets() {
      return TaggerIO.preferences.get("custom-presets");
    }

async function PostJson(url, payload) {
      if(IS_STANDALONE_HTML)return{ok:false,standalone:true};
      const response = await TaggerIO.fetch(url, {
        method:"POST",
        headers:{"Content-Type":"application/json; charset=utf-8"},
        body:JSON.stringify(payload),
        cache:"no-store"
      });
      const data = await response.json().catch(()=>({}));
      if(!response.ok || data?.ok===false) throw new Error(data?.error || `HTTP ${response.status}`);
      return data;
    }

function persistCustomPromptPresets() {
      if(IS_STANDALONE_HTML){TaggerIO.preferences.set("custom-presets",customPromptPresets);return;}
      clearTimeout(PresetSaveTimer);
      PresetSaveTimer=setTimeout(()=>{
        PostJson("/api/data/custom-presets",{presets:customPromptPresets})
          .catch((err)=>console.warn("커스텀 프리셋 저장 실패:",err));
      },80);
    }

function persistUserSettings() {
      const sourceSettings=window.__specialWorkflow?.settingsForPersistence?.(userSettings)||userSettings;
      const persistedSettings=JSON.parse(JSON.stringify(window.__inpaint?.settingsForPersistence?.(sourceSettings)||sourceSettings));
      if(IS_STANDALONE_HTML){TaggerIO.preferences.set("settings",persistedSettings);return;}
      clearTimeout(SettingsSaveTimer);
      SettingsSaveTimer=setTimeout(()=>{
        PostJson("/api/settings/save",{settings:persistedSettings})
          .catch((err)=>console.warn("환경설정 JSON 저장 실패:",err));
      },80);
    }

function PersistFileMeta(payload) {
      if(IS_STANDALONE_HTML)return;
      PostJson("/api/storage/meta",payload)
        .catch((err)=>console.warn("파일 메타 저장 실패:",err));
    }

function syncCustomPromptSidebarFromSettings() {
      if (customPromptTopEl) customPromptTopEl.value = String(userSettings.customPromptTop || "");
      if (customPromptCharacterEl) customPromptCharacterEl.value = String(userSettings.customPromptCharacter || "");
      if (customPromptExtraEl) customPromptExtraEl.value = String(userSettings.customPromptExtra || "");
      if (customPromptBottomEl) customPromptBottomEl.value = String(userSettings.customPromptBottom || "");
      renderCustomPromptPresetOptions();
    }

function exampleFolderForMode(mode = getExampleImageMode()) {
      return mode === "original" ? "Original" : "OpenPose";
    }

function findLoadedTextFileBySuffix(suffix) {
      const wanted = String(suffix || "").replace(/\\/g,"/").toLowerCase();
      for (const [path,file] of Object.entries(textFilesByPath || {})) {
        const norm=String(path).replace(/\\/g,"/").toLowerCase();
        if (norm.endsWith(wanted)) return file;
      }
      return null;
    }

function syncSettingsControls() {
      document.querySelectorAll("[data-setting-key]").forEach((el) => {
        const key = el.dataset.settingKey;
        if (!(key in userSettings)) return;
        if (el.type === "checkbox") el.checked = !!userSettings[key];
        else el.value = String(userSettings[key]);
      });
      if (tagTranslateToggle) tagTranslateToggle.checked = !!userSettings.translateTags;
      if (noDepthToggle) noDepthToggle.checked = !!userSettings.noDepth;
      if (noDepthToggleWrap) noDepthToggleWrap.hidden = false;
      const devAllCardsBtn = document.getElementById("allCardsOpenBtn");
      const devAllCardsSidebar = document.getElementById("allCardsSidebar");
      if (devAllCardsBtn) devAllCardsBtn.hidden = !userSettings.devMode;
      if (!userSettings.devMode && devAllCardsSidebar) {
        devAllCardsSidebar.classList.remove("open");
        devAllCardsBtn?.classList.remove("active");
      }
      syncCustomPromptSidebarFromSettings();
      document.querySelectorAll("[data-comfy-lora-card]").forEach((card) => {
        const idx = Number(card.dataset.comfyLoraCard || 0);
        card.classList.toggle("active", !!userSettings[`comfyLora${idx}Active`]);
      });
    }

function normalizeSettings(){
      if(!['internal','all'].includes(userSettings.wdTagRecognition))userSettings.wdTagRecognition='internal';
      userSettings.devMode=false;userSettings.showKeypoints=true;userSettings.keypointScale=1;userSettings.showKeypointLegend=true;userSettings.showExampleMeta=true;userSettings.examplePreload="current";
      if(!["always","below4","below2","off"].includes(userSettings.extendedDictionaryMode))userSettings.extendedDictionaryMode=userSettings.extendedDictionaryEnabled===false?"off":"below4";
      userSettings.extendedDictionaryEnabled=userSettings.extendedDictionaryMode!=="off";
      if(!["right-hold","left-hold","right-click"].includes(userSettings.tagDeleteMode))userSettings.tagDeleteMode="right-hold";
    }

function applySettingsVisualState() {
      if(userSettings.wdTagRecognition==='all')window.__preserveLiteralUserTags=true;
      normalizeSettings();
      if (!["hover","selected","all","none"].includes(userSettings.tagImageVisibility)) userSettings.tagImageVisibility="all";
      const grade=Number(userSettings.tagImageSafetyGrade);
      userSettings.tagImageSafetyGrade=Number.isInteger(grade) && grade>=1 && grade<=4 ? grade : 1;
      document.body.dataset.tagImageVisibility=userSettings.tagImageVisibility;
      document.body.dataset.tagImageSafetyGrade=String(userSettings.tagImageSafetyGrade);
      document.querySelectorAll(".tag-game-card").forEach(card=>{
        card.dataset.imageAllowed=String(Number(card.dataset.imageGrade || 4)<=userSettings.tagImageSafetyGrade);
      });
      userSettings.showRecommendationScores="show";
      document.body.classList.remove("settings-hide-recommend-scores");
      syncSettingsControls();
    }

function trimSourcePreviewCacheToSetting() {
      while (sourcePreviewUrlCache?.size > getImageCacheLimit()) {
        const [oldKey, oldUrl] = sourcePreviewUrlCache.entries().next().value;
        if (oldUrl === currentObjectUrl) {
          sourcePreviewUrlCache.delete(oldKey);
          sourcePreviewUrlCache.set(oldKey, oldUrl);
          continue;
        }
        sourcePreviewUrlCache.delete(oldKey);
        sourcePreviewWarmCache.delete(oldKey);
        try { URL.revokeObjectURL(oldUrl); } catch (err) {}
      }
      trimExampleImageCache();
    }

function BridgeFileUrl(relativePath,mtimeMs=0){
      const q=new URLSearchParams({path:String(relativePath||"")});
      if(mtimeMs)q.set("v",String(mtimeMs));
      return `/api/workdir/file?${q.toString()}`;
    }

function MakeBridgeFile(meta){
      const relativePath=String(meta?.path||"").replace(/\\/g,"/");
      const obj={
        name:String(meta?.name || relativePath.split("/").pop() || ""),
        size:Number(meta?.size)||0,
        type:String(meta?.type||"application/octet-stream"),
        lastModified:Number(meta?.mtime_ms)||0,
        __bridgeRelativePath:relativePath,
        __bridgeMtimeMs:Number(meta?.mtime_ms)||0,
        async text(){
          const res=await TaggerIO.fetch(BridgeFileUrl(relativePath,this.__bridgeMtimeMs),{cache:"no-store"});
          if(!res.ok)throw new Error(`HTTP ${res.status}`);
          return await res.text();
        },
        async arrayBuffer(){
          const res=await TaggerIO.fetch(BridgeFileUrl(relativePath,this.__bridgeMtimeMs),{cache:"no-store"});
          if(!res.ok)throw new Error(`HTTP ${res.status}`);
          return await res.arrayBuffer();
        }
      };
      fileRelativePathMap.set(obj,relativePath);
      return obj;
    }

function FilesFromManifest(items){
      if(IS_STANDALONE_HTML)return Array.isArray(items)?items:[];return (Array.isArray(items)?items:[]).map(MakeBridgeFile);
    }

function getFileRelativePath(file) {
      return fileRelativePathMap.get(file) || (file?TaggerFiles.pathOf(file):"") || "";
    }

function clearSourcePreviewCache() {
      sourcePreviewUrlCache.forEach((url) => {
        try { URL.revokeObjectURL(url); } catch (err) {}
      });
      sourcePreviewUrlCache.clear();
      sourcePreviewWarmCache.clear();
      currentObjectUrl = null;
    }

function getSourcePreviewUrl(file) {
      if (/\.prompt\.txt$/i.test(file?.name||"")) return "data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#172334"/><text x="320" y="320" text-anchor="middle" fill="#9ab2c5" font-size="24">원본 없는 태그 문서</text></svg>');
      const key = getFileRelativePath(file);
      if (sourcePreviewUrlCache.has(key)) {
        const url = sourcePreviewUrlCache.get(key);
        sourcePreviewUrlCache.delete(key);
        sourcePreviewUrlCache.set(key, url);
        return url;
      }

      const url = file?.__bridgeRelativePath
        ? BridgeFileUrl(file.__bridgeRelativePath,file.__bridgeMtimeMs)
        : URL.createObjectURL(file);
      sourcePreviewUrlCache.set(key, url);

      while (sourcePreviewUrlCache.size > getImageCacheLimit()) {
        const [oldKey, oldUrl] = sourcePreviewUrlCache.entries().next().value;
        if (oldUrl === currentObjectUrl) {
          sourcePreviewUrlCache.delete(oldKey);
          sourcePreviewUrlCache.set(oldKey, oldUrl);
          continue;
        }
        sourcePreviewUrlCache.delete(oldKey);
        try { URL.revokeObjectURL(oldUrl); } catch (err) {}
      }
      return url;
    }

function warmSourcePreview(file) {
      if (!file) return;
      const key = getFileRelativePath(file);
      if (sourcePreviewWarmCache.has(key)) return;
      const url = getSourcePreviewUrl(file);
      const promise = new Promise((resolve) => {
        const img = new Image();
        img.onload = async () => {
          try { if (img.decode) await img.decode(); } catch (err) {}
          resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = url;
      });
      sourcePreviewWarmCache.set(key, promise);
    }

async function collectDirectoryFiles(directoryHandle, prefix = "") {
      const files = [];
      for await (const [name, handle] of directoryHandle.entries()) {
        const relativePath = prefix ? (prefix + "/" + name) : name;
        if (handle.kind === "directory") {
          files.push(...await collectDirectoryFiles(handle, relativePath));
          continue;
        }
        if (handle.kind !== "file") continue;
        try {
          const file = await handle.getFile();
          fileRelativePathMap.set(file, relativePath);
          fileHandleByPath.set(relativePath, handle);
          files.push(file);
        } catch (err) {
          console.warn("파일 읽기 실패:", relativePath, err);
        }
      }
      return files;
    }

// Use the filename first; folders only break ties between identical names.
const templateNameCollator = new Intl.Collator('ko', {numeric:true, sensitivity:'base'});
const templateNameExactCollator = new Intl.Collator('ko', {numeric:true, sensitivity:'variant'});
function compareTemplateFilesByName(a,b) {
      return templateNameCollator.compare(a.name,b.name)
        || templateNameExactCollator.compare(a.name,b.name)
        || templateNameExactCollator.compare(getFileRelativePath(a),getFileRelativePath(b));
    }

async function loadSelectedFolderFiles(files) {
      const progressProgress=window.TaggerProgress?.begin("템플릿 목록 불러오는 중");await window.TaggerProgress?.frame();try{
      clearSourcePreviewCache();
      textFilesByPath = {};
      recognizedTagsByFilename = {};
      currentRecognizedTags = [];
      indexExampleAssets(files);window.TaggerProgress?.update(progressProgress,25);

      files
        .filter((f) => /\.txt$/i.test(f.name))
        .forEach((f) => {
          textFilesByPath[getFileRelativePath(f)] = f;
        });

      imageFiles = files
        .filter((f) => /\.(png|jpe?g|webp|gif|bmp|prompt\.txt)$/i.test(f.name))
        .sort(compareTemplateFilesByName);

      window.TaggerProgress?.update(progressProgress,55);
      if (imageFiles.length === 0) {
        ++loadRequestId;Object.keys(stateByFilename).forEach(k=>delete stateByFilename[k]);currentIndex=-1;currentFilename="";tagLoadPending=false;tagLoadFailed=false;previewImg.removeAttribute("src");previewImg.style.display="none";imageSeek.disabled=true;seekHint.textContent="0 / 0";filenameTag.textContent="빈 작업 폴더 · + 새로 만들기";applyState(defaultState());
        return;
      }

      // A new folder has no current image state to capture, even if filenames repeat.
      ++loadRequestId;
      currentFilename = "";
      currentIndex = -1;
      tagLoadFailed = false;
      tagLoadPending = false;
      Object.keys(stateByFilename).forEach((k) => delete stateByFilename[k]);
      imageSeek.min = "1";
      imageSeek.max = String(imageFiles.length);
      imageSeek.value = "1";
      imageSeek.disabled = false;
      seekHint.textContent = "1 / " + imageFiles.length;
      navSliderRow.style.display = "grid";
      await loadRecommendationData(files);window.TaggerProgress?.update(progressProgress,80);
      let initialIndex = 0;
      const rememberedPath = String(LastImagePath || "");
      if(rememberedPath){
        const foundIndex = imageFiles.findIndex((f) => getFileRelativePath(f) === rememberedPath);
        if (foundIndex >= 0) initialIndex = foundIndex;
      }
      await loadIndex(initialIndex);
      }finally{window.TaggerProgress?.finish(progressProgress);}
    }

async function loadIndex(i) {
      if (i < 0 || i >= imageFiles.length) return;
      const requestId = ++loadRequestId;

      if (currentFilename && !tagLoadFailed && !tagLoadPending) captureState(currentFilename);
      tagLoadFailed = false;
      tagLoadPending = true;
      const loadNotice = document.getElementById("tagLoadError");
      if (loadNotice) loadNotice.hidden = true;

      currentIndex = i;
      const file = imageFiles[i];
      currentFilename = getFileRelativePath(file);
      LastImagePath=getFileRelativePath(file);
      if(BridgeWorkingDirectoryActive){
        PersistFileMeta({last_image_path:LastImagePath});
      }

      currentObjectUrl = getSourcePreviewUrl(file);
      previewImg.src = currentObjectUrl;
      previewImg.style.display = "block";
      emptyHint.style.display = "none";
      navRow.style.display = "flex";

      filenameTag.textContent = file.name;
      idxLabel.textContent = (i + 1) + " / " + imageFiles.length;
      imageSeek.value = String(i + 1);
      seekHint.textContent = (i + 1) + " / " + imageFiles.length;
      prevBtn.disabled = i === 0;
      nextBtn.disabled = i === imageFiles.length - 1;

      try {
      let siblingTags = recognizedTagsByFilename[currentFilename];
      if (!siblingTags) {
        siblingTags = await readSiblingTags(file);
        if (requestId !== loadRequestId) return;
        recognizedTagsByFilename[currentFilename] = siblingTags;
      }
      let state = stateByFilename[currentFilename];

      if (!state) {
        state = stateFromTags(siblingTags);
        stateByFilename[currentFilename] = state;
      }

      if (requestId !== loadRequestId) return;
      renderRecognizedPrompt(siblingTags);

      // workbench: optional assembly boxes are image-local on load.
      // Drop boxes carried over from the previous image; applyState()->renderPrompt()
      // immediately re-adds only categories that actually contain tags in this image.
      assemblyOptionalBlockOrder = [];
      window.__clearLinkedRecommendationFocus?.();
      applyState(state);
      scheduleRecommendations();
      preloadSourceNeighbors(i);
      if(!/\.prompt\.txt$/i.test(file.name))await previewImg.decode().catch(()=>{});
      return requestId===loadRequestId;
      } catch (err) {
        if (requestId !== loadRequestId) return false;
        tagLoadFailed = true;
        reportTagLoadError(file, err);
        return false;
      } finally {
        if (requestId === loadRequestId) tagLoadPending = false;
      }
    }

async function ensureDirectoryWritePermission(directory=selectedDirectoryHandle) {
      if (!directory) return false;
      if (!directory.queryPermission || !directory.requestPermission) return true;

      const options = { mode: "readwrite" };
      if ((await directory.queryPermission(options)) === "granted") return true;
      return (await directory.requestPermission(options)) === "granted";
    }

async function getParentDirectoryForFile(file) {
      if (!selectedDirectoryHandle) throw new Error("선택된 폴더 핸들이 없습니다.");
      const relativePath = getFileRelativePath(file);
      const parts = relativePath.split("/").filter(Boolean);
      parts.pop();

      let dirHandle = selectedDirectoryHandle;
      for (const part of parts) {
        dirHandle = await dirHandle.getDirectoryHandle(part, { create: false });
      }
      return dirHandle;
    }

function formatPromptTextForSave(promptText) {
      const tags = parseTagText(promptText).map((tag) => {
        const spaced = escapePromptTagParentheses(tag).replace(/_/g, " ").replace(/\s+/g, " ").trim();
        return userSettings.saveTokenFormat === "underscore" ? spaced.replace(/\s+/g, "_") : spaced;
      }).filter(Boolean);
      if (userSettings.txtSaveFormat === "newline") return tags.join("\n") + (tags.length ? "\n" : "");
      return tags.length ? tags.join(", ") + ", " : "";
    }

async function writeTagFileBesideImage(file,promptText,entry=null){
 const serialized=entry?.value??formatPromptTextForSave(promptText);const sourceDirectory=entry?.directory??(WorkingDirectoryPath||WorkingDirectoryName||'');const result=await TaggerIO.files.saveTag(file,promptText,{bridge:entry?.bridge??BridgeWorkingDirectoryActive,directory:entry?.handle??selectedDirectoryHandle,path:entry?.path??getFileRelativePath(file),workdir:entry?.workdir??WorkingDirectoryPath,overwrite:entry?.overwrite??!!userSettings.overwriteExisting,expectedTagFile:entry?.expectedTagFile,format:()=>serialized,bridgeFile:MakeBridgeFile,permission:ensureDirectoryWritePermission,parent:getParentDirectoryForFile,txtName:getNonOverwritingTxtName});
 if(!result.path)throw Error('저장 경로를 확인할 수 없습니다.');if((WorkingDirectoryPath||WorkingDirectoryName||'')!==sourceDirectory)return result.path;const saved=result.file;fileRelativePathMap.set(saved,result.path);if(result.handle)fileHandleByPath.set(result.path,result.handle);textFilesByPath[result.path]=saved;if(/\.prompt\.txt$/i.test(file.name)){const i=imageFiles.indexOf(file);if(i>=0)imageFiles[i]=saved;}if(IS_STANDALONE_HTML)TaggerBrowserLibrary.rememberFile(saved,result.path);return result.path;
}

// Each save owns its source and content; navigation never waits on a global flag.
const tagSaveTasks=new Map(),replacementTagKeys=new Set();let autoSavePaused=false,autoSaveFailedContent='';
window.__tagSaves={holdReplacement(key){replacementTagKeys.add(key);if(key===window.__unsaved?.key())clearTimeout(autoSaveTimer);return ()=>replacementTagKeys.delete(key);},settle(key){return tagSaveTasks.get(key)?.promise||Promise.resolve(true);},resumeAutoSave(){autoSavePaused=false;},get autoSavePaused(){return autoSavePaused;},covers(key,value){const task=tagSaveTasks.get(key);return !!task&&task.serialized===formatPromptTextForSave(value);},get pending(){return tagSaveTasks.size;}};
async function saveCurrentTags({silent=false,advance=false,entry=null}={}){
 if(!entry&&window.__specialWorkflow?.editingRegion?.()){try{window.__specialWorkflow.flushEditor();await TaggerStore.flush();return true;}catch(error){window.__topNotice?.warn('MOSS 태그 저장 실패: '+error.message);return false;}}
 if(!entry&&currentIndex<0)return false;
 if(!entry&&(tagLoadFailed||tagLoadPending)){if(!silent)alert('태그 불러오기가 완료되지 않아 저장할 수 없습니다.');return false;}
 if(!entry&&!selectedDirectoryHandle&&!BridgeWorkingDirectoryActive&&(!IS_STANDALONE_HTML||silent)){if(!silent)alert('이미지 폴더의 저장 권한을 확인하세요.');return false;}
 const sourceFile=entry?.file??imageFiles[currentIndex],sourceFilename=entry?.filename??currentFilename,sourceIndex=entry?-1:currentIndex,sourceDirectory=entry?.directory??(WorkingDirectoryPath||WorkingDirectoryName||''),sourceKey=entry?.key??(window.__unsaved?.key()||sourceDirectory+'|'+getFileRelativePath(sourceFile));
 if(!entry&&replacementTagKeys.has(sourceKey))return false;
 const existing=tagSaveTasks.get(sourceKey);
 if(existing){const ok=await existing.promise;if(!entry&&replacementTagKeys.has(sourceKey))return false;if(entry){if(ok&&entry.value!==existing.serialized)return saveCurrentTags({silent,advance,entry,single:true});return ok;}if(ok&&currentFilename===sourceFilename&&(WorkingDirectoryPath||WorkingDirectoryName||'')===sourceDirectory){const now=window.__tagWeights.applyToText(composePromptWithCustomBoxes());if(formatPromptTextForSave(now)!==existing.serialized)return saveCurrentTags({silent,advance,single:true});}return ok;}
 if(!entry)captureState(sourceFilename);const plain=entry?.value??composePromptWithCustomBoxes(),prompt=entry?entry.value:(window.__tagWeights?.applyToText?.(plain)||plain),snapshot=entry?.snapshot??window.__unsaved?.snapshot();
 const serialized=entry?.value??formatPromptTextForSave(prompt);
 if(!entry&&silent&&(autoSavePaused||window.__unsaved?.needsSave?.(sourceKey,prompt)===false))return false;
 const task={prompt,serialized,promise:null};tagSaveTasks.set(sourceKey,task);saveInProgress=true;
 const sameSource=()=>currentFilename===sourceFilename&&(WorkingDirectoryPath||WorkingDirectoryName||'')===sourceDirectory&&!window.__specialWorkflow?.editingRegion?.();
 task.promise=(async()=>{
  try{
   if(!silent&&sameSource()){saveBtn.disabled=true;saveBtn.title='저장 중...';}
   const savedPath=await writeTagFileBesideImage(sourceFile,prompt,entry);if(!silent)autoSavePaused=false;
   window.__unsaved?.saved(sourceFile,serialized,sourceKey,snapshot,true);
   await window.__taggerActivityLog?.('save',{path:savedPath,auto:!!silent,tagCount:parseTagText(serialized).length,...(entry?{saveOwner:{directory:entry.directory,path:entry.path,name:entry.folderName},saveSnapshot:entry.snapshot}:{} )});
   if((WorkingDirectoryPath||WorkingDirectoryName||'')===sourceDirectory){recognizedTagsByFilename[sourceFilename]=parseTagText(serialized);const key=savedTagSourceKey(sourceFile);if(key)preserveUnmatchedSavedTagFiles.add(key);}
   if(sameSource()){filenameTag.title=savedPath;if(!silent)saveBtn.title='저장됨';}
   if(advance&&userSettings.autoAdvanceAfterSave&&sameSource()&&currentIndex===sourceIndex&&sourceIndex+1<imageFiles.length)queueMicrotask(()=>void loadIndex(sourceIndex+1));
   return true;
  }catch(err){
   if(!silent)console.error('태그 파일 저장 실패:',err);const message=sourceFile.name+' 저장 실패: '+(err?.name==='TimeoutError'||err?.name==='AbortError'?'서버 응답 시간이 초과되었습니다. 다시 저장해 주세요.':err?.message||String(err));
   if(!silent&&!entry)alert(message);else if(silent&&!entry&&!autoSavePaused){autoSavePaused=true;autoSaveFailedContent=serialized;window.__topNotice?.warn('태그 자동 저장에 실패했습니다. 다음 변경 시 다시 시도하며, 저장 버튼으로도 재시도할 수 있습니다.');}return false;
  }finally{
   if(tagSaveTasks.get(sourceKey)===task)tagSaveTasks.delete(sourceKey);saveInProgress=tagSaveTasks.size>0;saveBtn.disabled=false;if(sameSource())saveBtn.title='태그 저장 (Ctrl+S)';window.__unsaved?.update();
  }
 })();return task.promise;
}

function scheduleAutoSaveCurrent() {
      clearTimeout(autoSaveTimer);
      if(autoSavePaused&&formatPromptTextForSave(window.__tagWeights.applyToText(composePromptWithCustomBoxes()))!==autoSaveFailedContent)autoSavePaused=false;
      if (!userSettings.autoSave || autoSavePaused || suppressAutoSave || currentIndex < 0 || (!selectedDirectoryHandle && !BridgeWorkingDirectoryActive)) return;
      autoSaveTimer = setTimeout(() => saveCurrentTags({ silent:true, advance:false }), 2500);
    }

function setSettingsOpen(open) {
      if (!settingsBackdrop) return;
      settingsBackdrop.hidden = !open;
      if (open) {
        if (comfySettingsBackdrop) comfySettingsBackdrop.hidden = true;
        syncSettingsControls();
      }
    }
