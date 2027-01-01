(()=>{'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),M=TaggerInpaintModel,template=window.TaggerInpaintWorkflow,clone=x=>JSON.parse(JSON.stringify(x)),customKeys=['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom','customPromptNegative'],key='tagger.inpaint',virtualName='__inpaint__.prompt.txt';
let active=false,switching=false,poseSnapshot=null,poseFilename='',poseTagText='',inpaintTags={state:defaultState(),custom:Object.fromEntries(customKeys.map(k=>[k,'']))},prefs={strength:1,start:0,end:1,denoise:.9,batchCount:1,expand:0,tapered:true,brushBlend:'accumulate',bindings:{...M.defaults}},persistTimer=0;
try{const saved=JSON.parse(TaggerStore.getItem(key)||'null');if(saved?.tags?.state)inpaintTags=saved.tags;if(saved?.prefs)prefs={...prefs,...saved.prefs};}catch{}
if(userSettings.inpaintMask)prefs={...prefs,...clone(userSettings.inpaintMask)};if(prefs.savePath==='RABPIT ComfyUI Workbench/image')prefs.savePath='RABPIT ComfyUI Workbench/0';let lastSavedPrefs=JSON.stringify(prefs);
let sourceOwnerInpaintSettings=null;let source=null,mask=null,history=[],future=[],drawing=false,lastPoint=null,painting=false,busy=false,promptId=null,cancelled=false,loadingSource=false,lastPicked=null,sourceToken=null,sourceHash=null,sourceThumb=null,sourceItem=null,sourceHasDirectory=false,maskWrite=Promise.resolve(),maskSaveStarted=false;
const tabs=document.createElement('div');tabs.className='ip-work-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','이미지 작업 모드');tabs.innerHTML='<button id="ipPoseTab" type="button" role="tab" aria-selected="true">이미지 생성</button><button id="ipInpaintTab" type="button" role="tab" aria-selected="false">인페인트</button>';document.querySelector('.example-head-main').prepend(tabs);
const paintButton=document.createElement('button');paintButton.type='button';paintButton.id='ipPaint';paintButton.className='hud-toggle';paintButton.textContent='페인트';paintButton.setAttribute('aria-pressed','false');document.querySelector('.example-head-actions').append(paintButton);
const work=document.createElement('div');work.id='ipWorkspace';work.innerHTML=`<aside class="ip-settingsInpaint" aria-label="인페인트 설정"><header><b>인페인트 설정</b></header><section><div class="ip-source-tools"><button id="ipUpload">이미지 업로드</button><button id="ipChoose">이미지 찾기</button><input id="ipFile" type="file" accept="image/*" hidden></div><div id="ipSourceInfo" class="ip-note">이미지를 선택하세요. 우측 미리보기에서도 선택할 수 있습니다.</div></section><section><h3>Anima LLLite</h3><label>strength<input id="ipStrength" type="number" min="0" max="10" step="0.05"></label><label>start_percent<input id="ipStart" type="number" min="0" max="1" step="0.01"></label><label>end_percent<input id="ipEnd" type="number" min="0" max="1" step="0.01"></label><label>디노이즈<input id="ipDenoise" type="range" min="0" max="1" step="0.01"></label><div class="ip-note">인페인트 전용 태그 사용</div></section><section id="ipBrushTools"><h3>마스크 브러쉬</h3><label>두께<input id="ipBrush" type="range" min="1" max="300" value="30"><output id="ipBrushValue">30</output></label><label>불투명도<input id="ipOpacity" type="range" min="0.05" max="1" step="0.05" value="1"><output id="ipOpacityValue">1</output></label><label>모양<select id="ipShape"><option value="round">원형</option><option value="square">사각형</option></select></label><div class="ip-source-tools"><button id="ipUndo">↶ 되돌리기</button><button id="ipRedo">↷ 다시 실행</button></div></section><section><div class="ip-source-tools"><button id="ipRun">인페인트 생성</button><button id="ipCancel" disabled>중지</button></div><div id="ipStatus" role="status" aria-live="polite"></div><div id="ipResults"></div></section></aside><div class="ip-picture"><div id="ipEmpty">인페인트할 이미지를 업로드하거나 우측 미리보기에서 선택하세요.</div><canvas id="ipCanvas" aria-label="인페인트 이미지와 마스크"></canvas></div>`;$('exampleStage').append(work);
// The existing rail/navigation owns settings; the image stage owns only painting.
const settings=document.createElement('div');settings.id='ipSettings';settings.hidden=true;settings.className='quick-body';settings.setAttribute('role','tabpanel');settings.setAttribute('aria-labelledby','quickInpaintTab');
const settingsBody=document.createElement('div');settings.append(settingsBody);$('comfyQuick').append(settings);
const oldAside=work.querySelector('.ip-settingsInpaint'),sections=[...oldAside.querySelectorAll(':scope > section')];settingsBody.append(sections[1]);
const extra=document.createElement('div');extra.innerHTML='<label>마스크 확장<input id="ipExpand" type="number" min="-128" max="128" step="1" value="0"></label><label>둥근 모서리<input id="ipTapered" type="checkbox" checked></label>';settingsBody.append(extra);
const advButton=document.createElement('button');advButton.id='ipAdvanced';advButton.textContent='고급 설정 · 노드 설정';settingsBody.append(advButton);
const actions=document.querySelector('.example-head-actions');for(const id of ['ipChoose','ipUpload']){$(id).className='hud-toggle ip-source-action';actions.append($(id));}actions.append($('ipFile'));
const brush=$('ipBrushTools');brush.className='ip-brush';work.append(brush);
const foot=document.createElement('div');foot.className='ip-footer';foot.append($('ipSourceInfo'),sections[3]);work.append(foot);oldAside.remove();$('ipResults').hidden=true;$('ipRun').remove();$('ipCancel').remove();
const settingsFields=document.createElement('section');settingsFields.className='ip-sampler';settingsFields.innerHTML='<h3>생성</h3><label>이미지 생성 장수 (최대 12장)<input id="ipBatch" type="number" min="1" max="12" value="1"></label><label>CFG<input id="ipCfg" type="number" min="0" max="100" step="0.1" placeholder="JSON 값"></label><label>step<input id="ipSteps" type="number" min="1" max="10000" placeholder="JSON 값"></label>';settingsBody.insertBefore(settingsFields,advButton);for(const[id,k]of [['ipBatch','batchCount'],['ipCfg','cfg'],['ipSteps','steps']]){$(id).value=prefs[k]??'';$(id).onchange=()=>{prefs[k]=$(id).value===''?null:Number($(id).value);saveLocal();};}
const seedRow=document.createElement('div');seedRow.className='ip-seed';seedRow.innerHTML='<label>seed 방식<select id="ipSeedMode"></select></label><label>seed<input id="ipSeed" type="number" min="0" step="1"></label>';settingsFields.append(seedRow);
const seedModeInput=$('ipSeedMode'),seedInput=$('ipSeed');
seedModeInput.replaceChildren(...Array.from($('wfSeedMode').options,option=>option.cloneNode(true)));
seedModeInput.value=prefs.seedMode||'template';seedInput.value=prefs.seed??0;
function syncSeedInput(){seedInput.disabled=!window.__workflow.usesSeedValue(seedModeInput.value);}
function saveSeed(){window.__workflow.resetIncrement('inpaint');prefs.seedMode=seedModeInput.value;prefs.seed=seedInput.value===''?'':Number(seedInput.value);syncSeedInput();saveLocal();}
seedModeInput.onchange=saveSeed;seedInput.onchange=saveSeed;syncSeedInput();
const brushHead=document.createElement('header');brushHead.append(brush.querySelector('h3'),$('ipUndo'),$('ipRedo'));brush.prepend(brushHead);$('ipUndo').innerHTML='<svg viewBox="0 0 24 24"><path d="M9 5 4 10l5 5M4 10h9a6 6 0 0 1 0 12"/></svg>';$('ipRedo').innerHTML='<svg viewBox="0 0 24 24"><path d="m15 5 5 5-5 5m5-5h-9a6 6 0 0 0 0 12"/></svg>';for(const[id,label]of [['ipUndo','되돌리기'],['ipRedo','다시 실행']]){$(id).title=label;$(id).setAttribute('aria-label',label);}
function fitRail(){const rail=document.querySelector('.workspace-tool-rail');if(!rail)return;const buttons=[...rail.querySelectorAll('button.workspace-tool-button,button.unified-rail-button')].filter(b=>getComputedStyle(b).display!=='none'),h=rail.clientHeight;const row=Math.max(12,Math.min(43,(h-52)/Math.max(1,buttons.length)-2));rail.style.setProperty('--ip-rail-row',row+'px');rail.style.setProperty('--ip-rail-icon',Math.min(18,row*.44)+'px');rail.style.setProperty('--ip-rail-text',Math.min(8,row*.22)+'px');}
new ResizeObserver(fitRail).observe(document.querySelector('.workspace-tool-rail'));window.addEventListener('resize',fitRail);requestAnimationFrame(fitRail);
const display=$('ipCanvas'),ctx=display.getContext('2d'),picture=work.querySelector('.ip-picture');
const orientation={rotate:false,flip:false};
const transformButtons=[
 ['rotate','ipRotate180','180° 회전','<path d="M4 11a8 8 0 1 1 2 6M4 5v6h6"/>'],
 ['flip','ipFlipHorizontal','좌우 반전','<path d="M12 3v18M3 17V7l6 10H3Zm18 0V7l-6 10h6Z"/>']
].map(([key,id,label,paths])=>{
 const button=document.createElement('button');button.type='button';button.id=id;button.title=label;button.setAttribute('aria-label',label);
 button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';
 button.onclick=()=>{
  if(!active||!source||busy||loadingSource||drawing||window.__inpaintCrop?.dragging)return;
  orientation[key]=!orientation[key];clearResult();renderMask();
  display.dispatchEvent(new Event('tagger:orientation-changed'));update();
 };
 return [key,button];
});
display.tabIndex=0;
display.setAttribute('aria-keyshortcuts','Control+Z Control+Shift+Z');
$('ipEmpty').textContent='이미지를 여기에 드롭하거나 업로드하세요. 우측 미리보기에서도 선택할 수 있습니다.';
function status(t){$('ipStatus').textContent=t;}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function snap(c){const result=canvas(c.width,c.height);result.getContext('2d').drawImage(c,0,0);return result;}
function drawOriented(target,image){
 const axes=M.orientationAxes(orientation);
 target.save();target.translate(axes.x?image.width:0,axes.y?image.height:0);target.scale(axes.x?-1:1,axes.y?-1:1);
 target.drawImage(image,0,0);target.restore();
}
function orientedPNG(image){
 if(!orientation.rotate&&!orientation.flip)return image.toDataURL();
 const result=canvas(image.width,image.height);drawOriented(result.getContext('2d'),image);
 return result.toDataURL();
}
function hasPaint(){if(!mask)return false;const a=mask.getContext('2d').getImageData(0,0,mask.width,mask.height).data;for(let i=3;i<a.length;i+=4)if(a[i])return true;return false;}
function readTags(){const captureKey=currentFilename||'__poseDraft__';captureState(captureKey);return {state:clone(stateByFilename[captureKey]||defaultState()),custom:Object.fromEntries(customKeys.map(k=>[k,String(userSettings[k]||'')]))};}
function readPositiveTagText(){return parseTagText(composePromptWithCustomBoxes()).filter(tag=>!window.__negative?.isNegative(tag)).join(', ');}
function saveLocal(){const serialized=JSON.stringify(prefs);if(serialized!==lastSavedPrefs){lastSavedPrefs=serialized;userSettings.inpaintMask=clone(prefs);persistUserSettings();}if(active&&!switching)inpaintTags=readTags();try{TaggerStore.setItem(key,JSON.stringify({tags:inpaintTags,prefs}));}catch{status('인페인트 태그를 브라우저에 저장하지 못했습니다.');}}
function scheduleLocal(){clearTimeout(persistTimer);persistTimer=setTimeout(()=>{if(active&&!switching)saveLocal();},180);}
function restoreTags(data){Object.assign(userSettings,Object.fromEntries(customKeys.map(k=>[k,String(data.custom?.[k]||'')])));syncCustomPromptSidebarFromSettings();applyState(clone(data.state||defaultState()));renderPrompt();scheduleRecommendations();window.__workspaceLayout?.queueDeck();}
function switchMode(value){if(active===value||switching)return;if(value)window.__specialWorkflow?.leaveRegion?.();switching=true;clearTimeout(autoSaveTimer);clearTimeout(persistTimer);if(value){poseSnapshot=readTags();poseTagText=readPositiveTagText();poseFilename=currentFilename;active=true;currentFilename=virtualName;stateByFilename[virtualName]=clone(inpaintTags.state);window.__wildcards?.switchWorkspace('inpaint');restoreTags(inpaintTags);}else{inpaintTags=readTags();saveLocal();active=false;currentFilename=poseFilename;window.__wildcards?.switchWorkspace('pose');restoreTags(poseSnapshot);}
$('comfyRunBtn').dataset.workMode=active?'inpaint':'generate';$('comfyRunBtn').title=active?'인페인트 생성':'이미지 생성';$('examplePane').classList.toggle('ip-mode',active);$('ipPoseTab').setAttribute('aria-selected',String(!active));$('ipInpaintTab').setAttribute('aria-selected',String(active));$('newTagDocument').disabled=active;const deckTitle=$('selectedTagDeck')?.querySelector('.selected-deck-head b');if(deckTitle)deckTitle.textContent=active?'선택 태그 · 인페인트':'선택 태그';$('imagePane').classList.toggle('ip-mode',active);switching=false;window.__unsaved?.update();if(active){saveLocal();renderMask();window.__inpaint?.syncSend?.(null);}else{window.__example?.syncImage();window.__unifiedWorkspace?.queueHUD();}update();}
$('ipPoseTab').onclick=()=>switchMode(false);$('ipInpaintTab').onclick=()=>switchMode(true);
const oldSchedule=scheduleAutoSaveCurrent;scheduleAutoSaveCurrent=function(){if(active){clearTimeout(autoSaveTimer);if(!switching)scheduleLocal();return;}return oldSchedule.apply(this,arguments);};
const oldSave=saveCurrentTags;saveCurrentTags=async function(){if(active&&!arguments[0]?.entry){try{saveLocal();await TaggerStore.flush();status('인페인트 태그 저장 완료');return true;}catch(error){status('인페인트 태그 저장 실패: '+error.message);return false;}}return oldSave.apply(this,arguments);};
const oldRender=renderPrompt;renderPrompt=function(){const result=oldRender.apply(this,arguments);if(active&&!switching)scheduleLocal();return result;};
const oldLoad=loadIndex;loadIndex=async function(){if(active)switchMode(false);return oldLoad.apply(this,arguments);};const oldFolder=loadSelectedFolderFiles;loadSelectedFolderFiles=async function(){if(active)switchMode(false);return oldFolder.apply(this,arguments);};

for(const [id,k]of [['ipStrength','strength'],['ipStart','start'],['ipEnd','end'],['ipDenoise','denoise'],['ipExpand','expand']]){$(id).value=prefs[k];$(id).oninput=()=>{prefs[k]=Number($(id).value);saveLocal();};}
$('ipTapered').checked=prefs.tapered!==false;$('ipTapered').onchange=()=>{prefs.tapered=$('ipTapered').checked;saveLocal();};
function update(){for(const id of ['ipUpload','ipChoose'])$(id).disabled=busy||loadingSource;for(const [key,button]of transformButtons){button.disabled=!source||busy||loadingSource;button.setAttribute('aria-pressed',String(orientation[key]));}paintButton.disabled=!source||busy;paintButton.setAttribute('aria-pressed',String(painting));$('ipBrushTools').hidden=!painting;$('ipUndo').disabled=busy||!history.length;$('ipRedo').disabled=busy||!future.length;display.classList.toggle('is-painting',painting);work.classList.toggle('paintingImageRace',painting);updateCursor();}
paintButton.onclick=()=>{if(drawing)finish();painting=!painting;update();};
async function decode(blob){const url=URL.createObjectURL(blob);try{const img=new Image();img.src=url;await img.decode();return img;}finally{URL.revokeObjectURL(url);}}
async function fromURL(url){const r=await fetch(url);if(!r.ok)throw Error('이미지를 불러오지 못했습니다. '+r.status);return decode(await r.blob());}
function sourceCanvas(img){
 const w=img.naturalWidth,h=img.naturalHeight;
 if(w>8192||h>8192||w*h>16000000)throw Error('인페인트 원본은 최대 16MP, 한 변 8192px까지 지원합니다.');
 const result=canvas(w,h),c=result.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,w,h);c.drawImage(img,0,0,w,h);
 return result;
}
async function setSource(img,name,force=false,ref=null){if(busy)throw Error('생성이 끝난 뒤 이미지를 바꿀 수 있습니다.');clearResult();await maskWrite;if(!force&&ref?.hash&&ref.hash===sourceHash&&name===lastPicked){sourceToken=ref.token;sourceItem=ref.item||null;sourceOwnerInpaintSettings=ref.owner||null;sourceHasDirectory=ref.has_original_directory!==false;syncInpaintOutput();return;}
const loadedMask=ref?.mask?await fromURL(ref.mask):null,d=img instanceof HTMLCanvasElement?img:sourceCanvas(img);sourceOwnerInpaintSettings=ref?.owner||ref?.item?.owner||null;sourceToken=ref?.token||null;sourceHash=ref?.hash||null;sourceItem=ref?.item||null;sourceHasDirectory=!!sourceToken&&ref.has_original_directory!==false;maskSaveStarted=false;source=d;orientation.rotate=orientation.flip=false;
const scale=Math.min(1,128/Math.max(d.width,d.height)),thumb=canvas(Math.max(1,Math.round(d.width*scale)),Math.max(1,Math.round(d.height*scale)));
thumb.getContext('2d').drawImage(source,0,0,thumb.width,thumb.height);sourceThumb=thumb.toDataURL();
mask=canvas(d.width,d.height);if(loadedMask){const mc=mask.getContext('2d');mc.drawImage(loadedMask,0,0,mask.width,mask.height);const pixels=mc.getImageData(0,0,mask.width,mask.height);for(let i=0;i<pixels.data.length;i+=4){const alpha=pixels.data[i]*pixels.data[i+3]/255;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;pixels.data[i+3]=alpha;}mc.putImageData(pixels,0,0);}history=[];future=[];display.width=d.width;display.height=d.height;lastPicked=name;$('ipEmpty').hidden=true;refreshSourceInfo(null);maskBoundsCache=undefined;display.dispatchEvent(new Event('tagger:source-changed'));window.__inpaintCrop?.restore(ref?.crop);renderMask();renderGenerationPreview();syncInpaintOutput();status('');update();}
$('ipUpload').onclick=async()=>{if(TaggerPlatform.browser){$('ipFile').click();return;}loadingSource=true;update();try{await ensureBridge();const ref=await inpaintSource({action:'choose'});if(!ref.cancelled)await setSource(await fromURL(ref.url),ref.name,false,ref);}catch(e){status(e.message);}finally{loadingSource=false;update();}};
async function uploadFile(file){
 if(!file||busy||loadingSource)return;
 loadingSource=true;update();
 try{
  const img=await decode(file).catch(()=>{throw Error('열 수 있는 이미지 파일을 선택하세요.');});
  const prepared=sourceCanvas(img);
  let ref=null;
  if(!TaggerPlatform.browser){
   await ensureBridge();
   ref=await inpaintSource({action:'upload',name:file.name,image:prepared.toDataURL()});
  }
  await setSource(prepared,ref?.name||file.name,false,ref);
 }catch(e){status(e.message);}finally{loadingSource=false;update();}
}
$('ipFile').onchange=e=>{const file=e.target.files[0];e.target.value='';void uploadFile(file);};
for(const type of ['dragenter','dragover'])picture.addEventListener(type,e=>{
 if(!active||!e.dataTransfer?.types.includes('Files'))return;
 e.preventDefault();
 const accept=!busy&&!loadingSource;
 e.dataTransfer.dropEffect=accept?'copy':'none';
 picture.classList.toggle('file-drop-active',accept);
});
picture.addEventListener('dragleave',e=>{if(!picture.contains(e.relatedTarget))picture.classList.remove('file-drop-active');});
picture.addEventListener('drop',e=>{
 picture.classList.remove('file-drop-active');
 if(!active||!e.dataTransfer?.types.includes('Files'))return;
 e.preventDefault();
 const files=e.dataTransfer.files;
 if(files.length!==1){status('인페인트 이미지는 한 장씩 올려주세요.');return;}
 void uploadFile(files[0]);
});
picture.addEventListener('pointerdown',e=>{
 if(active&&source&&(e.target===display||e.target.closest('.ip-crop-box')&&!e.target.closest('button')))display.focus({preventScroll:true});
},true);
document.addEventListener('pointerdown',e=>{if(document.activeElement===display&&!picture.contains(e.target))display.blur();},true);
async function chooseItem(item){
 if(!item||loadingSource)return;
 loadingSource=true;update();
 try{
  if(TaggerPlatform.browser){
   await window.__generationActions?.resolve(item);
   await setSource(await fromURL(item.url),item.label||'생성 이미지',false,{item});
  }else{
   await ensureBridge();await maskWrite;
   const ref=await inpaintSource({action:'bind',item});
   await setSource(await fromURL(ref.url),ref.name,false,{...ref,item});
   enqueueDraft({action:'touch'},'최근 작업 등록 실패');
  }
 }catch(e){status(e.message);}finally{loadingSource=false;update();}
}
$('ipChoose').onclick=()=>$('folderGridOpen').click();
let maskBoundsCache,stroke=null;
function maskBounds(){
 if(maskBoundsCache!==undefined)return maskBoundsCache;
 if(!mask)return null;
 const {width:w,height:h}=mask,a=mask.getContext('2d').getImageData(0,0,w,h).data;
 let left=w,top=h,right=0,bottom=0;
 for(let y=0,i=3;y<h;y++)for(let x=0;x<w;x++,i+=4)if(a[i]){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=y+1;}
 return maskBoundsCache=right?{left,top,right,bottom}:null;
}
function maskChanged(){maskBoundsCache=undefined;window.__inpaintCrop?.refresh();}
function renderMask(){if(!source||!mask){display.hidden=true;return;}display.hidden=false;ctx.clearRect(0,0,display.width,display.height);drawOriented(ctx,source);const tint=canvas(mask.width,mask.height),c=tint.getContext('2d');c.drawImage(mask,0,0);c.globalCompositeOperation='source-in';c.fillStyle='rgba(0,0,0,0.7)';c.fillRect(0,0,tint.width,tint.height);c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);drawOriented(ctx,tint);}
for(const id of ['ipBrush','ipOpacity'])$(id).oninput=()=>{$(id+'Value').textContent=$(id).value;updateCursor();};
function resizeBrushShortcut(e){
 if(!active||busy||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.target?.closest?.('input:not([type="range"]),textarea,select,[contenteditable]:not([contenteditable="false"]),dialog,[role="dialog"]')||document.querySelector('dialog[open]'))return;
 const direction=e.code==='BracketLeft'||e.key==='['?-1:e.code==='BracketRight'||e.key===']'?1:0;if(!direction)return;
 const field=$(e.shiftKey?'ipOpacity':'ipBrush'),value=Number(field.value),delta=e.shiftKey?0.1:5;
 const next=Math.max(Number(field.min),Math.min(Number(field.max),Number((value+direction*delta).toFixed(2))));
 e.preventDefault();e.stopPropagation();if(next!==value){field.value=String(next);field.dispatchEvent(new Event('input',{bubbles:true}));}
}
document.addEventListener('keydown',resizeBrushShortcut);
function point(e){const r=display.getBoundingClientRect(),axes=M.orientationAxes(orientation);const x=(e.clientX-r.left)*display.width/r.width,y=(e.clientY-r.top)*display.height/r.height;return {x:axes.x?display.width-x:x,y:axes.y?display.height-y:y};}
function stamp(p){
 const c=stroke.coverage.getContext('2d'),n=stroke.size;c.fillStyle='#fff';
 if(stroke.square)c.fillRect(p.x-n/2,p.y-n/2,n,n);
 else{c.beginPath();c.arc(p.x,p.y,n/2,0,Math.PI*2);c.fill();}
}
function applyMaxStroke(c,from,to){
 const radius=stroke.size/2;
 const x=Math.max(0,Math.floor(Math.min(from.x,to.x)-radius));
 const y=Math.max(0,Math.floor(Math.min(from.y,to.y)-radius));
 const width=Math.min(mask.width,Math.ceil(Math.max(from.x,to.x)+radius))-x;
 const height=Math.min(mask.height,Math.ceil(Math.max(from.y,to.y)+radius))-y;
 if(width<=0||height<=0)return;
 const pixels=stroke.coverage.getContext('2d').getImageData(x,y,width,height);
 const data=pixels.data,base=stroke.basePixels.data;
 for(let row=0,index=3;row<height;row++){
  let original=((y+row)*mask.width+x)*4+3;
  for(let col=0;col<width;col++,index+=4,original+=4){
   data[index]=Math.max(base[original],Math.round(data[index]*stroke.opacity));
   data[index-3]=data[index-2]=data[index-1]=255;
  }
 }
 c.putImageData(pixels,x,y);
}
function applyStroke(from,to=from){
 const c=mask.getContext('2d');
 if(stroke.basePixels){applyMaxStroke(c,from,to);return;}
 c.save();
 c.globalCompositeOperation='copy';c.drawImage(stroke.base,0,0);
 c.globalCompositeOperation=stroke.erase?'destination-out':'source-over';
 c.globalAlpha=stroke.opacity;c.drawImage(stroke.coverage,0,0);
 c.restore();
}
display.oncontextmenu=e=>{if(painting)e.preventDefault();};
display.onpointerdown=e=>{
 if(!active||!painting||busy||loadingSource||!mask||![0,2].includes(e.button))return;
 e.preventDefault();
 const before=mask.getContext('2d').getImageData(0,0,mask.width,mask.height);
 const undoLimit=Math.max(1,Math.min(24,Math.floor(128*1024*1024/before.data.byteLength)));
 history.push(before);if(history.length>undoLimit)history.shift();future=[];
 const erase=e.button===2,useMax=!erase&&prefs.brushBlend==='max';
 const coverage=canvas(mask.width,mask.height);
 if(useMax)coverage.getContext('2d',{willReadFrequently:true});
 stroke={base:useMax?null:snap(mask),basePixels:useMax?before:null,erase,coverage,size:Number($('ipBrush').value),opacity:Number($('ipOpacity').value),square:$('ipShape').value==='square'};
 drawing=true;lastPoint=point(e);display.setPointerCapture(e.pointerId);
 stamp(lastPoint);applyStroke(lastPoint);renderMask();update();
};
display.onpointermove=e=>{
 if(!drawing)return;
 const p=point(e),dx=p.x-lastPoint.x,dy=p.y-lastPoint.y,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,stroke.size/5)));
 for(let i=1;i<=steps;i++)stamp({x:lastPoint.x+dx*i/steps,y:lastPoint.y+dy*i/steps});
 applyStroke(lastPoint,p);lastPoint=p;renderMask();
};
function finish(){const changed=drawing;drawing=false;lastPoint=null;update();if(changed){stroke=null;maskChanged();queueMaskSave();}}
display.onpointerup=finish;display.onpointercancel=finish;display.onlostpointercapture=finish;display.title='페인트 ON: 왼쪽 드래그로 칠하기, 오른쪽 드래그로 지우기';
function moveHistory(from,to){if(busy||drawing||!from.length)return;const c=mask.getContext('2d');to.push(c.getImageData(0,0,mask.width,mask.height));c.putImageData(from.pop(),0,0);maskChanged();renderMask();update();queueMaskSave();}$('ipUndo').onclick=()=>moveHistory(history,future);$('ipRedo').onclick=()=>moveHistory(future,history);
display.addEventListener('keydown',e=>{
 if(!active||!(e.ctrlKey||e.metaKey)||e.altKey||e.key.toLowerCase()!=='z')return;
 e.preventDefault();e.stopPropagation();
 if(!e.repeat&&!loadingSource)$(e.shiftKey?'ipRedo':'ipUndo').click();
});
function exportMask(transform=false){const c=canvas(mask.width,mask.height),m=c.getContext('2d');m.fillStyle='#000';m.fillRect(0,0,c.width,c.height);m.drawImage(mask,0,0);return transform?orientedPNG(c):c.toDataURL();}
async function composite(original,m,url){const img=await fromURL(url),layer=canvas(original.width,original.height),c=layer.getContext('2d');c.drawImage(img,0,0,layer.width,layer.height);c.globalCompositeOperation='destination-in';c.drawImage(m,0,0);const result=snap(original);result.getContext('2d').drawImage(layer,0,0);return result.toDataURL();}
function inpaintPositiveText(){const text=getWorkflowPromptText(),parts=[...text.matchAll(/\[P\]\s*([^\r\n]+)/g)].map(m=>m[1]);return parts.length?parts.join(', '):text;}
window.TaggerInpaintIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m14 13 7-8a2 2 0 0 0-3-3l-7 9 3 2Z"/><path d="M12 12c-4-3-7 0-6 3 0 2-2 4-4 4 7 3 13-1 10-7Z"/></svg>';window.__inpaint={get active(){return active;},get sourceOwner(){return sourceItem?.owner||sourceOwnerInpaintSettings;},saveCrop,showResult,maskBounds,async loadItem(item){window.__navigation.home();switchMode(true);await chooseItem(item);},switchMode,settingsForPersistence(settings){if(!active||!poseSnapshot)return settings;return {...settings,...poseSnapshot.custom};},inspect:()=>({sourceToken,maskSaveStarted,active,width:source?.width||0,height:source?.height||0,hasMask:hasPaint(),painting,busy:busy||loadingSource,source:lastPicked}),maskPNG:()=>mask?exportMask():null};

