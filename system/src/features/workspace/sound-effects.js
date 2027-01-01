(()=>{
  'use strict';
  const priorities={select:1,cancel:2,action:3,warning:4};
  const clips=new Map();
  const lastPlayed=new Map();
  let pending=null,timer=null;
  const volume=()=>{
    const value=Number(userSettings.seVolume??100);
    return Number.isFinite(value)?Math.max(0,Math.min(100,value))/100:1;
  };
  for(const name of Object.keys(priorities)){
    const audio=new Audio(resolveProjectAssetUrl('se/'+name+'.ogg'));
    audio.preload='auto';
    audio.volume=volume();
    clips.set(name,audio);
  }
  function play(name){
    if(volume()===0)return;
    const now=performance.now();
    if(now-(lastPlayed.get(name)??-Infinity)<(name==='warning'?300:45))return;
    lastPlayed.set(name,now);
    const audio=clips.get(name);
    audio.volume=volume();
    audio.currentTime=0;
    audio.play().catch(()=>{});
  }
  function cue(name){
    if(!clips.has(name))return;
    if(!pending||priorities[name]>=priorities[pending])pending=name;
    if(timer!==null)return;
    timer=setTimeout(()=>{
      const sound=pending;
      timer=null;pending=null;
      play(sound);
    },0);
  }
  window.__taggerSound={cue,syncVolume(){for(const audio of clips.values())audio.volume=volume();}};
  const controlSelector='button,input[type=button],input[type=submit],[role=button],[role=tab],summary';
  const disabled=element=>element.matches(':disabled,[aria-disabled="true"]');
  document.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isTrusted)return;
    const control=event.target.closest?.(controlSelector);
    if(control&&disabled(control))cue('warning');
  },true);
  document.addEventListener('click',event=>{
    const control=event.target.closest?.(controlSelector);
    if(!control)return;
    if(disabled(control)){if(event.isTrusted)cue('warning');return;}
    if(control.id==='comfyRunBtn'){if(event.isTrusted)cue('action');return;}
    const label=control.getAttribute('aria-label')||control.title||control.textContent;
    if(control.matches('.assembly-remove,.auto-recommend-temp-remove,.wc-remove,#autoRecommendClearBtn,#discardClear,#generationPreviewClearBtn')
       || /(?:삭제|지우기|없애기|취소|초기화|\bclear\b|\bcancel\b)/i.test(label))cue('cancel');
    else if(event.isTrusted)cue('select');
  },true);
  const feedback=showTagActivationFeedback;
  showTagActivationFeedback=function(tag,mode='on'){
    const result=feedback.apply(this,arguments);
    cue(mode==='off'?'cancel':'select');
    return result;
  };
  const commandNotice=window.showComfyCommandNotice;
  if(typeof commandNotice==='function')window.showComfyCommandNotice=function(options){
    if(['error','warning'].includes(options?.type))cue('warning');
    return commandNotice.apply(this,arguments);
  };
  if(typeof showStatus==='function'){
    const status=showStatus;
    showStatus=function(text,error){
      if(error)cue('warning');
      return status.apply(this,arguments);
    };
  }
  const previewStatus=setGenerationPreviewStatus;
  setGenerationPreviewStatus=function(text,tone){
    if(tone==='error')cue('warning');
    return previewStatus.apply(this,arguments);
  };
})();
