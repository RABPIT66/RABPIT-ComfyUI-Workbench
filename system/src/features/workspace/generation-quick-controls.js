(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const status=$('generationPreviewStatus'),seed=$('generationQuickSeed'),count=$('generationQuickCount');
  const denoise=$('generationQuickDenoise'),denoiseInput=$('ipDenoise');
  const inpaintPreviewTab=document.querySelector('[data-preview-kind="inpaint"]');
  const less=$('generationQuickLess'),more=$('generationQuickMore');
  if(!status||!seed||!count||!less||!more)return;
  const lastSeed={pose:null,inpaint:null};
  const mode=()=>window.__inpaint?.active?'inpaint':'pose';
  const batch=value=>Math.max(1,Math.min(12,Math.round(Number(value)||1)));
  function syncDenoise(){
    denoise.hidden=window.__inpaint.previewKind!=='inpaint';
    const value=denoiseInput.valueAsNumber;
    denoise.textContent='denoise: '+(Number.isFinite(value)?value:'—');
  }
  function seedField(profile,graph=profile?.graph){
    const preferred=profile?.bindings?.sampler?.find(b=>b.node)?.node;
    const inputs=graph?.[preferred]?.inputs;
    const preferredKey=inputs&&['seed','noise_seed'].find(key=>Object.hasOwn(inputs,key));
    if(preferredKey)return {id:preferred,key:preferredKey,value:typeof inputs[preferredKey]==='number'?inputs[preferredKey]:null};
    for(const id of Object.keys(graph||{})){
      const inputs=graph?.[id]?.inputs;
      const key=['seed','noise_seed'].find(key=>typeof inputs?.[key]==='number');
      if(key)return {id,key,value:inputs[key]};
    }
    return null;
  }
  function sync(){
    const workspace=mode(),inpaint=workspace==='inpaint',input=$('ipBatch');
    const quantity=batch(inpaint?input?.value:userSettings.comfyBatchCount);
    count.value=String(quantity);
    less.disabled=quantity<=1||(inpaint&&!input);
    more.disabled=quantity>=12||(inpaint&&!input);
    const profile=inpaint?window.__inpaint.workflowProfile?.():window.__workflow?.workspace==='pose'?window.__workflow.current():null;
    const field=seedField(profile),run=profile?.run;
    const override=window.__workflow?.seedOverride(profile,field?.id);
    const graphMode=field&&profile.seedModes?.[field.id+':'+field.key];
    const seedMode=override||graphMode||(field?.value!=null?'fixed':null);
    const fixed=seedMode==='fixed';
    const initial=override==='increment'?run.samplerSeed:seedMode==='randomize'?null:field?.value;
    const value=fixed?(override?run.samplerSeed:field?.value):lastSeed[workspace]??initial;
    const label='seed: '+(value==null||value===''?'—':value);
    if(seed.textContent!==label)seed.textContent=label;
    seed.classList.toggle('is-fixed',fixed);
    seed.title=fixed?'고정 시드':'마지막으로 전송한 시드 또는 워크플로 시드';
  }
  function step(delta){
    const value=batch(Number(count.value)+delta);
    if(mode()==='inpaint'){
      const input=$('ipBatch');if(!input)return;
      input.value=String(value);
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }else setUserSetting('comfyBatchCount',value);
    sync();
  }
  less.addEventListener('click',()=>step(-1));
  more.addEventListener('click',()=>step(1));
  document.addEventListener('change',event=>{
    if(['ipBatch','ipSeedMode','ipSeed'].includes(event.target.id)||event.target.dataset?.settingKey==='comfyBatchCount')sync();
  });
  window.addEventListener('workflow-profile-updated',sync);
  new MutationObserver(sync).observe(status,{childList:true,characterData:true,subtree:true});
  new MutationObserver(sync).observe($('comfyRunBtn'),{attributes:true,attributeFilter:['data-work-mode']});
  denoiseInput.addEventListener('input',syncDenoise);
  new MutationObserver(syncDenoise).observe(inpaintPreviewTab,{attributes:true,attributeFilter:['aria-selected']});
  window.__generationQuick={seedField,record(profile,graph,inpaint){
    lastSeed[inpaint?'inpaint':'pose']=seedField(profile,graph)?.value??null;
    sync();
  }};
  sync();
  syncDenoise();
})();