function inpaintSource(request,init){return TaggerIO.json('/api/comfy/run',{inpaint_source:request},init);}
Object.defineProperty(window.__inpaint,'orientation',{get:()=>({...orientation})});
window.__inpaint.generationTagText=()=>active?poseTagText:readPositiveTagText();
window.__inpaint.sourcePNG=()=>source?orientedPNG(source):null;
async function ensureBridge(){const h=await TaggerIO.json('/api/bridge/status');if(!h.inpaint_drafts)throw Error('인페인트 저장 기능을 사용하려면 이 버전의 start_bridge를 다시 실행하세요.');}
const draftWrites=new Map();
let writingDraft=false;
function enqueueDraft(request,label){
 if(!sourceToken)return;
 draftWrites.set(request.action,{request,label,token:sourceToken,thumbnail:sourceThumb});
 if(writingDraft)return;
 writingDraft=true;
 maskWrite=(async()=>{
  try{
   while(draftWrites.size){
    const [action,job]=draftWrites.entries().next().value;
    draftWrites.delete(action);
    if(job.token!==sourceToken)continue;
    try{
     const payload={...job.request,token:job.token,thumbnail:job.thumbnail};
     if(action==='save-mask')payload.mask=exportMask();
     const reply=await inpaintSource(payload,{signal:AbortSignal.timeout(20000)});
     if(sourceToken===job.token&&action==='save-mask')maskSaveStarted=true;
     renderRecent(reply.recent);
    }catch(e){status(job.label+': '+e.message);}
   }
  }finally{writingDraft=false;}
 })();
}
function queueMaskSave(){if(sourceToken&&!busy)enqueueDraft({action:'save-mask'},'마스크 자동 저장 실패');}
function saveCrop(rect){
 enqueueDraft({action:'save-crop',crop:rect?{position_x:rect.x,position_y:rect.y,width:rect.width,height:rect.height}:null},'크롭 영역 저장 실패');
}
async function saveMaskBeforeRun(){
 await maskWrite.catch(()=>{});
 if(!sourceToken)throw Error('이미지 업로드 또는 인페인트로 보내기로 원본을 다시 선택하세요.');
 const reply=await inpaintSource({action:'save-mask',token:sourceToken,mask:exportMask(),thumbnail:sourceThumb},{signal:AbortSignal.timeout(20000)});
 maskSaveStarted=true;renderRecent(reply.recent);
}
const brushCursor=document.createElement('div');brushCursor.id='ipBrushCursor';brushCursor.hidden=true;
brushCursor.setAttribute('aria-hidden','true');
const cursorOpacity=document.createElement('span');brushCursor.append(cursorOpacity);work.append(brushCursor);
let brushPointer=null;
function updateCursor(){
 const r=display.getBoundingClientRect(),p=brushPointer;
 const show=active&&painting&&p&&r.width>0&&p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom&&!work.classList.contains('show-ip-result')&&!display.parentElement.classList.contains('is-panning');
 brushCursor.hidden=!show;display.style.cursor=show?'none':'';
 if(!show)return;
 const origin=work.getBoundingClientRect(),opacity=Number($('ipOpacity').value);
 const n=Math.max(5,Number($('ipBrush').value)*r.width/display.width);
 Object.assign(brushCursor.style,{left:(p.x-origin.left)+'px',top:(p.y-origin.top)+'px',width:n+'px',height:n+'px',borderRadius:$('ipShape').value==='square'?'0':'50%'});
 cursorOpacity.hidden=opacity>=1;cursorOpacity.textContent=String(opacity);
}
function trackBrush(e){if(e.pointerType==='touch')return;brushPointer={x:e.clientX,y:e.clientY};updateCursor();}
for(const event of ['pointerenter','pointermove','pointerdown'])display.addEventListener(event,trackBrush);
display.addEventListener('pointerleave',()=>{brushPointer=null;updateCursor();});
window.addEventListener('blur',()=>{brushPointer=null;updateCursor();});

