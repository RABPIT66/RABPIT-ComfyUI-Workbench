
(()=>{
  "use strict";
  if (!window.__taggerCoreReady) return;

  const histories=new Map();
  const MAX_HISTORY=120;
  const positivePromptFields=['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom'];
  let restoring=false;
  let captureTimer=0;

  function cloneState(value){
    if(value==null)return value;
    try{return structuredClone(value);}catch(_){}
    return JSON.parse(JSON.stringify(value));
  }

  function historyKey(){
    if(window.__specialWorkflow?.editKey?.())return window.__specialWorkflow.editKey();
    if(window.__inpaint?.active)return "__inpaint__";
    try{
      const key=typeof currentImageLogKey==="function"?currentImageLogKey():"";
      if(key)return key;
    }catch(_){}
    return String(currentFilename||"");
  }

  function captureUndoState(){
    if(!currentFilename)return null;
    try{
      captureState(currentFilename);
      const state=cloneState(stateByFilename?.[currentFilename]);
      if(!state)return null;
      state.positivePromptFields=Object.fromEntries(positivePromptFields.map(key=>[key,String(userSettings[key]||'')]));

      // Card draw order/hand is not an edit target for Ctrl+Z.
      // Keep selected-card metadata, but omit the current draw-game state.
      if(state.tagCardGameRecommendations && typeof state.tagCardGameRecommendations==="object"){
        delete state.tagCardGameRecommendations.game;
      }
      if(state.tagCardGameCardPreview && typeof state.tagCardGameCardPreview==="object"){
        delete state.tagCardGameCardPreview.game;
      }
      return state;
    }catch(err){
      console.warn("Undo 상태 캡처 실패:",err);
      return null;
    }
  }

  function fingerprint(state){
    try{return JSON.stringify(state);}catch(_){return"";}
  }

  function getHistory(){
    const key=historyKey();
    if(!key)return null;
    if(!histories.has(key))histories.set(key,{past:[],future:[],last:""});
    return histories.get(key);
  }

  function commitCurrentState(){
    if(restoring)return;
    const state=captureUndoState();
    if(!state)return;
    const hist=getHistory();
    if(!hist)return;
    const fp=fingerprint(state);
    if(!fp||fp===hist.last)return;
    hist.past.push(state);
    if(hist.past.length>MAX_HISTORY)hist.past.splice(0,hist.past.length-MAX_HISTORY);
    hist.future.length=0;
    hist.last=fp;
  }

  function scheduleCapture(){
    if(restoring)return;
    clearTimeout(captureTimer);
    captureTimer=setTimeout(commitCurrentState,0);
  }

  function currentCardGameState(){
    if(!currentFilename)return null;
    try{
      captureState(currentFilename);
      const state=stateByFilename?.[currentFilename];
      return cloneState(state?.tagCardGameRecommendations?.game || state?.tagCardGameCardPreview?.game || null);
    }catch(_){return null;}
  }

  function restoreUndoState(snapshot){
    if(!snapshot)return;
    restoring=true;
    clearTimeout(captureTimer);
    try{
      const state=cloneState(snapshot);
      if(state.positivePromptFields&&positivePromptFields.some(key=>userSettings[key]!==state.positivePromptFields[key])){
        Object.assign(userSettings,state.positivePromptFields);
        syncCustomPromptSidebarFromSettings();
        persistUserSettings();
      }
      const game=currentCardGameState();
      if(game){
        if(!state.tagCardGameRecommendations)state.tagCardGameRecommendations={};
        state.tagCardGameRecommendations.game=game;
      }
      applyState(state);
      if(currentFilename)captureState(currentFilename);
      scheduleRecommendations?.();
      renderRecommendationPanels?.();
    }finally{
      restoring=false;
    }
  }

  function seedHistoryIfNeeded(){
    const hist=getHistory();
    if(!hist||hist.past.length)return;
    const state=captureUndoState();
    if(!state)return;
    hist.past=[state];
    hist.future=[];
    hist.last=fingerprint(state);
  }

  function undo(){
    seedHistoryIfNeeded();
    commitCurrentState();
    const hist=getHistory();
    if(!hist||hist.past.length<=1)return false;
    const current=hist.past.pop();
    hist.future.push(current);
    const target=hist.past[hist.past.length-1];
    hist.last=fingerprint(target);
    restoreUndoState(target);
    return true;
  }

  function redo(){
    seedHistoryIfNeeded();
    const hist=getHistory();
    if(!hist||!hist.future.length)return false;
    const target=hist.future.pop();
    hist.past.push(target);
    hist.last=fingerprint(target);
    restoreUndoState(target);
    return true;
  }

  // Wrap the final renderPrompt so all normal tag edits get a snapshot.
  const previousRenderPrompt=renderPrompt;
  renderPrompt=function renderPromptUndo(){
    const result=previousRenderPrompt.apply(this,arguments);
    scheduleCapture();
    return result;
  };

  // Safety net for edits that update state without directly invoking renderPrompt.
  document.addEventListener("click",scheduleCapture,false);
  document.addEventListener("change",scheduleCapture,false);
  document.addEventListener("input",scheduleCapture,false);
  document.addEventListener("contextmenu",scheduleCapture,false);

  document.addEventListener("keydown",(event)=>{
    if(!(event.ctrlKey||event.metaKey))return;
    if(String(event.key||"").toLowerCase()!=="z")return;

    if(window.__specialWorkflow?.handleCanvasUndo?.(event))return;
    const target=event.target;
    if(target?.id==='ipCanvas')return;
    const isSearchInput=target instanceof HTMLInputElement && (
      target.type==="search" ||
      /search/i.test(target.id||"") ||
      /search/i.test(target.className||"")
    );
    if(isSearchInput||target.closest?.('#customForm,#customTagEdit'))return; // keep native text undo inside tag inputs

    const did=event.shiftKey?redo():undo();
    if(!did)return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);

  window.__tagUndoRedo={undo,redo,commit:commitCurrentState,clear:()=>histories.clear()};
  setTimeout(seedHistoryIfNeeded,0);
})();
