(()=>{
 'use strict';
 if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id),clone=x=>JSON.parse(JSON.stringify(x));
 const STORE_KEY='tagger.i2i',DEFAULT_DENOISE=0.78;
 const TAGGING_SPEC_URL='assets/json/i2i_kagami_4cat_regex.json';
 // Valid 1x1 transparent PNG used only as the unused mask placeholder for bridge upload compatibility.
 const DUMMY_MASK_PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
 const slide=$('sourceSlide'),tabRail=$('stageLeftTabs');
 if(!slide)return;

 // Non-linear similarity (0..100%) <-> denoise (1.00..0.50) curve.
 // Stretches the sensitive 0.75~0.80 denoise band across 40%~65% of slider travel for fine control.
 const SIM_KNOTS=[[0,1.0],[20,0.85],[40,0.80],[65,0.75],[85,0.65],[100,0.50]];
 function clampDenoise(value){
  const n=Number(value);
  return Number.isFinite(n)?Math.round(Math.max(0.5,Math.min(1,n))*1000)/1000:DEFAULT_DENOISE;
 }
 function similarityToDenoise(sim){
  const u=Math.max(0,Math.min(100,Number(sim)||0));
  for(let i=0;i<SIM_KNOTS.length-1;i++){
   const [u0,d0]=SIM_KNOTS[i],[u1,d1]=SIM_KNOTS[i+1];
   if(u<=u1){
    const t=(u-u0)/(u1-u0);
    return clampDenoise(d0+(d1-d0)*t);
   }
  }
  return 0.5;
 }
 function denoiseToSimilarity(denoise){
  const d=clampDenoise(denoise);
  for(let i=0;i<SIM_KNOTS.length-1;i++){
   const [u0,d0]=SIM_KNOTS[i],[u1,d1]=SIM_KNOTS[i+1];
   if(d>=d1){
    const t=(d0-d)/(d0-d1);
    return Math.round(u0+(u1-u0)*t);
   }
  }
  return 100;
 }
 function validImage(ref){
  return ref&&/^[a-f0-9]{64}$/.test(ref.token)
   ?{token:ref.token,name:String(ref.name||'i2i.png').slice(0,256),url:'/api/reference/image?token='+ref.token,width:Number(ref.width)||0,height:Number(ref.height)||0}
   :null;
 }
 function computeOutputSize(img,multiplier=1){
  const w0=Number(img?.width)||0,h0=Number(img?.height)||0;
  if(w0<=0||h0<=0)return null;
  const mult=Number.isFinite(Number(multiplier))&&Number(multiplier)>0?Number(multiplier):1;
  const ratio=w0/h0,basePixels=1024*1024*mult*mult;
  const w=Math.max(64,Math.min(4096,Math.round(Math.sqrt(basePixels*ratio)/16)*16));
  const h=Math.max(64,Math.min(4096,Math.round((w/ratio)/16)*16));
  return {width:w,height:h};
 }

 const DEFAULT_TAG_GROUPS={pose:true,clothing:false,appearance:false};
 function freshTemplateState(){
  return {image:null,enabled:false,denoise:DEFAULT_DENOISE,lockRatio:true,autoTag:true,tagGroups:{...DEFAULT_TAG_GROUPS}};
 }
 function sanitizeTemplateState(raw){
  const base=freshTemplateState();
  if(!raw||typeof raw!=='object')return base;
  base.image=validImage(raw.image);
  base.enabled=typeof raw.enabled==='boolean'?raw.enabled:!!base.image?.token;
  base.denoise=clampDenoise(raw.denoise);
  base.lockRatio=raw.lockRatio!==false;
  base.autoTag=raw.autoTag!==false;
  if(raw.tagGroups&&typeof raw.tagGroups==='object'){
   base.tagGroups={
    pose:raw.tagGroups.pose!==false,
    clothing:!!raw.tagGroups.clothing,
    appearance:!!raw.tagGroups.appearance
   };
  }
  return base;
 }
 function currentTemplateKey(){
  const owner=window.__workspaceOwnership?.currentOwner?.(true);
  if(owner?.key)return owner.key;
  const dir=String(WorkingDirectoryPath||WorkingDirectoryName||'').replace(/\\/g,'/');
  const file=imageFiles?.[currentIndex];
  const path=file?getFileRelativePath(file):'';
  return JSON.stringify([dir,path||'__no_original__']);
 }

 let store={version:6,byTemplate:{}};
 let legacyEntry=null;
 try{
  const saved=JSON.parse(TaggerStore.getItem(STORE_KEY)||'null');
  if(saved&&typeof saved==='object'){
   if(saved.byTemplate&&typeof saved.byTemplate==='object'){
    for(const [k,v] of Object.entries(saved.byTemplate))store.byTemplate[k]=sanitizeTemplateState(v);
   }else if(saved.image||saved.denoise!==undefined){
    legacyEntry=sanitizeTemplateState(saved);
   }
  }
 }catch{}

 let activeTemplateKey='';
 let state=freshTemplateState();
 let uploading=0,epoch=0,cachedToken='',cachedDataUrl='';
 let taggingSpec=null,taggingSpecPromise=null;
 let bridgeCaps={i2iAssets:false,i2iRegexExpand:false},bridgeCapsPromise=null;

 function ensureTemplateState(){
  const key=currentTemplateKey();
  if(key===activeTemplateKey)return false;
  activeTemplateKey=key;
  if(store.byTemplate[key]){
   state=store.byTemplate[key];
  }else if(legacyEntry&&!Object.keys(store.byTemplate).length&&!key.includes('"__no_original__"')){
   state=legacyEntry;
   store.byTemplate[key]=state;
   legacyEntry=null;
   persist();
  }else{
   state=freshTemplateState();
  }
  return true;
 }

 function detectBridgeCaps(){
  if(TaggerPlatform.browser)return Promise.resolve(bridgeCaps);
  if(bridgeCapsPromise)return bridgeCapsPromise;
  bridgeCapsPromise=TaggerIO.fetch('/api/bridge/status',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
   if(data&&typeof data==='object'){
    bridgeCaps={i2iAssets:!!data.i2i_assets,i2iRegexExpand:!!data.i2i_regex_expand};
   }
   return bridgeCaps;
  }).catch(()=>bridgeCaps);
  return bridgeCapsPromise;
 }

 function selectedTagGroupKeys(){
  return ['pose','clothing','appearance'].filter(k=>!!state.tagGroups?.[k]);
 }
 function buildRegexPattern(spec,groups=state.tagGroups){
  if(!spec)return '';
  const keys=['pose','clothing','appearance'].filter(k=>!!groups?.[k]);
  if(!keys.length)return '';
  if(spec.groups){
   const parts=keys.map(k=>spec.groups[k]).filter(Boolean);
   if(!parts.length)return '';
   return '(?:^|,\\s*)('+parts.join('|')+')(?=,|$)';
  }
  return keys.includes('pose')?(spec.regex_pattern||''):'';
 }

 function loadTaggingSpec(){
  if(taggingSpec)return Promise.resolve(taggingSpec);
  if(taggingSpecPromise)return taggingSpecPromise;
  taggingSpecPromise=TaggerIO.fetch(new URL(TAGGING_SPEC_URL,document.baseURI).href).then(async res=>{
   if(!res.ok)throw Error('HTTP '+res.status);
   const data=await res.json();
   if(!data?.regex_pattern)throw Error('i2i 4분류 정규식 설정이 비어 있습니다.');
   taggingSpec=data;
   return data;
  }).catch(()=>null).finally(()=>{taggingSpecPromise=null;});
  return taggingSpecPromise;
 }

 function persist(){
  ensureTemplateState();
  if(state.image?.token||state.enabled||state.denoise!==DEFAULT_DENOISE||!state.lockRatio||!state.autoTag||!state.tagGroups?.pose||state.tagGroups?.clothing||state.tagGroups?.appearance){
   store.byTemplate[activeTemplateKey]=state;
  }else{
   delete store.byTemplate[activeTemplateKey];
  }
  try{TaggerStore.setItem(STORE_KEY,JSON.stringify(store));}catch{}
 }
 function notifySizeChanged(){
  window.dispatchEvent(new Event('workflow-profile-updated'));
 }

 const tabButton=document.createElement('button');
 tabButton.type='button';tabButton.id='i2iButton';tabButton.className='image-slide-tab i2i-tab';
 tabButton.textContent='i2i';tabButton.title='i2i 이미지 및 디노이즈 설정';tabButton.setAttribute('aria-label','i2i 패널 열기');tabButton.setAttribute('aria-expanded','false');
 if($('sourceSlideTab'))$('sourceSlideTab').after(tabButton);else (tabRail||slide).append(tabButton);

 const panel=document.createElement('section');
 panel.id='i2iPanel';panel.className='i2i-panel';panel.hidden=true;panel.setAttribute('aria-label','i2i 설정');
 panel.innerHTML=
  '<header class="i2i-head"><b>i2i</b><span id="i2iStatusPill" class="i2i-status-pill is-off">OFF</span><label class="ui-switch i2i-enable-switch" title="i2i 활성 / 비활성"><input id="i2iEnabledToggle" type="checkbox" role="switch" aria-label="i2i 활성화"><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label></header>'+
  '<div id="i2iDropZone" class="i2i-drop" tabindex="0" role="button" aria-label="i2i 이미지 선택 또는 드롭"><img id="i2iPreview" alt="i2i 입력 이미지" hidden><p id="i2iEmptyHint">이미지를 드래그하거나<br>클릭해서 선택하세요.</p></div>'+
  '<input type="file" id="i2iFile" accept="image/*" hidden>'+
  '<div class="i2i-source-actions"><button type="button" id="i2iBrowse">찾기</button><button type="button" id="i2iUseOriginal">원본 사용</button><button type="button" id="i2iUseGenerated">생성 사용</button></div>'+
  '<p id="i2iMeta"></p>'+
  '<div class="i2i-controls-box">'+
   '<div class="i2i-setting-row"><div class="i2i-setting-label"><span>i2i 비율 고정</span><span id="i2iResolvedSize"></span></div><label class="ui-switch i2i-row-switch" title="출력 해상도를 i2i 이미지 비율에 고정"><input type="checkbox" id="i2iLockRatio" role="switch" aria-label="i2i 비율 고정" checked><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label></div>'+
   '<div class="i2i-denoise"><div class="i2i-denoise-head"><label for="i2iDenoise">원본과 닮은 정도</label><span class="i2i-sim-readout"><output id="i2iDenoiseValue" for="i2iDenoise">50%</output><small id="i2iDenoiseRaw" class="i2i-denoise-raw">0.78</small></span></div><input type="range" id="i2iDenoise" min="0" max="100" step="1" value="50"><div class="i2i-denoise-scale" aria-hidden="true"><span class="is-keep" style="left:0%">원본</span><span class="is-sweet" style="left:35%">핵심</span><span class="is-guide" style="left:60%">구도</span><span style="left:100%">새로</span></div><div id="i2iSimPresets" class="i2i-sim-presets" role="group" aria-label="유사도 빠른 선택"><button type="button" data-sim="80" title="원본 유지 (80% · d 0.68)">유지</button><button type="button" data-sim="50" title="핵심 균형 (50% · d 0.78)">균형</button><button type="button" data-sim="25" title="구도 참고 (25% · d 0.84)">구도</button></div><small id="i2iDenoiseHint"></small></div>'+
   '<div class="i2i-autotag-block">'+
    '<div class="i2i-setting-row i2i-autotag-head"><span>자동 태그 (Kagami)</span><label class="ui-switch i2i-row-switch" title="워크플로 내 Kagami-24k 자동 태그 결합"><input type="checkbox" id="i2iAutoTag" role="switch" aria-label="자동 태그 결합" checked><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label></div>'+
    '<div id="i2iTagGroups" class="i2i-tag-groups" role="group" aria-label="자동 결합 태그 분류">'+
     '<button type="button" class="i2i-group-pill" data-i2i-group="pose" aria-pressed="true" title="인물·인원 · 자세 · 표정 · 신체부위 · 소품">자세·표정</button>'+
     '<button type="button" class="i2i-group-pill" data-i2i-group="clothing" aria-pressed="false" title="복장 · 장신구">복장</button>'+
     '<button type="button" class="i2i-group-pill" data-i2i-group="appearance" aria-pressed="false" title="외형 · 머리 · 눈">외형</button>'+
    '</div>'+
   '</div>'+
  '</div>'+
  '<button type="button" id="i2iOpenWd" disabled>WD 태그 분석</button>'+
  '<p id="i2iStatus" role="status"></p>';
 slide.append(panel);

 function isSam3dPoseProfile(p){
  return Object.values(p?.graph||{}).some(n=>n?.class_type==='SAM3DBody_Predict');
 }
 function boundImageNodeId(p){
  const bound=p?.bindings?.image?.[0]?.node;
  if(bound&&p.graph?.[bound]?.class_type==='LoadImage')return String(bound);
  const predict=Object.values(p?.graph||{}).find(n=>n?.class_type==='SAM3DBody_Predict');
  const ref=predict?.inputs?.image;
  if(Array.isArray(ref)&&p?.graph?.[String(ref[0])]?.class_type==='LoadImage')return String(ref[0]);
  return '';
 }
 function isWorkflowAvailable(profile=null){
  if(window.__workflow?.workspace==='inpaint')return false;
  const p=profile||window.__workflow?.current?.();
  return window.TaggerWorkflowInputs?.kind?.(p)!=='moss';
 }

 function isOpen(){return slide.dataset.i2iOpen==='true';}
 function setOpen(open){
  const allow=open&&isWorkflowAvailable();
  slide.dataset.i2iOpen=allow?'true':'false';
  panel.hidden=!allow;
  tabButton.setAttribute('aria-expanded',String(allow));
  window.__imageUIViewport?.sourceState?.();
  render();
 }

 function isActive(profile=null){
  ensureTemplateState();
  return isWorkflowAvailable(profile)&&!!state.enabled&&!!state.image?.token;
 }

 function currentOutputSize(profile=null){
  ensureTemplateState();
  const targetProfile=profile||window.__workflow?.current?.();
  if(!isWorkflowAvailable(targetProfile))return null;
  const input=profile?.i2iInput||(isActive(targetProfile)?{...state.image,lockRatio:state.lockRatio}:null);
  if(!input?.token||!input.lockRatio)return null;
  const mult=Number(targetProfile?.run?.sizeMultiplier)||1;
  return computeOutputSize(input,mult);
 }

 function setStatus(text){$('i2iStatus').textContent=text||'';}

 function currentWorkflowSteps(){
  const p=window.__workflow?.current?.();
  if(!p)return null;
  const sid=p.bindings?.sampler?.[0]?.node,node=sid?p.graph?.[sid]:null;
  const r=p.run||{};
  const val=Number(r.samplerOverride&&r.samplerSteps!==''&&r.samplerSteps!==undefined?r.samplerSteps:node?.inputs?.steps);
  return Number.isFinite(val)?val:null;
 }
 function isLowStepDenoiseWarn(active){
  if(!active||state.denoise>=0.8)return false;
  const steps=currentWorkflowSteps();
  return steps!==null&&steps<28;
 }
 function simZoneOf(sim){
  if(sim<=0)return 0;
  if(sim<=40)return 1;
  if(sim<=65)return 2;
  return 3;
 }
 function denoiseHint(active){
  if(!active)return 'i2i 비활성 중에는 원본 유사도가 적용되지 않습니다.';
  const sim=denoiseToSimilarity(state.denoise);
  if(isLowStepDenoiseWarn(active))return '유사도 40% 초과(d 0.80 미만)는 28~30 step 이상 권장';
  const tagActive=!!state.autoTag&&selectedTagGroupKeys().length>0;
  if(sim<=0||state.denoise>=1)return tagActive?'0% · 빈 잠재 이미지 (비율·선택 태그만 참조)':'0% · 빈 잠재 이미지 (비율만 참조)';
  if(sim<=40)return '구도 참고 · 저스텝(12+)에서도 안정적인 구간';
  if(sim<=65)return '핵심 균형 (d 0.75~0.80 정밀 조절) · 28+ step 권장';
  return '원본 강하게 유지 · 화풍 변형 주의 (28+ step 권장)';
 }

 function render(){
  ensureTemplateState();
  const available=isWorkflowAvailable();
  tabButton.hidden=!available;
  if(!available&&isOpen()){
   slide.dataset.i2iOpen='false';
   panel.hidden=true;
   tabButton.setAttribute('aria-expanded','false');
   window.__imageUIViewport?.sourceState?.();
  }
  const img=state.image,hasImage=!!img?.token,active=available&&hasImage&&!!state.enabled;
  const sim=denoiseToSimilarity(state.denoise),zone=simZoneOf(sim);
  tabButton.classList.toggle('has-i2i',active);
  tabButton.classList.toggle('is-disabled-i2i',!active);
  tabButton.classList.toggle('is-open',available&&isOpen());
  tabButton.setAttribute('aria-expanded',String(available&&isOpen()));
  panel.hidden=!available||!isOpen();
  panel.classList.toggle('is-disabled',!active);

  const pill=$('i2iStatusPill');
  pill.textContent=active?('ON · '+sim+'%'):'OFF';
  pill.title=active?('원본 유사도 '+sim+'% (denoise '+state.denoise.toFixed(2)+')'):'i2i 비활성';
  pill.classList.toggle('is-active',active);
  pill.classList.toggle('is-off',!active);

  const toggle=$('i2iEnabledToggle');
  toggle.checked=active;
  toggle.disabled=!hasImage||!!uploading;

  const preview=$('i2iPreview');
  preview.hidden=!hasImage;
  preview.classList.toggle('is-inactive',hasImage&&!active);
  $('i2iEmptyHint').hidden=hasImage;
  if(hasImage){if(preview.getAttribute('src')!==img.url)preview.src=img.url;}else preview.removeAttribute('src');
  $('i2iMeta').textContent=hasImage?(img.name+(img.width&&img.height?' ('+img.width+'×'+img.height+')':'')+(active?'':' · 비활성')):'현재 템플릿의 i2i 이미지 없음 (일반 생성)';

  $('i2iLockRatio').checked=!!state.lockRatio;
  $('i2iLockRatio').disabled=!active;
  const outSize=active&&state.lockRatio?currentOutputSize():null;
  $('i2iResolvedSize').textContent=outSize?(outSize.width+'×'+outSize.height):'';

  $('i2iAutoTag').checked=!!state.autoTag;
  $('i2iAutoTag').disabled=!active;
  const tagGroupHost=$('i2iTagGroups');
  tagGroupHost.classList.toggle('is-muted',!active||!state.autoTag);
  for(const btn of tagGroupHost.querySelectorAll('[data-i2i-group]')){
   const key=btn.dataset.i2iGroup;
   const on=!!state.autoTag&&!!state.tagGroups?.[key];
   btn.setAttribute('aria-pressed',String(on));
   btn.disabled=!active;
  }

  $('i2iDenoise').value=String(100-sim);
  $('i2iDenoise').disabled=!active;
  $('i2iDenoiseValue').textContent=sim+'%';
  $('i2iDenoiseValue').dataset.zone=String(zone);
  $('i2iDenoiseRaw').textContent='d '+state.denoise.toFixed(2);
  const warn=isLowStepDenoiseWarn(active);
  $('i2iDenoiseValue').classList.toggle('is-warn',warn);
  $('i2iDenoiseHint').textContent=denoiseHint(active);
  $('i2iDenoiseHint').classList.toggle('is-warn',warn);
  const presetsHost=$('i2iSimPresets');
  presetsHost.classList.toggle('is-muted',!active);
  const presetBtns=[...presetsHost.querySelectorAll('[data-sim]')];
  presetBtns.forEach((btn,i)=>{
   const match=(i===0&&zone===3)||(i===1&&zone===2)||(i===2&&zone===1);
   btn.classList.toggle('is-active',active&&match);
   btn.disabled=!active;
  });
  window.__workflow?.checkSamplerCompatibility?.();
  $('i2iUseOriginal').disabled=!!uploading||!previewImg?.naturalWidth;
  $('i2iUseGenerated').disabled=!!uploading||!window.__generationActions?.selected()?.url;
  $('i2iBrowse').disabled=!!uploading;
  $('i2iOpenWd').disabled=!hasImage||!!uploading;
 }

 async function imageFrom(url){const img=new Image();img.src=url;await img.decode();return img;}
 function imageToPngDataUrl(img){
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  const scale=Math.min(1,4096/Math.max(1,w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
 }
 async function ensureDataUrl(){
  if(!state.image?.token)return '';
  if(cachedToken===state.image.token&&cachedDataUrl.startsWith('data:image/png;base64,'))return cachedDataUrl;
  const img=await imageFrom(state.image.url);
  if(!state.image.width||!state.image.height){state.image.width=img.naturalWidth;state.image.height=img.naturalHeight;persist();}
  const dataUrl=imageToPngDataUrl(img);
  cachedToken=state.image.token;cachedDataUrl=dataUrl;
  return dataUrl;
 }
 async function saveImage(img,name,ticket=++epoch){
  ensureTemplateState();
  const targetKey=activeTemplateKey,targetState=state;
  uploading++;setStatus('i2i 이미지를 불러오는 중…');render();
  try{
   if(TaggerPlatform.browser)throw Error('i2i 생성에는 로컬 브리지가 필요합니다.');
   const dataUrl=imageToPngDataUrl(img);
   const reply=await TaggerIO.json('/api/reference/upload',{name:name||'i2i.png',image:dataUrl});
   if(ticket!==epoch)return;
   targetState.image=validImage(reply.reference);
   targetState.enabled=!!targetState.image?.token;
   cachedToken=targetState.image?.token||'';cachedDataUrl=targetState.image?.token?dataUrl:'';
   store.byTemplate[targetKey]=targetState;
   try{TaggerStore.setItem(STORE_KEY,JSON.stringify(store));}catch{}
   if(currentTemplateKey()===targetKey)notifySizeChanged();
   setStatus('');
   render();
  }catch(err){
   setStatus(err?.message||String(err));
  }finally{
   uploading--;render();
  }
 }
 async function useFile(file){
  if(!file)return;
  if(!(file.type?.startsWith('image/')||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name))){setStatus('이미지 파일을 선택하세요.');return;}
  const ticket=++epoch,url=URL.createObjectURL(file);
  uploading++;render();
  try{await saveImage(await imageFrom(url),file.name,ticket);}
  catch(err){setStatus(err?.message||String(err));}
  finally{uploading--;URL.revokeObjectURL(url);render();}
 }

 function openWd(){
  if(!state.image?.token)return;
  if(window.__wdTagger?.openI2i)window.__wdTagger.openI2i();
  else $('wdOpen')?.click();
 }

 tabButton.onclick=()=>setOpen(!isOpen());
 window.addEventListener('tagger:i2i-panel-sync',render);
 $('i2iBrowse').onclick=()=>$('i2iFile').click();
 $('i2iDropZone').onclick=()=>$('i2iFile').click();
 $('i2iDropZone').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('i2iFile').click();}};
 $('i2iFile').onchange=e=>{const f=e.target.files?.[0];e.target.value='';void useFile(f);};
 $('i2iDropZone').addEventListener('dragover',e=>{e.preventDefault();$('i2iDropZone').classList.add('is-dragging');});
 $('i2iDropZone').addEventListener('dragleave',()=>$('i2iDropZone').classList.remove('is-dragging'));
 $('i2iDropZone').addEventListener('drop',e=>{e.preventDefault();$('i2iDropZone').classList.remove('is-dragging');void useFile(e.dataTransfer?.files?.[0]);});
 document.addEventListener('paste',e=>{
  if(!isOpen())return;
  const file=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'))?.getAsFile();
  if(file){e.preventDefault();void useFile(file);}
 });
 $('i2iUseOriginal').onclick=()=>{if(previewImg?.naturalWidth)void saveImage(previewImg,currentFilename||'original.png');};
 $('i2iUseGenerated').onclick=async()=>{
  const item=window.__generationActions?.selected();
  if(!item?.url){setStatus('생성 이미지를 먼저 선택하세요.');return;}
  try{await saveImage(await imageFrom(item.url),item.label||'generated.png');}catch(err){setStatus(err?.message||String(err));}
 };
 $('i2iEnabledToggle').onchange=()=>{
  if(!state.image?.token){$('i2iEnabledToggle').checked=false;return;}
  state.enabled=$('i2iEnabledToggle').checked;
  persist();notifySizeChanged();
  setStatus(state.enabled?'':'i2i 비활성 · 일반 생성 모드');
  render();
 };
 $('i2iLockRatio').onchange=()=>{state.lockRatio=$('i2iLockRatio').checked;persist();notifySizeChanged();render();};
 $('i2iAutoTag').onchange=()=>{
  state.autoTag=$('i2iAutoTag').checked;
  if(state.autoTag&&!selectedTagGroupKeys().length)state.tagGroups.pose=true;
  persist();render();
 };
 for(const btn of $('i2iTagGroups').querySelectorAll('[data-i2i-group]')){
  btn.onclick=()=>{
   const key=btn.dataset.i2iGroup;
   if(!state.autoTag){
    state.autoTag=true;
    state.tagGroups={pose:false,clothing:false,appearance:false,[key]:true};
   }else{
    state.tagGroups[key]=!state.tagGroups[key];
    if(!selectedTagGroupKeys().length)state.autoTag=false;
   }
   persist();render();
  };
 }
 $('i2iDenoise').oninput=()=>{
  ensureTemplateState();
  const pos=Math.max(0,Math.min(100,Math.round($('i2iDenoise').valueAsNumber||0)));
  const sim=100-pos;
  state.denoise=similarityToDenoise(sim);
  const active=isActive(),warn=isLowStepDenoiseWarn(active),zone=simZoneOf(sim);
  $('i2iDenoiseValue').textContent=sim+'%';
  $('i2iDenoiseValue').dataset.zone=String(zone);
  $('i2iDenoiseValue').classList.toggle('is-warn',warn);
  $('i2iDenoiseRaw').textContent='d '+state.denoise.toFixed(2);
  $('i2iStatusPill').textContent=active?('ON · '+sim+'%'):'OFF';
  $('i2iDenoiseHint').textContent=denoiseHint(active);
  $('i2iDenoiseHint').classList.toggle('is-warn',warn);
  const presetBtns=[...$('i2iSimPresets').querySelectorAll('[data-sim]')];
  presetBtns.forEach((btn,i)=>btn.classList.toggle('is-active',active&&((i===0&&zone===3)||(i===1&&zone===2)||(i===2&&zone===1))));
  window.__workflow?.checkSamplerCompatibility?.();
 };
 $('i2iDenoise').onchange=()=>{ensureTemplateState();const pos=Math.max(0,Math.min(100,Math.round($('i2iDenoise').valueAsNumber||0)));state.denoise=similarityToDenoise(100-pos);persist();render();};
 $('i2iSimPresets').addEventListener('click',e=>{
  const btn=e.target.closest('[data-sim]');
  if(!btn||btn.disabled)return;
  ensureTemplateState();
  state.denoise=similarityToDenoise(Number(btn.dataset.sim));
  persist();render();
 });
 $('i2iOpenWd').onclick=openWd;

 function syncTemplate(){
  if(ensureTemplateState()){
   render();
   notifySizeChanged();
  }else{
   render();
  }
 }
 if(typeof loadIndex==='function'){
  const origLoadIndex=loadIndex;
  loadIndex=async function(){
   const result=await origLoadIndex.apply(this,arguments);
   syncTemplate();
   return result;
  };
 }
 if(typeof loadSelectedFolderFiles==='function'){
  const origLoadFiles=loadSelectedFolderFiles;
  loadSelectedFolderFiles=async function(){
   const result=await origLoadFiles.apply(this,arguments);
   syncTemplate();
   return result;
  };
 }

 previewImg?.addEventListener('load',render);
 new MutationObserver(render).observe(previewImg,{attributes:true,attributeFilter:['src','style']});
 window.addEventListener('workflow-profile-updated',render);
 $('sizeMultiplier')?.addEventListener('change',render);

 function findVaeLink(graph,samplerId){
  const decodes=Object.entries(graph).filter(([,n])=>n?.class_type==='VAEDecode'&&Array.isArray(n.inputs?.vae));
  const preferred=decodes.find(([,n])=>Array.isArray(n.inputs?.samples)&&String(n.inputs.samples[0])===String(samplerId));
  if(preferred)return clone(preferred[1].inputs.vae);
  if(decodes[0])return clone(decodes[0][1].inputs.vae);
  const loader=Object.entries(graph).find(([,n])=>n?.class_type==='VAELoader');
  if(loader)return [loader[0],0];
  const ckpt=Object.entries(graph).find(([,n])=>/CheckpointLoader/i.test(String(n?.class_type||'')));
  if(ckpt)return [ckpt[0],2];
  return null;
 }

 function attachKagami4CatNodes(p,graph,imageNodeId,spec){
  if(!spec?.regex_pattern||!imageNodeId||!graph[imageNodeId])return;
  const posBindings=(p.bindings?.positive||[]).filter(b=>b?.node&&graph[b.node]);
  if(!posBindings.length)return;
  // 4-step in-workflow chain: Kagami-24k -> RegexExtract (4 categories) -> RegexReplace (\n -> ", ") -> StringConcatenate -> Positive node
  graph.tagger_i2i_kagami={
   class_type:'WorkbenchKagami24kTagger',
   inputs:{
    image:[imageNodeId,0],
    model_path:spec.model_path,
    tags_path:spec.tags_path,
    threshold:Number(spec.threshold)||0.22,
    replace_underscore:true
   },
   _meta:{title:'Kagami-24k 태그 분석 (i2i)'}
  };
  graph.tagger_i2i_regex_extract={
   class_type:'RegexExtract',
   inputs:{
    string:['tagger_i2i_kagami',0],
    regex_pattern:spec.regex_pattern,
    mode:'All Matches',
    case_insensitive:true,
    multiline:false,
    dotall:false,
    group_index:1
   },
   _meta:{title:'4분류(자세·표정·신체·소품) Regex 선별'}
  };
  graph.tagger_i2i_regex_replace={
   class_type:'RegexReplace',
   inputs:{
    string:['tagger_i2i_regex_extract',0],
    regex_pattern:'\\n',
    replace:', ',
    case_insensitive:true,
    multiline:false,
    dotall:false,
    count:0
   },
   _meta:{title:'선별 태그 쉼표 결합'}
  };
  let concatIndex=0;
  for(const binding of posBindings){
   const node=graph[binding.node];
   const fields=binding.input==='__sdxl_text__'?['text_g','text_l']:[binding.input].filter(Boolean);
   for(const field of fields){
    if(!Object.hasOwn(node.inputs||{},field))continue;
    const concatId=concatIndex?'tagger_i2i_concat_'+concatIndex:'tagger_i2i_concat';
    concatIndex++;
    graph[concatId]={
     class_type:'StringConcatenate',
     inputs:{
      string_a:clone(node.inputs[field]),
      string_b:['tagger_i2i_regex_replace',0],
      delimiter:', '
     },
     _meta:{title:'사용자 프롬프트 + 4분류 태그 결합'}
    };
    node.inputs[field]=[concatId,0];
   }
  }
 }

 function applyToGraph(p,graph){
  const input=p?.i2iInput;
  if(!input?.token||!input.enabled||!isWorkflowAvailable(p))return graph;
  const samplerId=p.bindings?.sampler?.[0]?.node;
  const sampler=samplerId?graph[samplerId]:null;
  if(!sampler)throw Error('KSampler 노드를 찾을 수 없어 i2i를 적용할 수 없습니다.');
  const denoise=clampDenoise(input.denoise);
  const needsImage=denoise<1||!!input.autoTag;
  const target=input.lockRatio
   ?(computeOutputSize(input,Number(p.run?.sizeMultiplier)||1)||window.__workflow?.sizes?.(p))
   :window.__workflow?.sizes?.(p);

  const existingImageNode=input.imageNode&&graph[input.imageNode]?.class_type==='LoadImage'?input.imageNode:'';
  let imageNodeId=existingImageNode;
  if(needsImage){
   if(existingImageNode){
    graph[existingImageNode].inputs.image='tagger_i2i/'+input.token+'.png';
   }else{
    imageNodeId='tagger_i2i_image';
    graph.tagger_i2i_image={class_type:'LoadImage',inputs:{image:'tagger_i2i/'+input.token+'.png'},_meta:{title:'i2i 입력 이미지'}};
   }
   if(!input.fastBridge){
    graph.tagger_i2i_mask={class_type:'LoadImage',inputs:{image:'tagger_i2i/mask.png'}};
   }
  }

  if(denoise>=1){
   // When denoise is 1.0, feed an empty latent to KSampler (keeping LoadImage for Kagami-24k if autoTag is ON).
   const latentRef=sampler.inputs?.latent_image;
   const existingEmpty=Array.isArray(latentRef)&&/^Empty.*Latent/i.test(String(graph[String(latentRef[0])]?.class_type||''))?graph[String(latentRef[0])]:null;
   if(existingEmpty){
    if(target?.width>0&&target?.height>0){existingEmpty.inputs.width=target.width;existingEmpty.inputs.height=target.height;}
   }else{
    graph.tagger_i2i_empty_latent={class_type:'EmptyLatentImage',inputs:{width:target?.width||1024,height:target?.height||1024,batch_size:1}};
    sampler.inputs.latent_image=['tagger_i2i_empty_latent',0];
   }
   sampler.inputs.denoise=1;
  }else if(existingImageNode){
   if(target?.width>0&&target?.height>0){
    for(const node of Object.values(graph)){
     if(node?.class_type==='SAM3DBody_Render'){node.inputs.width=target.width;node.inputs.height=target.height;}
     else if(node?.class_type==='ImageScale'&&Array.isArray(node.inputs?.image)&&String(node.inputs.image[0])===existingImageNode){
      node.inputs.width=target.width;node.inputs.height=target.height;node.inputs.crop=input.lockRatio?'disabled':'center';
     }
    }
   }
   sampler.inputs.denoise=denoise;
  }else{
   const vaeLink=findVaeLink(graph,samplerId);
   if(!vaeLink)throw Error('워크플로에서 VAE 노드를 찾을 수 없어 i2i를 적용할 수 없습니다.');
   let sourceLink=[imageNodeId,0];
   if(target?.width>0&&target?.height>0){
    graph.tagger_i2i_scale={class_type:'ImageScale',inputs:{image:sourceLink,upscale_method:'lanczos',width:target.width,height:target.height,crop:input.lockRatio?'disabled':'center'},_meta:{title:'i2i 이미지 크기 조정'}};
    sourceLink=['tagger_i2i_scale',0];
   }
   graph.tagger_i2i_encode={class_type:'VAEEncode',inputs:{pixels:sourceLink,vae:vaeLink},_meta:{title:'VAE 인코드 (i2i)'}};
   sampler.inputs.latent_image=['tagger_i2i_encode',0];
   sampler.inputs.denoise=denoise;
  }

  if(input.autoTag&&input.taggingSpec)attachKagami4CatNodes(p,graph,imageNodeId,input.taggingSpec);
  return graph;
 }

 window.__i2i={
  active:isActive,
  isSam3dPose:isSam3dPoseProfile,
  current:()=>({image:state.image?clone(state.image):null,enabled:!!state.enabled,denoise:state.denoise,lockRatio:!!state.lockRatio,autoTag:!!state.autoTag,tagGroups:{...state.tagGroups}}),
  outputSize:currentOutputSize,
  async prepare(){
   if(!isActive())return;
   if(uploading)throw Error('i2i 이미지 저장이 끝난 뒤 생성하세요.');
   const caps=await detectBridgeCaps();
   if(!caps.i2iAssets)await ensureDataUrl();
   if(state.autoTag&&selectedTagGroupKeys().length)await loadTaggingSpec();
  },
  capture(p=null){
   const profile=p||window.__workflow?.current?.();
   if(!isWorkflowAvailable(profile))return null;
   if(!isActive(profile)){
    if(isSam3dPoseProfile(profile)){setOpen(true);throw Error('SAM3D 포즈 i2i 워크플로에는 좌측 i2i 탭에서 이미지를 먼저 지정하세요.');}
    return null;
   }
   if(uploading)throw Error('i2i 이미지 저장이 끝난 뒤 생성하세요.');
   const denoise=clampDenoise(state.denoise);
   const keys=selectedTagGroupKeys();
   const useServerRegex=!!bridgeCaps.i2iRegexExpand&&!!taggingSpec&&keys.length>0;
   const pattern=state.autoTag?(useServerRegex?('__TAGGER_I2I_GROUPS__:'+keys.join(',')):buildRegexPattern(taggingSpec,state.tagGroups)):'';
   const autoTag=!!pattern;
   const needsImage=denoise<1||autoTag;
   const fastBridge=!!bridgeCaps.i2iAssets;
   const imageNode=isSam3dPoseProfile(profile)?(boundImageNodeId(profile)||'tagger_i2i_image'):'tagger_i2i_image';
   return {
    enabled:true,
    token:state.image.token,
    name:state.image.name,
    width:state.image.width,
    height:state.image.height,
    denoise,
    lockRatio:!!state.lockRatio,
    autoTag,
    fastBridge,
    tagGroups:{...state.tagGroups},
    taggingSpec:autoTag?{model_path:taggingSpec.model_path,tags_path:taggingSpec.tags_path,threshold:taggingSpec.threshold,regex_pattern:pattern}:null,
    imageNode,
    dataUrl:!fastBridge&&needsImage&&cachedToken===state.image.token?cachedDataUrl:''
   };
  },
  apply:applyToGraph,
  payload(p){
   if(!p?.i2iInput?.token||!p.i2iInput.enabled)return {};
   const needsImage=clampDenoise(p.i2iInput.denoise)<1||!!p.i2iInput.autoTag;
   if(!needsImage)return {};
   const imageNode=p.i2iInput.imageNode||'tagger_i2i_image';
   if(p.i2iInput.fastBridge){
    return {i2i_assets:{image_node:imageNode,token:p.i2iInput.token}};
   }
   if(p.i2iInput.dataUrl&&p.i2iInput.dataUrl.startsWith('data:image/png;base64,')){
    return {inpaint_assets:{image_node:imageNode,mask_node:'tagger_i2i_mask',image:p.i2iInput.dataUrl,mask:DUMMY_MASK_PNG}};
   }
   return {i2i_assets:{image_node:imageNode,token:p.i2iInput.token}};
  },
  open:()=>setOpen(true),
  close:()=>setOpen(false),
  syncTemplate,
  remapTemplate(oldKey,newKey){
   if(!oldKey||!newKey||oldKey===newKey)return;
   if(store.byTemplate[oldKey]){
    store.byTemplate[newKey]=store.byTemplate[oldKey];
    delete store.byTemplate[oldKey];
    if(activeTemplateKey===oldKey)activeTemplateKey=newKey;
    try{TaggerStore.setItem(STORE_KEY,JSON.stringify(store));}catch{}
   }
  }
 };

 void detectBridgeCaps();
 void loadTaggingSpec();
 if(state.image?.token)void detectBridgeCaps().then(caps=>{if(!caps.i2iAssets)return ensureDataUrl();}).then(()=>{render();notifySizeChanged();}).catch(()=>{});
 render();
})();