$('ipShape').onchange=updateCursor;new ResizeObserver(updateCursor).observe(display);
function initialProfile(){const graph=clone(template);return {id:'inpaint-default',name:'ANIMA-LLLite-Inpaint(기본)',builtin:true,cropWorkflow:true,revision:1,graph,seedModes:{'101:seed':'randomize'},bindings:{positive:[{node:'54',input:'text'}],negative:[{node:'8',input:'text'}],sampler:[{node:'101',input:''}],output:[{node:'17',input:'filename_prefix'}],image:[{node:'138',input:'image'}],mask:[{node:'125',input:'image'}],...M.cropConnections(graph).bindings,width:[],height:[],scale:[]},run:{sizeOverride:false,pathOverride:false,savePath:graph['17'].inputs.filename_prefix}};}
// Replace only the retired built-in graph; custom workflow profiles remain independent.
if(userSettings.inpaintProfiles?.profiles?.some(p=>p.id==='inpaint-default'&&p.builtin!==false&&!p.cropWorkflow)){
 userSettings.inpaintProfiles.profiles=userSettings.inpaintProfiles.profiles.map(p=>p.id==='inpaint-default'&&p.builtin!==false&&!p.cropWorkflow?initialProfile():p);
 persistUserSettings();
}
function activateWorkflow(value){window.__workflow.switchWorkspace(value?'inpaint':'pose',value?initialProfile():null);const modal=document.querySelector('.workflow-modalLora');modal.querySelector('h2').textContent=value?'인페인트 고급 설정':'ComfyUI 고급 설정';modal.classList.toggle('ip-advancedInpaintSettings',value);}
function inpaintProfile(){
 if(window.__workflow.workspace==='inpaint')return window.__workflow.current();
 const data=userSettings.inpaintProfiles;
 return data?.profiles?.find(p=>p.id===data.active)||initialProfile();
}
function automaticCrop(profile){
 if(!source||userSettings.inpaintAutoCrop!==true)return null;
 profile=profile||inpaintProfile();
 if(!profile)return null;
 const {graph,bindings}=profile;
 const bound=['cropX','cropY','cropWidth','cropHeight'].every(role=>{
  const field=bindings[role]?.[0];
  return field?.input==='value'&&graph[field.node]?.class_type==='PrimitiveInt';
 });
 return bound&&M.cropConnections(graph).flags.size?M.autoCrop(maskBounds(),source.width,source.height):null;
}
function refreshSourceInfo(crop){
 if(!source)return;
 const {width,height}=source,info=$('ipSourceInfo');
 const size=crop||(userSettings.inpaintAutoScale!==false?M.size(width,height):null);
 info.textContent=lastPicked+'\n'+width+' × '+height+(size?' → '+size.width+' × '+size.height+' ('+(size.width*size.height/1e6).toFixed(3)+'MP)':'');
 info.title=info.textContent;
}
Object.assign(window.__inpaint,{autoCrop:automaticCrop,refreshSourceInfo});
function inpaintSamplerRun(profile){
 const inputs=profile.graph[profile.bindings.sampler?.[0]?.node]?.inputs;
 const mode=prefs.seedMode||'template';
 const run={...profile.run,samplerSeedMode:mode};
 if(inputs&&(prefs.cfg!=null||prefs.steps!=null||mode!=='template'))Object.assign(run,{
  samplerOverride:true,samplerCfg:prefs.cfg??inputs.cfg,samplerSteps:prefs.steps??inputs.steps,samplerSeed:prefs.seed??0
 });
 return run;
}
window.__inpaint.workflowProfile=()=>{const profile=inpaintProfile();return {...profile,run:inpaintSamplerRun(profile)};};
window.__inpaint.activateWorkflow=activateWorkflow;
advButton.onclick=()=>{activateWorkflow(true);window.__quick.openAdvanced();};
window.__inpaint.prepareGeneration=async()=>{
 if(!active){activateWorkflow(false);return null;}
 if(loadingSource||!source||!hasPaint())throw Error('인페인트 이미지와 마스크를 선택하세요.');
 const token=sourceToken;
 const checkSource=()=>{if(!active||loadingSource||sourceToken!==token)throw Error('원본 이미지가 바뀌었습니다. 다시 생성하세요.');};
 await ensureBridge();checkSource();await saveMaskBeforeRun();checkSource();saveLocal();
 let profile,negative;
 activateWorkflow(true);
 try{profile=window.__workflow.capture();negative=window.__negative.negativePrompt();}finally{activateWorkflow(false);}
 const graph=profile.graph,cropBound=['cropX','cropY','cropWidth','cropHeight'].some(role=>profile.bindings[role]?.length);
 const crop=M.orientRect(cropBound?(window.__inpaintCrop?.rect||automaticCrop(profile)):null,source.width,source.height,orientation);
 const imageNode=profile.bindings.image?.[0]?.node,maskNode=profile.bindings.mask?.[0]?.node;
 if(!imageNode||!maskNode||imageNode===maskNode)throw Error('고급 설정에서 원본과 마스크 LoadImage 노드를 각각 연결하세요.');
 M.applyCrop(graph,crop,source.width,source.height,profile.bindings);
 if(!crop){
  const nativeScale=userSettings.inpaintAutoScale===false;
  const bounds=maskBounds();
  if(!bounds)throw Error('인페인트 이미지와 마스크를 선택하세요.');
  if(nativeScale&&source.width*source.height>1100000&&userSettings.inpaintLargeImageWarning!=='hide'&&
     !window.confirm('현재 인페인트 이미지 크기가 매우 큽니다.\n인페인트시 100초 이상이 소요될 수 있습니다. 계속하시겠습니까?'))return {cancelled:true};
  if((bounds.right-bounds.left)*(bounds.bottom-bounds.top)<300*300&&userSettings.inpaintSmallMaskWarning!=='hide'&&
     !window.confirm('현재 인페인트 영역이 너무 작습니다.\n크롭 없이 시도하면 결과가 불안정할 수 있습니다. 계속하시겠습니까?'))return {cancelled:true};
  if(nativeScale)M.disableAutoScaling(graph,imageNode,maskNode,source.width,source.height);
 }
 M.restoreOutputOrientation(graph,orientation,profile.bindings.output);
 for(const node of Object.values(graph)){
  if(node.class_type==='AnimaLLLiteApply')Object.assign(node.inputs,{strength:prefs.strength,start_percent:prefs.start,end_percent:prefs.end});
  if(node.class_type==='GrowMask')Object.assign(node.inputs,{expand:prefs.expand,tapered_corners:prefs.tapered});
 }
 const sampler=profile.bindings.sampler?.[0]?.node;
 if(sampler)graph[sampler].inputs.denoise=prefs.denoise;
 profile.run=inpaintSamplerRun(profile);
 profile.run.appendTemplate=prefs.appendTemplate!==false;
 profile.templateName=currentFilename.split('/').at(-1).replace(/\.prompt\.txt$/i,'').replace(/\.[^.]+$/,'');
 const saveBesideSource=sourceHasDirectory&&prefs.saveBesideSource===true;
 if(!saveBesideSource&&profile.bindings.output?.some(b=>b.node&&b.input))Object.assign(profile.run,{pathOverride:true,savePath:prefs.savePath||'RABPIT ComfyUI Workbench/0'});
 return {profile,negative,width:source.width,height:source.height,batchCount:prefs.batchCount,owner:clone(sourceItem?.owner||sourceOwnerInpaintSettings||window.__workspaceOwnership.currentOwner()),assets:{image:orientedPNG(source),mask:exportMask(true),image_node:imageNode,mask_node:maskNode,source_token:sourceToken,save_beside_source:saveBesideSource}};
};
// Viewport interaction is shared; painting keeps its existing coordinate mapping.
let spaceImageRace=false;document.addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.closest('input,textarea,select,[contenteditable]')){spaceImageRace=true;e.preventDefault();}});document.addEventListener('keyup',e=>{if(e.code==='Space')spaceImageRace=false;});window.addEventListener('blur',()=>spaceImageRace=false);
for(const host of [work.querySelector('.ip-picture'),$('exampleStage')]){let zoom=1,x=0,y=0,drag=null;const target=()=>host===$('exampleStage')?(!$('exampleGeneratedImage').hidden?$('exampleGeneratedImage'):$('exampleImg')):display;const apply=()=>{const img=target();if(!img)return;img.style.transformOrigin='center';img.style.transform=`translate(${x}px,${y}px) scale(${zoom})`;host.classList.toggle('can-pan',zoom>1);if(host===$('exampleStage')){resizeExampleCanvasToImage();window.__unifiedWorkspace.queueHUD();}};const reset=()=>{zoom=1;x=y=0;apply();};host.addEventListener('wheel',e=>{if(host===$('exampleStage')&&active||e.target.closest('button,input,select,label,.ip-brush,#sourceSlide,#hudMenuDock'))return;const img=target();if(!img||img.hidden)return;e.preventDefault();const r=(host===$('exampleStage')?$('exampleViewport'):null)?.getBoundingClientRect()||host.getBoundingClientRect(),px=e.clientX-r.left-r.width/2,py=e.clientY-r.top-r.height/2,next=Math.max(1,Math.min(8,zoom*Math.exp(-e.deltaY*.0015))),ratio=next/zoom;x=next===1?0:px-(px-x)*ratio;y=next===1?0:py-(py-y)*ratio;zoom=next;apply();updateCursor();},{passive:false});host.addEventListener('pointerdown',e=>{if(host===$('exampleStage')&&active||zoom<=1||e.target.closest('button,input,select,label,.ip-brush,#sourceSlide,#hudMenuDock'))return;if(e.button===0&&e.target.closest('.ip-crop-handle'))return;if(e.button!==1&&!(e.button===0&&(!active||(!painting&&!window.__inpaintCrop?.enabled)||spaceImageRace)))return;e.preventDefault();e.stopImmediatePropagation();drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:x,oy:y};host.setPointerCapture(e.pointerId);host.classList.add('is-panning');},true);host.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();x=drag.ox+e.clientX-drag.x;y=drag.oy+e.clientY-drag.y;apply();},true);for(const event of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(event,e=>{if(!drag||drag.id!==e.pointerId)return;drag=null;host.classList.remove('is-panning');if(host.hasPointerCapture(e.pointerId))host.releasePointerCapture(e.pointerId);e.stopImmediatePropagation();},true);if(host!==$('exampleStage'))display.addEventListener('tagger:source-changed',reset);else exampleImg.addEventListener('load',reset);}
function restoreInpaintSnapshot(snapshot){switchMode(true);inpaintTags={state:clone(snapshot.state),custom:clone(snapshot.custom||{})};restoreTags(inpaintTags);saveLocal();return true;}
window.__inpaint.restoreSnapshot=restoreInpaintSnapshot;
const restoreGeneration=window.__workspaceOwnership.restoreSelected;window.__workspaceOwnership.restoreSelected=async function(){const item=window.__generationActions?.selected?.()||generationPreviewItems.find(r=>r.id===selectedGenerationPreviewId);if(item){await window.__generationActions?.resolve(item);if(item.snapshot?.inpaintMask&&item.snapshot.state){restoreInpaintSnapshot(item.snapshot);$('generatedImageDialog').close();return true;}}if(active)switchMode(false);return restoreGeneration.apply(this,arguments);};
const recentInpaint=document.createElement('button');recentInpaint.id='recentInpaintInpaintSettings';recentInpaint.className='recent-icon inpaint-yellow';recentInpaint.title='인페인트로 보내기';recentInpaint.setAttribute('aria-label',recentInpaint.title);recentInpaint.innerHTML=window.TaggerInpaintIcon;$('restoreGenerationTags').after(recentInpaint);recentInpaint.onclick=()=>{const item=window.__generationActions.selected();if(item)void window.__inpaint.loadItem(item);};
const previousRenderInpaintSettings=renderGenerationPreview;renderGenerationPreview=function(){const result=previousRenderInpaintSettings.apply(this,arguments),item=window.__generationActions.selected();recentInpaint.disabled=!item?.url||item.status==='pending';return result;};
// : keep the  panel and CSS; only move existing controls and clone its sections.
const quickFields=$('comfyQuick'),bodyFields=quickFields.querySelector('.quick-body'),sampleFields=$('quickSamplerControls').querySelector('.wf-sampler'),fieldTemplate=sampleFields.querySelector('.wf-sampler-fields label'),actionTemplate=$('wfSamplerReset');
function groupFields(title){const group=sampleFields.cloneNode(true);group.removeAttribute('id');for(const e of group.querySelectorAll('[id]'))e.removeAttribute('id');const head=group.querySelector('.wf-sampler-head');head.replaceChildren(Object.assign(document.createElement('b'),{textContent:title}));group.querySelector('.wf-sampler-fields').replaceChildren();group.querySelector('button')?.remove();return group;}
function fieldFields(host,name,input){if(typeof input==='string')input=$(input);const label=fieldTemplate.cloneNode(true);label.replaceChildren(document.createTextNode(name),input);host.append(label);return label;}
function actionFields(name,handler){const b=actionTemplate.cloneNode(false);b.removeAttribute('id');b.className='v-action';b.type='button';b.textContent=name;b.onclick=handler;return b;}
function outputGroup(input,toggle){
 const group=document.createElement('div');group.className='settings-output-group';
 const row=document.createElement('div');row.className='settings-row settings-path-row';
 const caption=document.createElement('span'),title=document.createElement('b');title.textContent='저장 경로';caption.append(title);
 const controls=document.createElement('div');controls.className='settings-path-controls';input.type='text';
 let pending;input.addEventListener('input',()=>{clearTimeout(pending);pending=setTimeout(()=>input.dispatchEvent(new Event('change',{bubbles:true})),400);});controls.append(input);row.append(caption,controls);group.append(row,toggle);return group;
}
function outputToggleRow(label,title){
 const input=label.querySelector('input'),note=label.querySelector('small');
 const switchUI=document.querySelector('[data-setting-key="overwriteExisting"]').closest('.ui-switch').cloneNode(true);
 switchUI.querySelector('input').replaceWith(input);input.setAttribute('role','switch');
 const caption=document.createElement('span'),name=document.createElement('b');name.textContent=title;caption.append(name);if(note)caption.append(note);
 label.className='settings-row';label.replaceChildren(caption,switchUI);
}
function stepper(host,input){const label=fieldFields(host,'생성 장수',input);label.classList.add('batch-row');const row=document.createElement('div');row.className='count-controls';input.setAttribute('aria-label','생성 장수 (최대 12장)');const minus=actionFields('−',()=>step(-1)),plus=actionFields('+',()=>step(1));minus.setAttribute('aria-label','생성 장수 줄이기');plus.setAttribute('aria-label','생성 장수 늘리기');row.append(minus,input,plus);label.append(row);function sync(){minus.disabled=Number(input.value)<=1;plus.disabled=Number(input.value)>=12;}function step(n){input.value=Math.max(1,Math.min(12,(Number(input.value)||1)+n));input.dispatchEvent(new Event('change',{bubbles:true}));sync();}input.addEventListener('change',sync);sync();}
function samplerFields(group,ids){const fields=group.querySelector('.wf-sampler-fields');fields.classList.add('sampler-fields');for(const [label,id]of [['cfg',ids[0]],['step',ids[1]],['seed 방식',ids[2]]])fieldFields(fields,label,id);const seed=$(ids[3]),seedLabel=fieldFields(fields,'seed',seed);seedLabel.classList.add('seed-row');const row=document.createElement('div');row.className='seed-controls';row.append(seed);seedLabel.append(row);return fields;}
// Keep global preferences in the requested fifth section, using the original controls.
const preferenceFields=$('settingsComfy').querySelector('.settings-grid'),previewFields=document.querySelector('.quick-preview');
function preferenceRow(title,input){const row=document.querySelector('[data-setting-key="translateTags"]').closest('label').cloneNode(true);row.querySelector('b').textContent=title;row.querySelector('small')?.remove();row.querySelector('input').replaceWith(input);return row;}
const liveInput=$('comfyLivePreviewToggle'),liveState=$('livePreviewState'),liveRow=preferenceRow('생성 이미지 미리보기',liveInput);liveState.className='';const liveNote=document.createElement('small');liveNote.append(liveState);liveRow.querySelector('span').append(liveNote);preferenceFields.append(liveRow);previewFields.remove();
function moveFollow(){const follow=document.querySelector('#comfyQuick .auto-followLibrary');if(follow){const row=preferenceRow('이미지 생성 완료시 해당 이미지로 자동 이동',follow.querySelector('input'));row.classList.add('auto-followLibrary');preferenceFields.insertBefore(row,preferenceFields.querySelector('.local-output'));follow.remove();}}moveFollow();new MutationObserver(moveFollow).observe(quickFields,{childList:true});preferenceFields.append(document.querySelector('.local-output'));
// Controls are kept connected while they move; their original handlers remain installed.
const oldBody=document.createElement('div');oldBody.hidden=true;oldBody.append(...bodyFields.childNodes);bodyFields.append(oldBody);const bindingsFields=$('quickBindingState');bindingsFields.hidden=true;quickFields.append(bindingsFields);const legacyFields=document.createElement('div');legacyFields.hidden=true;for(const id of ['wfWidth','wfHeight','wfSizeOverride','wfPathOverride','wfSamplerInfo','wfSamplerReset'])legacyFields.append($(id));quickFields.append(legacyFields);
const groupsFields=document.createElement('div');groupsFields.id='quickSamplerControls';// Original ID styles every cloned section.
oldBody.querySelector('#quickSamplerControls')?.removeAttribute('id');bodyFields.append(groupsFields);
const imageFieldsPanel=groupFields('이미지 크기'),imageFields=imageFieldsPanel.querySelector('.wf-sampler-fields');imageFields.classList.add('size-fields');fieldFields(imageFields,'해상도','sizePreset');fieldFields(imageFields,'배율','sizeMultiplier');const estimateFields=document.createElement('span');estimateFields.className='estimateFields';imageFields.append(estimateFields);const resolvedFields=$('sizeResolved');const resolutionSummary=document.createElement('div');resolutionSummary.className='resolution-summary';resolutionSummary.append(resolvedFields,estimateFields);imageFields.append(resolutionSummary);stepper(imageFields,$('comfyBatchCountInput')||document.querySelector('[data-setting-key="comfyBatchCount"]'));groupsFields.append(imageFieldsPanel);
const upscaleMode=document.createElement('select');upscaleMode.id='quickUpscaleMode';upscaleMode.add(new Option('끔','off'));upscaleMode.add(new Option('lanczos(default)','turbo')); fieldFields(imageFields,'업스케일링',upscaleMode);
const upscaleRatio=document.createElement('input');upscaleRatio.id='quickUpscaleRatio';upscaleRatio.type='number';upscaleRatio.min='1';upscaleRatio.max='8';upscaleRatio.step='0.25';const upscaleRatioRow=fieldFields(imageFields,'최종 비율',upscaleRatio);upscaleRatio.title='가로·세로 배율 (1~8배)';
function saveUpscale(){const p=window.__workflow.current(),value=upscaleRatio.valueAsNumber;if(!Number.isFinite(value)||value<1||value>8){upscaleRatio.value=String(p.run.upscaleRatio||2);return;}p.run.upscaleMode=upscaleMode.value.startsWith('model:')?'model':upscaleMode.value;if(p.run.upscaleMode==='model')p.run.upscaleModel=upscaleMode.value.slice(6);p.run.upscaleRatio=value;window.__workflow.save();syncNormal();}
upscaleMode.onchange=saveUpscale;upscaleRatio.onchange=saveUpscale;
let upscaleModels=[],upscaleModelRequest=null,upscaleModelLoadedAt=0,upscaleModelAddress='';
function ensureUpscaleOption(value){if(value.startsWith('model:')&&![...upscaleMode.options].some(o=>o.value===value)){const o=new Option(value.slice(6),value);o.dataset.saved='true';upscaleMode.add(o);}}
async function refreshUpscaleModels(force=false){
 const address=userSettings.comfyuiAddress||'';
 if(upscaleModelRequest)return upscaleModelRequest;
 if(!force&&upscaleModelAddress===address&&Date.now()-upscaleModelLoadedAt<30000)return;
 upscaleModelRequest=(async()=>{try{
  const response=await TaggerIO.fetch('/api/comfy/upscale-models?comfyui_address='+encodeURIComponent(address||'http://127.0.0.1:8188'),{cache:'no-store',signal:AbortSignal.timeout(7000)});
  const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'모델 목록 조회 실패');
  upscaleModels=data.models||[];upscaleModelAddress=address;upscaleModelLoadedAt=Date.now();
  const selected=upscaleMode.value;for(const option of [...upscaleMode.options])if(option.value.startsWith('model:'))option.remove();
  for(const name of upscaleModels)upscaleMode.add(new Option(name,'model:'+name));
  ensureUpscaleOption(selected);upscaleMode.value=selected;
  upscaleMode.dataset.modelSource=data.source;upscaleMode.dataset.modelDirectory=data.directory||'';
 }catch(error){upscaleMode.title='모델 목록을 불러오지 못했습니다: '+error.message;}finally{upscaleModelRequest=null;}})();return upscaleModelRequest;
}
upscaleMode.addEventListener('pointerdown',()=>void refreshUpscaleModels(true));
new MutationObserver(()=>{if(!$('comfyQuick').hidden)void refreshUpscaleModels(true);}).observe($('comfyQuick'),{attributes:true,attributeFilter:['hidden']});
window.__upscaleModels={refresh:refreshUpscaleModels};


