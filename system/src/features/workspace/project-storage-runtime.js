
(()=>{
  "use strict";
  if (!window.__taggerCoreReady) return;

  function applyBootLogs(saved){
    window.__taggerLogs?.restore(saved);
  }

  async function useWorkdirPayload(data){
    if(data?.cancelled)return true;
    if(!data?.ok || !Array.isArray(data.files))return false;

    BridgeWorkingDirectoryActive=true;
    WorkingDirectoryName=String(data.name||"folder");
    WorkingDirectoryPath=String(data.path||"");
    selectedDirectoryHandle=null;
    fileRelativePathMap=new WeakMap();
    fileHandleByPath=new Map();

    await loadSelectedFolderFiles(FilesFromManifest(data.files));
    return true;
  }

  let workdirPicker=null;
  async function selectWorkingDirectory(){
    if(IS_STANDALONE_HTML)return false;
    try{
      const response=await TaggerIO.fetch("/api/workdir/select",{
        method:"POST",
        headers:{"Content-Type":"application/json; charset=utf-8"},
        body:"{}",
        cache:"no-store"
      });
      if(response.status===404)return false;
      const data=await response.json().catch(()=>({}));
      if(!response.ok || data?.ok===false){
        alert(data?.error||`작업 폴더를 열 수 없습니다. HTTP ${response.status}`);
        return true;
      }
      if(data.cancelled)return true;
      LastImagePath="";
      return await useWorkdirPayload(data);
    }catch(err){
      console.warn("브리지 작업 폴더 선택 실패, 브라우저 선택기로 전환:",err);
      return false;
    }
  }
  window._SelectWorkingDirectory=()=>{
    if(!workdirPicker)workdirPicker=selectWorkingDirectory().finally(()=>{workdirPicker=null;});
    return workdirPicker;
  };

  async function bootstrap(){
    if(IS_STANDALONE_HTML)return;
    try{
      const response=await TaggerIO.fetch("/api/storage/bootstrap",{cache:"no-store"});
      if(!response.ok)return;
      const data=await response.json();
      if(!data?.ok)return;

      if(data.settings && typeof data.settings==="object"){
        userSettings=normalizeTagSavePolicy(data.settings);
        // Materialize every current setting into user_data/settings.json,
        // including defaults that have never been manually changed.
        persistUserSettings();
      }
      if(data.custom_prompt_presets && typeof data.custom_prompt_presets==="object"){
        customPromptPresets={...data.custom_prompt_presets};
      }
      applyBootLogs(data.tag_logs);
      LastImagePath=String(data.files?.last_image_path||"");

      applySettingsVisualState();
      renderCustomPromptPresetOptions?.();
      refreshAssemblyTranslationLabels?.();
      window.__taggerLogs?.render();

      if(userSettings.autoOpenLastDirectory!==false && data.files?.last_working_directory){
        const manifestRes=await TaggerIO.fetch("/api/workdir/manifest",{cache:"no-store"});
        const manifest=await manifestRes.json().catch(()=>({}));
        if(manifestRes.ok && manifest?.available){
          await useWorkdirPayload(manifest);
        }
      }
    }catch(err){
      console.warn("프로젝트 저장 데이터 초기화 실패:",err);
    }
  }

  bootstrap();
  // Scores are available before the user opens an image folder.
  loadRecommendationData();
})();