const normalSampler=groupFields('샘플러 (KSampler)');const turboSwitch=$('wfTurboToggle')?.closest('label');if(turboSwitch)normalSampler.querySelector('.wf-sampler-head').append(turboSwitch);const normalSamplerFields=samplerFields(normalSampler,['wfCfg','wfSteps','wfSeedMode','wfSeedValue']);const turboLoraRow=$('wfTurboLoraRow');if(turboLoraRow)normalSamplerFields.prepend(turboLoraRow);groupsFields.append(normalSampler);
const pathFields=$('wfPath'),templateLabel=$('appendTemplateName').closest('label');templateLabel.querySelector('span').textContent='경로 끝에 템플릿명 추가';const fileSettings=$('settingsFiles').querySelector('.settings-grid');const normalOutput=outputGroup(pathFields,templateLabel);normalOutput.id='generationOutputSettings';normalOutput.querySelector('b').textContent='이미지 생성 저장 경로';fileSettings.append(normalOutput);fileSettings.append(document.querySelector('.local-output')); const advancedFields=$('quickAdvanced');advancedFields.textContent='커스텀 워크플로';bodyFields.append(advancedFields);oldBody.remove();
const statusFields=document.createElement('small');statusFields.id='quickConnection';statusFields.setAttribute('role','status');quickFields.querySelector('header>div').append(statusFields);$('quickSettingsTitle').hidden=true;
// Inpaint uses the same  header, body, section markup and stylesheet selectors.
const ipBody=settings,ipGroups=document.createElement('div');ipGroups.id='ipSamplerFields';ipBody.append(ipGroups);
const ipBase=groupFields('inpaint'),ipBaseFields=ipBase.querySelector('.wf-sampler-fields');ipBaseFields.classList.add('ip-fields');
const ipDenoiseInput=$('ipDenoise');
const ipDenoiseBlock=document.createElement('div');ipDenoiseBlock.className='ip-denoise-block';
ipDenoiseBlock.innerHTML='<div class="ip-denoise-head"><label for="ipDenoise">디노이즈</label><output id="ipDenoiseValue" for="ipDenoise"></output></div><div class="ip-denoise-scale" aria-hidden="true"><span style="left:0%">0</span><span class="is-z1" style="left:35%">.35</span><span class="is-z2" style="left:65%">.65</span><span class="is-z3" style="left:85%">.85</span><span class="is-z4" style="left:100%">1</span></div><div class="ip-denoise-zones" id="ipDenoiseZones" aria-label="LLLite 디노이즈 구간 안내"><button type="button" class="ip-denoise-zone is-z0" data-zone="0" data-preset="0.25"><i class="ip-denoise-dot"></i><b>0~.35</b><span>미세 보정·질감</span></button><button type="button" class="ip-denoise-zone is-z1" data-zone="1" data-preset="0.55"><i class="ip-denoise-dot"></i><b>.36~.65</b><span>형태 유지·수정</span></button><button type="button" class="ip-denoise-zone is-z2" data-zone="2" data-preset="0.78"><i class="ip-denoise-dot"></i><b>.66~.85</b><span>LLLite 권장·교체</span></button><button type="button" class="ip-denoise-zone is-z3" data-zone="3" data-preset="0.92"><i class="ip-denoise-dot"></i><b>.86~1.0</b><span>완전 재구성</span></button></div>';
ipDenoiseBlock.querySelector('.ip-denoise-head').after(ipDenoiseInput);
ipBaseFields.append(ipDenoiseBlock);
const ipDenoiseOut=ipDenoiseBlock.querySelector('#ipDenoiseValue'),ipDenoiseZonesEl=ipDenoiseBlock.querySelector('#ipDenoiseZones');
function syncIpDenoiseUI(){const raw=Number(ipDenoiseInput?.value),v=Number.isFinite(raw)?Math.max(0,Math.min(1,raw)):0.9,zone=v<=0.35?0:v<=0.65?1:v<=0.85?2:3;if(ipDenoiseOut){ipDenoiseOut.textContent=v.toFixed(2);ipDenoiseOut.dataset.zone=String(zone);}if(ipDenoiseZonesEl)for(const row of ipDenoiseZonesEl.children)row.classList.toggle('is-active',row.dataset.zone===String(zone));}
ipDenoiseInput.addEventListener('input',syncIpDenoiseUI);
ipDenoiseZonesEl.addEventListener('click',e=>{const btn=e.target.closest('.ip-denoise-zone');if(!btn)return;ipDenoiseInput.value=btn.dataset.preset;ipDenoiseInput.dispatchEvent(new Event('input',{bubbles:true}));});
syncIpDenoiseUI();
fieldFields(ipBaseFields,'마스크 확장','ipExpand');const roundLabel=fieldFields(ipBaseFields,'둥근 모서리','ipTapered');roundLabel.classList.add('round-row');stepper(ipBaseFields,$('ipBatch'));ipGroups.append(ipBase);const llFieldsPanel=groupFields('LLLite'),llFields=llFieldsPanel.querySelector('.wf-sampler-fields');llFields.classList.add('ip-fields');for(const [name,id]of [['강도','ipStrength'],['시작 지점','ipStart'],['종료 지점','ipEnd']])fieldFields(llFields,name,id);ipGroups.append(llFieldsPanel);const ipSampler=groupFields('샘플러 (KSampler)');samplerFields(ipSampler,['ipCfg','ipSteps','ipSeedMode','ipSeed']);ipGroups.append(ipSampler);advButton.textContent='커스텀 워크플로';ipBody.append(advButton);settingsBody.remove();
const ipModelRow=document.createElement('div');ipModelRow.id='quickInpaintModelRow';ipModelRow.className='quick-model-row';const ipWorkflowSelect=document.createElement('select');ipWorkflowSelect.id='quickInpaintWorkflowSelect';ipWorkflowSelect.setAttribute('aria-label','인페인트 워크플로 선택');ipModelRow.append(ipWorkflowSelect,advButton);$('ipProfile').after(ipModelRow);$('ipProfile').hidden=true;
advButton.textContent='+';advButton.title='인페인트 커스텀 워크플로';advButton.setAttribute('aria-label',advButton.title);
const ipConnection=document.createElement('small');ipConnection.id='ipConnection';ipConnection.className='connection-warning';ipConnection.setAttribute('role','status');ipModelRow.after(ipConnection);
ipWorkflowSelect.onchange=()=>{activateWorkflow(true);try{const select=$('wfProfile');select.value=ipWorkflowSelect.value;select.dispatchEvent(new Event('change',{bubbles:true}));}finally{activateWorkflow(false);}syncIp();};
const ipOutputPath=pathFields.cloneNode(false);ipOutputPath.id='ipOutputPath';
const brushBlend=document.createElement('select');brushBlend.id='ipBrushBlend';
brushBlend.add(new Option('Normal','accumulate'));brushBlend.add(new Option('Lighten','max'));
brushBlend.value=prefs.brushBlend==='max'?'max':'accumulate';
brushBlend.title='Normal은 겹친 불투명도를 합성하고, Lighten은 가장 높은 불투명도를 적용합니다.';
brushBlend.onchange=()=>{prefs.brushBlend=brushBlend.value;saveLocal();};
const blendLabel=document.createElement('label');blendLabel.append('알파 블랜딩',brushBlend);brush.append(blendLabel);
const ipOutputToggle=templateLabel.cloneNode(true);
const ipSaveBeside=ipOutputToggle.querySelector('input');ipSaveBeside.id='ipSaveBesideSource';
ipOutputToggle.querySelector('span').textContent='원본 디렉토리와 동일한 경로에 저장';
const ipOutputNote=ipOutputToggle.querySelector('small');ipOutputNote.removeAttribute('id');
ipOutputPath.onchange=()=>{prefs.savePath=ipOutputPath.value.trim()||null;saveLocal();syncInpaintOutput();};
ipSaveBeside.onchange=()=>{prefs.saveBesideSource=ipSaveBeside.checked;saveLocal();syncInpaintOutput();};
const inpaintOutput=outputGroup(ipOutputPath,ipOutputToggle);inpaintOutput.id='inpaintOutputSettings';inpaintOutput.querySelector('b').textContent='인페인트 저장 경로';const ipAppendLabel=templateLabel.cloneNode(true);ipAppendLabel.querySelector('input').id='ipAppendTemplate';ipAppendLabel.querySelector('small').remove();ipAppendLabel.querySelector('input').checked=prefs.appendTemplate!==false;ipAppendLabel.querySelector('input').onchange=e=>{prefs.appendTemplate=e.target.checked;saveLocal();};inpaintOutput.append(ipAppendLabel);fileSettings.append(inpaintOutput);
outputToggleRow(templateLabel,'이미지 생성 경로에 템플릿명 추가');
outputToggleRow(ipOutputToggle,'인페인트 원본 폴더에 저장');
outputToggleRow(ipAppendLabel,'인페인트 경로에 템플릿명 추가');
const localOutputSettings=document.querySelector('.local-output');localOutputSettings.id='localOutputSettings';localOutputSettings.className='settings-output-group';
for(const [inputId,chooseId,saveId,statusId]of [['localOutputPath','localOutputChoose','localOutputSave','localOutputStatus'],['localLoraPath','localLoraChoose','localLoraSave','localLoraStatus']]){
 const input=$(inputId),oldLabel=localOutputSettings.querySelector('label[for="'+inputId+'"]'),oldControls=input.parentElement,note=oldControls.nextElementSibling;
 const row=document.createElement('div');row.className='settings-row settings-path-row';const caption=document.createElement('span'),title=document.createElement('b');title.textContent=oldLabel.textContent;caption.append(title);if(note?.tagName==='SMALL')caption.append(note);caption.append($(statusId));
 const controls=document.createElement('div');controls.className='settings-path-controls';for(const buttonId of [chooseId,saveId])$(buttonId).className='settings-action-btn';input.type='text';controls.append(input,$(chooseId),$(saveId));row.append(caption,controls);oldLabel.replaceWith(row);oldControls.remove();
}

function syncInpaintOutput(profile=inpaintProfile()){
 const unavailable=!!source&&!sourceHasDirectory;
 ipSaveBeside.disabled=unavailable;
 ipSaveBeside.checked=!unavailable&&prefs.saveBesideSource===true;
 ipOutputNote.textContent=unavailable?'드롭한 파일의 원본 폴더를 확인할 수 없어 지정한 경로에 저장합니다.':'';
 const output=profile.bindings.output?.some(b=>b.node&&b.input);
 ipOutputPath.disabled=ipSaveBeside.checked||!output;
 if(document.activeElement!==ipOutputPath)ipOutputPath.value=prefs.savePath??'RABPIT ComfyUI Workbench/0';
}
function syncNormal(){const p=window.__workflow.current();const selectedUpscale=p.run.upscaleMode==='model'?'model:'+p.run.upscaleModel:p.run.upscaleMode||'off';ensureUpscaleOption(selectedUpscale);upscaleMode.value=selectedUpscale;upscaleMode.title=upscaleMode.selectedOptions[0]?.textContent||'';upscaleRatio.value=p.run.upscaleRatio||2;upscaleRatioRow.hidden=upscaleMode.value==='off';upscaleMode.disabled=!(p.bindings.output||[]).some(b=>Array.isArray(p.graph[b.node]?.inputs.images));const roles=[...new Set([...window.TaggerWorkflowInputs.requiredRoles(p),'width','height','output'])],missing=roles.some(role=>!window.__quick.valid(role));statusFields.textContent=missing?'노드 연결 중 일부 정의되지 않은 부분이 있습니다':'';statusFields.hidden=!missing||$('quickNormalPanel').hidden;statusFields.classList.toggle('connection-warning',missing);normalSampler.querySelector('b').textContent='샘플러';const sec=$('sizeMultiplier').dataset.estimateSeconds;estimateFields.textContent=sec?'(약 '+Number(sec).toFixed(1)+'초)':'';}
function syncIp(){const p=inpaintProfile(),profiles=userSettings.inpaintProfiles?.profiles;const options=profiles?.length?profiles:[p];if(ipWorkflowSelect.dataset.options!==JSON.stringify(options.map(x=>[x.id,x.name]))){ipWorkflowSelect.replaceChildren(...options.map(x=>new Option(x.name,x.id)));ipWorkflowSelect.dataset.options=JSON.stringify(options.map(x=>[x.id,x.name]));}ipWorkflowSelect.value=p.id;const incomplete=['positive','negative','sampler','image','mask','output'].some(role=>{const b=p.bindings[role]?.[0],n=p.graph[b?.node];return !n||(role!=='sampler'&&!Object.hasOwn(n.inputs,b.input));});ipConnection.textContent=incomplete?'노드 연결 중 일부 정의되지 않은 부분이 있습니다':'';ipConnection.hidden=!incomplete;const sampler=p.bindings.sampler?.[0]?.node,values=p.graph[sampler]?.inputs||{};$('ipProfile').textContent=p.name;ipSampler.querySelector('b').textContent='샘플러';for(const[id,k]of [['ipCfg','cfg'],['ipSteps','steps']])$(id).value=prefs[k]??values[k]??'';if(seedModeInput.value==='template')seedInput.value=typeof values.seed==='number'?values.seed:typeof values.noise_seed==='number'?values.noise_seed:0;syncInpaintOutput(p);}
function seedState(){for(const id of ['wfSeedMode','ipSeedMode'])$(id).classList.toggle('seed-fixed',$(id).value==='fixed');}for(const id of ['wfSeedMode','ipSeedMode'])$(id).addEventListener('change',seedState);window.addEventListener('workflow-profile-updated',seedState);seedState();
window.addEventListener('workflow-profile-updated',()=>{syncNormal();if(!settings.hidden)syncIp();});window.addEventListener('generation-estimate',syncNormal);new MutationObserver(()=>{if(!settings.hidden)syncIp();}).observe(settings,{attributes:true,attributeFilter:['hidden']});syncNormal();syncIp();seedState();

function nodeSettings(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function buttonSettings(text,handler){const b=nodeSettings('button','',text);b.type='button';b.onclick=handler;return b;}
// One decision per explicit run; ignoring is never persisted as a preference.
const outputDialog=nodeSettings('dialog','output-dialog');outputDialog.id='outputRequired';outputDialog.setAttribute('aria-labelledby','outputRequiredTitle');const dialogTitle=nodeSettings('h3','','output 경로를 지정해주세요');dialogTitle.id='outputRequiredTitle';outputDialog.append(dialogTitle,nodeSettings('p','','생성 이미지의 로컬 기록을 불러오려면 ComfyUI output 폴더가 필요합니다.'));const dialogActions=nodeSettings('div','output-dialog-actions');outputDialog.append(dialogActions);document.body.append(outputDialog);
let pendingDecision=null;function decideOutput(){if(pendingDecision)return pendingDecision;pendingDecision=new Promise(resolve=>{let settled=false;function finish(value){if(settled)return;settled=true;if(outputDialog.open)outputDialog.close();pendingDecision=null;resolve(value);}dialogActions.replaceChildren(buttonSettings('경로 설정',()=>{finish(false);window.__navigation.home();setSettingsOpen(true);document.querySelector('[data-settings-target="settingsFiles"]').click();requestAnimationFrame(()=>$('localOutputChoose').focus());}),buttonSettings('무시하기',()=>finish(true)));outputDialog.oncancel=e=>{e.preventDefault();finish(false);};outputDialog.onclose=()=>finish(false);outputDialog.showModal();});return pendingDecision;}
const originalRun=runPromptInComfyUI;let checkingOutput=false;runPromptInComfyUI=async function(){if(checkingOutput)return;checkingOutput=true;try{await window.__localOutputReady;await window.__localRoots?.flush();const root=String(userSettings.comfyImageRoots?.output||'').trim();if(!root&&!await decideOutput())return;return await originalRun.apply(this,arguments);}finally{checkingOutput=false;}};

// Brush settings disclosure and painting are independent controls.
const paintHeader=document.createElement('header');paintHeader.className='paint-header';
const brushSettings=document.createElement('button');brushSettings.id='ipBrushSettings';brushSettings.type='button';brushSettings.setAttribute('aria-controls','paintBody');
const settingsIcon=document.createElement('span');settingsIcon.className='brush-settings-icon';settingsIcon.setAttribute('aria-hidden','true');const gearBrushSettings=$('settingsOpenBtn').querySelector('svg').cloneNode(true);gearBrushSettings.classList.add('brush-gear');const brushMark=document.createElement('span');brushMark.className='brush-badge';brushMark.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 13 9-10 3 3-10 9M10 13l2 2c1 5-4 7-9 6 3-1 2-3 3-5 1-2 3-3 4-3Z"/></svg>';settingsIcon.append(gearBrushSettings,brushMark);brushSettings.append(settingsIcon);paintHeader.append(brushSettings);
const transformTools=document.createElement('div');transformTools.className='ip-transform-tools';transformTools.setAttribute('role','group');transformTools.setAttribute('aria-label','인페인트 이미지 방향');transformTools.append(...transformButtons.map(([,button])=>button));paintHeader.append(transformTools);
let brushSettingsOpen=false;brushSettings.onclick=()=>{brushSettingsOpen=!brushSettingsOpen;paintUI();};
const sourceInfo=$('ipSourceInfo');sourceInfo.classList.add('ip-source-info');sourceInfo.textContent='';$('ipChoose').before(sourceInfo);
const paintBody=document.createElement('div');paintBody.className='paint-body';paintBody.id='paintBody';
const historyBrush=document.createElement('div');historyBrush.className='paint-history';historyBrush.setAttribute('role','group');historyBrush.setAttribute('aria-label','마스크 되돌리기 / 다시 실행');
for(const[id,glyph]of [['ipUndo','↶'],['ipRedo','↷']]){const mark=document.createElement('span');mark.textContent=glyph;mark.setAttribute('aria-hidden','true');$(id).replaceChildren(mark);historyBrush.append($(id));}historyBrush.id="ipHistoryDock";work.append(historyBrush);
for(const label of brush.querySelectorAll('label')){const text=label.firstChild;if(text?.nodeType===Node.TEXT_NODE){const name=document.createElement('span');name.textContent=text.textContent;text.replaceWith(name);}paintBody.append(label);}
brush.replaceChildren(paintHeader,paintBody);brush.classList.add('paint-box');paintButton.classList.add('ip-brush-toggle');paintButton.removeAttribute('aria-controls');paintButton.removeAttribute('aria-expanded');paintButton.innerHTML=window.TaggerInpaintIcon;work.append(paintButton);
function paintUI(){brush.hidden=false;brush.classList.toggle('is-closed',!brushSettingsOpen);paintBody.hidden=false;paintBody.inert=!brushSettingsOpen;paintBody.setAttribute('aria-hidden',String(!brushSettingsOpen));brushSettings.setAttribute('aria-expanded',String(brushSettingsOpen));brushSettings.title='브러시 설정 '+(brushSettingsOpen?'접기':'펼치기');brushSettings.setAttribute('aria-label',brushSettings.title);paintButton.title=painting?'인페인트 브러시 끄기':'인페인트 브러시 켜기';paintButton.setAttribute('aria-label',paintButton.title);for(const id of ['ipUndo','ipRedo'])$(id).hidden=false;work.classList.toggle('paintingImageRace',painting);}const previousUpdate=update;update=function(){previousUpdate();paintUI();};

const sendToInpaint=document.createElement('button');sendToInpaint.id='ipSendPreview';sendToInpaint.type='button';sendToInpaint.className='hud-toggle';sendToInpaint.hidden=true;
sendToInpaint.title='인페인트로 보내기';sendToInpaint.setAttribute('aria-label',sendToInpaint.title);sendToInpaint.innerHTML=window.TaggerInpaintIcon;sendToInpaint.classList.add('ip-send-side');$('exampleStage').append(sendToInpaint);
let sendItem=null;
function syncSend(item){
 sendItem=item?.status==='done'&&item.url?item:null;
 sendToInpaint.hidden=active||!sendItem;
}
window.__inpaint.syncSend=syncSend;
sendToInpaint.onclick=()=>{if(sendItem)void window.__inpaint.loadItem(sendItem);};
const recentSlide=document.createElement('aside');recentSlide.id='ipRecentSlide';recentSlide.className='image-slide is-closed';
const recentTab=document.createElement('button');recentTab.className='image-slide-tab';recentTab.type='button';recentTab.textContent='최근 작업 ▶';recentTab.setAttribute('aria-expanded','false');recentTab.setAttribute('aria-controls','ipRecentList');
const recentList=document.createElement('div');recentList.id='ipRecentList';recentList.inert=true;recentSlide.append(recentList,recentTab);work.append(recentSlide);
const thumbnailCache=new Map();
const thumbnailObserver=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(!isIntersecting||recentList.inert)continue;
  thumbnailObserver.unobserve(target);
  const hash=target.dataset.hash;
  if(!thumbnailCache.has(hash)){
   if(thumbnailCache.size>=30)thumbnailCache.delete(thumbnailCache.keys().next().value);
   thumbnailCache.set(hash,inpaintSource({action:'thumbnail',hash}).then(reply=>reply.url).catch(()=>{thumbnailCache.delete(hash);return '';}));
  }
  thumbnailCache.get(hash).then(url=>{if(url&&target.isConnected)target.src=url;});
 }
},{root:recentList});
let recentSignature;
function renderRecent(rows){
 if(!Array.isArray(rows))return;
 const signature=JSON.stringify(rows);
 if(signature===recentSignature)return;
 recentSignature=signature;
 recentList.querySelectorAll("img").forEach(img=>thumbnailObserver.unobserve(img));recentList.replaceChildren();
 if(!rows.length){recentList.textContent='최근 작업 없음';return;}
 for(const row of rows){
  const button=document.createElement('button');button.type='button';button.title=row.name;button.setAttribute('aria-label',row.name);
  const thumbnail=document.createElement('img');thumbnail.alt='';button.append(thumbnail);
  thumbnailObserver.observe(thumbnail);thumbnail.dataset.hash=row.hash;
  button.onclick=async()=>{
   if(loadingSource)return;
   loadingSource=true;update();
   try{await maskWrite;const ref=await inpaintSource({action:'reopen',hash:row.hash});await setSource(await fromURL(ref.url),ref.name,false,ref);}
   catch(e){status(e.message);}finally{loadingSource=false;update();}
  };
  const entry=document.createElement('div');entry.className='ip-recent-entry';
  const remove=document.createElement('button');remove.type='button';remove.className='ip-recent-delete';remove.textContent='×';remove.title=row.name+' 최근 작업에서 삭제';remove.setAttribute('aria-label',remove.title);
  remove.onclick=async()=>{
   if(!window.confirm(row.name+' 작업을 최근 목록에서 삭제할까요?'))return;
   remove.disabled=true;
   try{
    await maskWrite.catch(()=>{});
    const reply=await inpaintSource({action:'remove-recent',hash:row.hash});
    thumbnailCache.delete(row.hash);renderRecent(reply.recent);
   }catch(e){status(e.message);remove.disabled=false;}
  };
  entry.append(button,remove);recentList.append(entry);
 }
}
recentTab.onclick=async()=>{
 const open=recentSlide.classList.toggle('is-closed')===false;
 recentTab.textContent=open?'최근 작업 ◀':'최근 작업 ▶';recentTab.setAttribute('aria-expanded',String(open));recentList.inert=!open;
 if(open)try{await ensureBridge();renderRecent((await inpaintSource({action:'list'})).recent);}catch(e){status(e.message);}
};
const resultImage=document.createElement('img');resultImage.id='ipResultPreview';resultImage.hidden=true;
const backToMask=document.createElement('button');backToMask.type='button';backToMask.id='ipBackToMask';backToMask.textContent='편집 화면으로';backToMask.hidden=true;
work.querySelector('.ip-picture').append(resultImage);work.append(backToMask);
function clearResult(){
 resultImage.hidden=true;resultImage.removeAttribute('src');backToMask.hidden=true;work.classList.remove('show-ip-result');
}
backToMask.onclick=clearResult;window.__inpaint.clearResult=clearResult;
function showResult(item){
 switchMode(true);
 selectedGenerationPreviewId=item.id;
 clearResult();
 if(item.url){
  resultImage.src=item.url;resultImage.alt=item.label||'인페인트 결과';
  resultImage.hidden=false;backToMask.hidden=false;work.classList.add('show-ip-result');
 }
 renderGenerationPreview();
}

const previewTabs=document.createElement('div');previewTabs.className='ip-preview-tabs';previewTabs.setAttribute('role','tablist');previewTabs.setAttribute('aria-label','이미지 미리보기');
let previewKind='generate';
const selectedPreviews={};
const previewButtons=[];
for(const [kind,label] of [['generate','생성 이미지 미리보기'],['inpaint','인페인트 이미지 미리보기']]){
 const tab=document.createElement('button');tab.type='button';tab.dataset.previewKind=kind;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','generationPreviewThumbs');tab.setAttribute('aria-selected',String(kind===previewKind));tab.textContent=label;
 previewButtons.push(tab);previewTabs.append(tab);
 tab.onclick=()=>{
  if(previewKind===kind)return;
  selectedPreviews[previewKind]=selectedGenerationPreviewId;
  previewKind=kind;selectedGenerationPreviewId=selectedPreviews[kind]||null;
  for(const button of previewButtons)button.setAttribute('aria-selected',String(button===tab));
  renderGenerationPreview();
 };
}
const previewTitle=document.querySelector('#generatedImageSection .generation-preview-title');
previewTitle.hidden=true;previewTitle.after(previewTabs);
Object.defineProperty(window.__inpaint,'previewKind',{get:()=>previewKind});
renderGenerationPreview();
window.__example?.syncImage();

window.addEventListener('beforeunload',()=>{if(active)saveLocal();});update();
})();
