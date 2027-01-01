(()=>{'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),M=window.TaggerWorkflowInputs,api=window.__workflow,clone=M.clone;
const css=document.createElement('link');css.rel='stylesheet';css.href='system/styles/special-workflows.css';document.head.append(css);
let bank={};try{bank=JSON.parse(TaggerStore.getItem('tagger.workflow-inputs')||'{}');}catch{}

function validReference(ref){return ref&&/^[a-f0-9]{64}$/.test(ref.token)?{token:ref.token,name:String(ref.name||'reference.png').slice(0,256),url:'/api/reference/image?token='+ref.token,width:ref.width,height:ref.height}:null;}
const referenceLibrary=loadLibrary(1),secondLibrary=loadLibrary(2);
function loadLibrary(index){
const referenceStoreKey='tagger.reference-library'+(index===2?'.2':'');
let referenceLibrary={version:1,current:null,recent:[]};
try{const raw=TaggerStore.getItem(referenceStoreKey);if(raw){const saved=JSON.parse(raw);referenceLibrary.current=validReference(saved.current);referenceLibrary.recent=(Array.isArray(saved.recent)?saved.recent:[]).map(validReference).filter(Boolean);}else if(index===1){const legacy=Object.values(bank).map(row=>validReference(row?.reference)).filter(Boolean).reverse();referenceLibrary.current=legacy[0]||null;referenceLibrary.recent=legacy;}}catch{}
referenceLibrary.recent=[...new Map(referenceLibrary.recent.map(ref=>[ref.token,ref])).values()].slice(0,50);
 return {...referenceLibrary,key:referenceStoreKey};
}
let context='',data=null,lastProfile='',selected=null,uploading=0,drag=null,redrawing=false,editorSwitching=0,mainEditor=null,lastPersisted='',templateLoading=0;
const customKeys=['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom','customPromptNegative'];
const owner=()=>window.__workspaceOwnership.currentOwner(true).key;
const keyFor=p=>JSON.stringify([owner(),p.id]);
function fresh(){return {version:1,regions:[],reference:null};}
function ensure(){const key=keyFor(api.current());if(key===context&&data)return false;drag=null;mainEditor=null;lastPersisted='';context=key;data=clone(bank[key]||fresh());data.reference=clone(referenceLibrary.current);data.reference2=clone(secondLibrary.current);data.regions=Array.isArray(data.regions)?data.regions:[];selected=null;return true;}
function persist(){data.reference=clone(referenceLibrary.current);data.reference2=clone(secondLibrary.current);const stamp=JSON.stringify(data);if(stamp===lastPersisted)return;lastPersisted=stamp;bank[context]=clone(data);TaggerStore.setItem('tagger.workflow-inputs',JSON.stringify(bank));}
function error(e){const msg=e?.message||String(e);$('specialWorkflowStatus').textContent=msg;window.__topNotice?.warn(msg);}
function isMoss(){return M.kind(api.current())==='moss'&&api.workspace!=='inpaint';}
function active(){return !!userSettings.mossMode&&!window.__inpaint?.active;}
function region(){return data.regions.find(r=>r.id===selected);}
function size(){const s=api.sizes(api.current());return {width:Math.max(64,Math.round((s.width||1024)/16)*16),height:Math.max(64,Math.round((s.height||1024)/16)*16)};}
const setting=document.createElement('label');setting.className='settings-row';setting.innerHTML='<span><b>moss mode</b><small>이미지 생성 영역을 격자와 영역별 프롬프트 편집기로 표시합니다.</small></span><span class="ui-switch"><input id="mossModeToggle" type="checkbox" data-setting-key="mossMode"><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></span>';document.querySelector('#settingsDisplay .settings-grid').append(setting);
$('mossModeToggle').onchange=()=>{setUserSetting('mossMode',$('mossModeToggle').checked);sync(true);};
const refButton=document.createElement('button');refButton.type='button';refButton.id='referenceButton';refButton.className='image-slide-tab reference-tab';refButton.textContent='레퍼런스';refButton.setAttribute('aria-label','레퍼런스 이미지 선택');($('stageLeftTabs')||$('exampleStage')).append(refButton);
const refDialog=document.createElement('dialog');
refDialog.id='referenceDialog';refDialog.className='special-image-dialog';
refDialog.innerHTML=`<header><b>ANIMA REF　 /　 SnapRef v3</b><button id="referenceClose" aria-label="닫기">×</button></header>
<div class="snap-settings">
<label>Mode <select id="snapModes"></select></label>
<label>Fidelity <input id="snapFidelity" type="range" min="0" max="1" step=".05"><output for="snapFidelity" id="snapValue"></output></label>
<button type="button" id="snapTwo" role="switch" aria-checked="false">Two Characters<span aria-hidden="true"></span></button></div><div class="snap-pair"></div>`;
document.body.append(refDialog);
let activeSlot=0;
const modes={'Character & Style':'Character & Style',Character:'Character',Style:'Style',Mix:'MIX'};
function updateSnap(change){
 const p=api.current();p.run.refAdapter={...M.refSettings(p),...change};api.save();renderRef();renderReference();
}
for(const [mode,label] of Object.entries(modes))$('snapModes').add(new Option(label,mode));
$('snapModes').onchange=e=>updateSnap({mode:e.target.value});
$('snapFidelity').oninput=()=>$('snapValue').value=$('snapFidelity').valueAsNumber.toFixed(2);
$('snapTwo').onclick=()=>updateSnap({two_characters:!M.refSettings(api.current()).two_characters});
$('snapFidelity').onchange=e=>updateSnap({fidelity:Math.min(1,Math.max(0,e.target.valueAsNumber||0))});
function renderRef(){
 const on=M.kind(api.current())==='ref'&&api.workspace!=='inpaint';refButton.hidden=!on;
 if(!on){if(refDialog.open)refDialog.close();return;}
 const r=M.refSettings(api.current());
 $('snapModes').value=r.mode;
 $('snapTwo').setAttribute('aria-checked',String(r.two_characters));
 $('snapFidelity').value=r.fidelity;$('snapFidelity').oninput();
 slots.forEach(slot=>slot.settings(r));
}
function renderReference(){
 for(const slot of slots)slot.render();
 refButton.classList.toggle('has-reference',!!referenceLibrary.current&&(!M.refSettings(api.current()).two_characters||!!secondLibrary.current));
}
function createSlot(referenceLibrary,index){
 const suffix=index?'2':'',key=index?'strength_2':'strength';
 const $=id=>document.getElementById(id+suffix);
 const panel=document.createElement('section');panel.className='snap-slot';
 panel.innerHTML=`<div class="snap-head"><b>레퍼런스 ${index+1}</b>
 <select aria-label="MIX role"><option value="char">Character</option><option value="style">Style</option></select>
 <label>Strength <input type="range" min="0" max="2" step=".05"><output></output></label></div>
 <div class="reference-body"><aside class="reference-recent"><b>사용 내역</b><div id="referenceRecentList" aria-label="최근 사용한 레퍼런스 이미지"></div></aside><section class="reference-main"><div id="referenceDrop" tabindex="0"><img id="referencePreview" alt="레퍼런스 미리보기" hidden><p id="referenceName">이미지를 찾거나 여기로 드래그 / 붙여넣기 하세요.</p></div><div class="special-dialog-actions reference-actions"><button type="button" id="referenceClear">해제</button><button type="button" id="referenceBrowse">이미지 찾기</button><div class="reference-source-actions"><button type="button" id="referenceUseOriginal">원본 사용</button><button type="button" id="referenceUseResult">선택한 생성 이미지 사용</button></div></div><p id="referenceStatus" role="status"></p></section></div><input id="referenceFile" type="file" accept="image/*" hidden>`;
 for(const el of panel.querySelectorAll('[id]'))el.id+=suffix;
 refDialog.querySelector('.snap-pair').append(panel);
 const range=panel.querySelector('input[type=range]'),role=panel.querySelector('select'),out=panel.querySelector('output');
 range.oninput=()=>out.value=range.valueAsNumber.toFixed(2);
 range.onchange=()=>updateSnap({[key]:range.valueAsNumber});
 role.onchange=()=>{const roles=M.refSettings(api.current()).mix_roles.split(',');roles[index]=role.value;updateSnap({mix_roles:roles.join(',')});};
 function settings(r){
  range.value=r[key];range.oninput();role.hidden=r.mode!=='Mix';role.value=r.mix_roles.split(',')[index];
  panel.classList.toggle('selected',index===activeSlot);
 }
 function activate(){activeSlot=index;renderRef();}
 panel.onpointerdown=panel.onfocusin=()=>{if(activeSlot!==index)activate();};
let referenceEpoch=0;
function persistReferences(){TaggerStore.setItem(referenceLibrary.key,JSON.stringify(referenceLibrary));}
function selectReference(ref,remember=true){referenceEpoch++;referenceLibrary.current=validReference(ref);if(remember&&referenceLibrary.current){const value=referenceLibrary.current;referenceLibrary.recent=[value,...referenceLibrary.recent.filter(row=>row.token!==value.token)].slice(0,50);}persistReferences();if(data){persist();}renderReference();}
 function render(){
 const ref=referenceLibrary.current;if(data)data[index?'reference2':'reference']=clone(ref);
 const img=$('referencePreview');img.hidden=!ref;if(ref){if(img.getAttribute('src')!==ref.url)img.src=ref.url;}else img.removeAttribute('src');
 $('referenceName').textContent=ref?.name||'이미지를 찾거나 여기로 드래그 / 붙여넣기 하세요.';$('referenceClear').disabled=!ref;$('referenceUseOriginal').disabled=!previewImg.naturalWidth;$('referenceUseResult').disabled=!window.__generationActions?.selected()?.url;

 const list=$('referenceRecentList');list.replaceChildren();
 for(const row of referenceLibrary.recent){const button=document.createElement('button');button.type='button';button.className='reference-recent-item';button.classList.toggle('active',row.token===ref?.token);button.setAttribute('aria-pressed',String(row.token===ref?.token));button.title=row.name;const image=document.createElement('img');image.src=row.url;image.alt=row.name;image.loading='lazy';const name=document.createElement('span');name.textContent=row.name;button.append(image,name);const entry=document.createElement('div');entry.className='reference-recent-entry';const remove=document.createElement('button');remove.type='button';remove.className='reference-recent-remove';remove.textContent='×';remove.title='레퍼런스 삭제';remove.setAttribute('aria-label',row.name+' 레퍼런스 삭제');remove.onclick=()=>{referenceEpoch++;referenceLibrary.recent=referenceLibrary.recent.filter(value=>value.token!==row.token);if(referenceLibrary.current?.token===row.token)selectReference(null,false);else{persistReferences();renderReference();}window.dispatchEvent(new CustomEvent('reference-image-removed',{detail:{token:row.token}}));};entry.append(button,remove);image.onerror=()=>{button.disabled=true;name.textContent='이미지 없음';};button.onclick=async()=>{const epoch=++referenceEpoch;try{await imageFrom(row.url);if(epoch!==referenceEpoch)return;selectReference(row);$('referenceStatus').textContent='최근 레퍼런스를 지정했습니다.';}catch(e){$('referenceStatus').textContent='이미지를 찾을 수 없습니다. 다시 지정하세요.';}};list.append(entry);}
 if(!referenceLibrary.recent.length){const empty=document.createElement('p');empty.className='reference-recent-empty';empty.textContent='최근 사용한 이미지가 없습니다.';list.append(empty);}
}
 $('referenceBrowse').onclick=()=>$('referenceFile').click();
 $('referenceClear').onclick=()=>{selectReference(null,false);$('referenceStatus').textContent='';};
async function imageFrom(url){const img=new Image();img.src=url;await img.decode();return img;}
async function saveReference(img,name,epoch=++referenceEpoch){
 uploading++;$('referenceStatus').textContent='레퍼런스를 불러오는 중…';
 try{if(TaggerPlatform.browser)throw Error('레퍼런스 생성에는 로컬 브리지가 필요합니다.');const scale=Math.min(1,4096/Math.max(img.naturalWidth||img.width,img.naturalHeight||img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round((img.naturalWidth||img.width)*scale));canvas.height=Math.max(1,Math.round((img.naturalHeight||img.height)*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);const reply=await TaggerIO.json('/api/reference/upload',{name,image:canvas.toDataURL('image/png')});if(epoch!==referenceEpoch)return;selectReference(reply.reference);$('referenceStatus').textContent='레퍼런스를 지정했습니다.';
 }finally{uploading--;}
}
async function useFile(file){if(!file)return;const epoch=++referenceEpoch,url=URL.createObjectURL(file);uploading++;try{await saveReference(await imageFrom(url),file.name,epoch);}finally{uploading--;URL.revokeObjectURL(url);}}
$('referenceFile').onchange=async e=>{try{await useFile(e.target.files[0]);}catch(e){error(e);$('referenceStatus').textContent=e.message;}finally{e.target.value='';}};
$('referenceUseOriginal').onclick=()=>saveReference(previewImg,currentFilename||'original.png').catch(error);
$('referenceUseResult').onclick=async()=>{const epoch=++referenceEpoch;try{const item=window.__generationActions?.selected();if(!item?.url)throw Error('생성 이미지를 먼저 선택하세요.');await saveReference(await imageFrom(item.url),item.label||'generated.png',epoch);}catch(e){error(e);}};
$('referenceDrop').addEventListener('dragover',e=>{e.preventDefault();});$('referenceDrop').addEventListener('drop',e=>{e.preventDefault();void useFile(e.dataTransfer.files[0]).catch(error);});
 return {settings,render,selectReference,useFile};
}
const slots=[createSlot(referenceLibrary,0),createSlot(secondLibrary,1)];
refButton.onclick=()=>{ensure();renderRef();renderReference();refDialog.showModal();};
$('referenceClose').onclick=()=>refDialog.close();
refDialog.addEventListener('paste',e=>{
 const file=[...e.clipboardData.items].find(i=>i.type.startsWith('image/'))?.getAsFile();
 if(file){e.preventDefault();void slots[activeSlot].useFile(file).catch(error);}
});
// A separate canvas leaves pose / source rendering intact when moss mode is off.
const moss=document.createElement('section');moss.id='mossWorkspace';moss.hidden=true;moss.innerHTML='<section class="moss-main-canvas"><header><b>메인 프롬프트</b><button id="mossSceneButton" type="button">수정</button></header><textarea id="mossMainCanvasPrompt" readonly aria-readonly="true" aria-label="MOSS 메인 프롬프트" maxlength="10000" placeholder="전체 장면의 메인 프롬프트를 입력하세요."></textarea></section><div class="moss-canvas-dock"><div class="moss-toolbar" hidden><button id="mossTextButton" type="button" hidden>텍스트 입력하기</button><button id="mossDeleteRegion" type="button" hidden>영역 삭제</button></div></div><div class="moss-stage"><div id="mossGrid" tabindex="0" role="application" aria-label="드래그하여 영역을 만드는 MOSS 격자 캔버스"></div></div><p id="specialWorkflowStatus" role="status"></p>';$('exampleStage').append(moss);
const editors=document.createElement('nav');editors.id='mossRegionTabs';editors.className='moss-region-tabs';editors.hidden=true;editors.setAttribute('role','tablist');editors.setAttribute('aria-label','MOSS 태그 입력 영역');document.querySelector('.selected-deck-footer').prepend(editors);
const textDialog=document.createElement('dialog');textDialog.id='mossTextDialog';textDialog.className='moss-text-dialog';textDialog.innerHTML='<form><h3>표시할 텍스트</h3><p>선택한 영역에 들어갈 문구를 입력하세요. 영역을 선택하지 않았다면 새 텍스트 영역을 만듭니다.</p><textarea id="mossTextValue" rows="4" required aria-label="이미지에 표시할 텍스트"></textarea><div class="special-dialog-actions"><button type="button" id="mossTextCancel">취소</button><button type="submit">적용</button></div></form>';document.body.append(textDialog);let textTarget=null;
$('mossTextButton').onclick=()=>{textTarget=selected;$('mossTextValue').value=region()?M.regionContent(region()).text:'';textDialog.showModal();$('mossTextValue').focus();};$('mossTextCancel').onclick=()=>textDialog.close();
textDialog.querySelector('form').onsubmit=e=>{e.preventDefault();let r=data.regions.find(x=>x.id===textTarget);if(!r){r={id:crypto.randomUUID(),x:.25,y:.35,width:.5,height:.25,tags:'',text:'',character:false};data.regions.push(r);}if(selected!==r.id)select(r.id);r.text=$('mossTextValue').value;r.tags=String(r.tags||'').split(/\r?\n/).filter(line=>!/^\s*text\s*:/i.test(line)).join('\n');persist();textDialog.close();renderEditors();paint();refreshPreview();};

const mainDialog=document.createElement('dialog');mainDialog.id='mossMainDialog';mainDialog.className='moss-main-dialog';mainDialog.innerHTML='<form><header><h3>메인 프롬프트</h3><button type="button" id="mossMainClose" aria-label="취소">×</button></header><label>한국어 / 원문<textarea id="mossMainSource" rows="6" maxlength="5000" placeholder="장면, 배경, 인물의 관계를 문장으로 설명하세요."></textarea></label><div class="moss-main-english-head"><label for="mossMainEnglish">적용할 영어 프롬프트</label><button type="button" id="mossMainTranslate">영어로 번역</button></div><textarea id="mossMainEnglish" rows="6" maxlength="10000" placeholder="영어로 직접 입력하거나 번역 결과를 수정하세요."></textarea></label><p id="mossMainStatus" role="status"></p><div class="special-dialog-actions"><button type="submit" id="mossMainApply">적용</button></div></form>';document.body.append(mainDialog);let mainDialogKey='',translationSerial=0;
function openMainDialog(){if(!data)return;mainDialogKey=context;$('mossMainSource').value=data.sceneSource||data.scenePrompt||'';$('mossMainEnglish').value=data.scenePrompt||'';$('mossMainStatus').textContent='';mainDialog.showModal();$('mossMainSource').focus();}
function closeMainDialog(){translationSerial++;mainDialog.close();}
$('mossMainClose').onclick=closeMainDialog;
mainDialog.addEventListener('close',()=>{translationSerial++;$('mossMainTranslate').disabled=false;});
$('mossMainSource').oninput=()=>{$('mossMainEnglish').value='';translationSerial++;$('mossMainTranslate').disabled=false;};
async function translateMain(){const source=$('mossMainSource').value.trim(),key=mainDialogKey,serial=++translationSerial;if(!source)throw Error('번역할 문장을 입력하세요.');$('mossMainTranslate').disabled=true;$('mossMainStatus').textContent='영어로 번역하는 중…';try{const reply=await TaggerIO.json('/api/translate',{text:source},{signal:AbortSignal.timeout(35000)});if(serial!==translationSerial||key!==context||!mainDialog.open)return null;$('mossMainEnglish').value=reply.text;$('mossMainStatus').textContent='번역 결과를 확인하고 적용하세요.';return reply.text;}finally{if(serial===translationSerial)$('mossMainTranslate').disabled=false;}}
$('mossMainTranslate').onclick=()=>void translateMain().catch(e=>{$('mossMainStatus').textContent=e.message;});
mainDialog.querySelector('form').onsubmit=async e=>{e.preventDefault();const key=mainDialogKey;try{let english=$('mossMainEnglish').value.trim();const source=$('mossMainSource').value.trim();if(!english&&/[가-힣]/.test(source))english=await translateMain();else if(!english)english=source;if(english===null||key!==context)return;data.sceneSource=source;data.scenePrompt=english;persist();syncMainCanvas();closeMainDialog();refreshPreview();}catch(e){$('mossMainStatus').textContent=e.message;}};
function ensureFirstRegion(){if(!data.regions.length)data.regions.push({id:crypto.randomUUID(),x:.125,y:.125,width:.75,height:.75,tags:'',text:'',character:false});}
function enterFirstRegion(){if(selected||editorSwitching||templateLoading||tagLoadPending||tagLoadFailed||!isMoss()||!active())return;ensureFirstRegion();mainEditor=captureEditor();const source=originalPrompt(),first=data.regions[0];if(source&&data.importedSource!==source){if(!first.editor&&!first.tags){first.editor=clone(mainEditor);first.tags=source;}else{const combined=[...new Set([...parseTagText(first.tags||''),...parseTagText(source)])];first.editor={state:stateFromTags(combined),custom:Object.fromEntries(customKeys.map(k=>[k,'']))};first.tags=combined.join(', ');}data.importedSource=source;}data.scenePrompt=data.scenePrompt||'';data.mainNegative=window.__negative.negativePrompt();selected=first.id;applyEditor(regionSnapshot(first));persist();}

function captureEditor(){const name=currentFilename||'__draft__';captureState(name);return {state:clone(stateByFilename[name]||defaultState()),custom:Object.fromEntries(customKeys.map(k=>[k,String(userSettings[k]||'')]))};}
function applyEditor(snapshot){const before=suppressAutoSave;editorSwitching++;suppressAutoSave=true;clearTimeout(autoSaveTimer);try{Object.assign(userSettings,snapshot.custom);syncCustomPromptSidebarFromSettings();applyState(clone(snapshot.state));renderPrompt();}finally{suppressAutoSave=before;editorSwitching--;}}
function captureRegion(){const r=region();if(!r||editorSwitching)return;r.editor=captureEditor();r.tags=originalPrompt();persist();}
function regionSnapshot(r){if(r.editor)return clone(r.editor);const c=M.regionContent(r);if(c.text&&!r.text)r.text=c.text;r.tags=c.description;return {state:stateFromTags(parseTagText(c.description)),custom:Object.fromEntries(customKeys.map(k=>[k,'']))};}
function select(id){if(id===null){openMainDialog();return;}if(editorSwitching||selected===id)return;window.__tagUndoRedo?.commit();if(selected)captureRegion();else{mainEditor=captureEditor();data.mainPrompt=originalPrompt();data.mainNegative=window.__negative.negativePrompt();}const target=data.regions.find(r=>r.id===id);selected=target?.id||null;applyEditor(target?regionSnapshot(target):mainEditor);if(!target)mainEditor=null;persist();renderEditors();paint();refreshPreview();window.__workspaceLayout.queueDeck();window.__tagUndoRedo?.commit();}
function leaveRegion(){if(!selected)return;captureRegion();const restore=mainEditor;selected=null;if(restore)applyEditor(restore);mainEditor=null;renderEditors();}
function withMain(fn){if(editorSwitching||!selected||!mainEditor)return fn();captureRegion();const id=selected,r=region(),snapshot=clone(r.editor),main=mainEditor;selected=null;try{applyEditor(main);return fn();}finally{selected=id;mainEditor=main;applyEditor(snapshot);renderEditors();}}
function syncMainCanvas(){const input=$('mossMainCanvasPrompt');if(input.dataset.context!==context||document.activeElement!==input)input.value=data?.scenePrompt||'';input.dataset.context=context;}
const layoutHistories=new Map();
function layoutHistory(){if(!layoutHistories.has(context))layoutHistories.set(context,{past:[],future:[]});return layoutHistories.get(context);}
function layoutSnapshot(){captureRegion();return {regions:clone(data.regions),selected};}
function recordLayout(before){if(JSON.stringify(before.regions)===JSON.stringify(data.regions))return;const h=layoutHistory();h.past.push(before);if(h.past.length>100)h.past.shift();h.future=[];}
function restoreLayout(snapshot){leaveRegion();data.regions=clone(snapshot.regions);ensureFirstRegion();enterFirstRegion();if(snapshot.selected&&data.regions.some(r=>r.id===snapshot.selected))select(snapshot.selected);persist();renderEditors();paint();refreshPreview();$('mossGrid').focus({preventScroll:true});}
function handleCanvasUndo(event){if(!active()||!isMoss()||!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='z'||!event.target.closest?.('#mossWorkspace'))return false;event.preventDefault();event.stopImmediatePropagation();if(drag)return true;const h=layoutHistory(),from=event.shiftKey?h.future:h.past,to=event.shiftKey?h.past:h.future;if(from.length){to.push(layoutSnapshot());restoreLayout(from.pop());}return true;}
function deleteRegion(id){if(!data.regions.some(r=>r.id===id))return;const before=layoutSnapshot();leaveRegion();data.regions=data.regions.filter(r=>r.id!==id);ensureFirstRegion();enterFirstRegion();recordLayout(before);persist();renderEditors();paint();refreshPreview();$('mossGrid').focus({preventScroll:true});}
$('mossSceneButton').onclick=openMainDialog;$('mossDeleteRegion').onclick=()=>{if(!selected||selected===data.regions[0]?.id)return;const id=selected;leaveRegion();data.regions=data.regions.filter(r=>r.id!==id);enterFirstRegion();persist();renderEditors();paint();refreshPreview();};
function inlineText(){const list=$('selectedDeckList'),r=active()?region():null,old=list.querySelector('.moss-inline-text');if(!r?.text){old?.remove();return;}if(old?.dataset.text===r.text)return;old?.remove();const row=document.createElement('li');row.className='selected-tag-row moss-inline-text';row.dataset.text=r.text;const button=document.createElement('button');button.type='button';button.className='selected-tag-main';button.textContent='text: '+r.text;button.onclick=()=>$('mossTextButton').click();const del=document.createElement('button');del.type='button';del.textContent='×';del.setAttribute('aria-label','표시 텍스트 삭제');del.onclick=e=>{e.stopPropagation();r.text='';persist();inlineText();paint();refreshPreview();};row.append(button,del);list.append(row);}
new MutationObserver(inlineText).observe($('selectedDeckList'),{childList:true});
function renderEditors(){if(!data)return;editors.replaceChildren();for(const [id,label]of data.regions.map((r,i)=>[r.id,String(i+1)])){const button=document.createElement('button');button.type='button';button.role='tab';button.textContent=label;button.dataset.regionId=id||'main';button.setAttribute('aria-selected',String(selected===id));button.onclick=()=>select(id);editors.append(button);}inlineText();}

// Overlay only current-template completed results; never persist a result URL.
const previewTools=document.createElement('div');previewTools.className='moss-preview-tools';previewTools.innerHTML='<label class="ui-switch hud-switch"><span class="ui-switch-label">미리보기</span><input id="mossOverlayToggle" type="checkbox" role="switch" checked><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label><label class="moss-opacity-label">불투명도<input id="mossOverlayOpacity" type="range" min="0" max="100" step="5" value="55"><span id="mossOverlayPercent">55%</span></label><span id="mossOverlayCaption" role="status" hidden></span>';moss.querySelector('.moss-canvas-dock').append(previewTools);
const overlayImage=document.createElement('img');overlayImage.id='mossOverlayImage';overlayImage.className='moss-overlay-image';overlayImage.alt='MOSS 배치 위에 겹쳐 보는 생성 이미지';overlayImage.hidden=true;overlayImage.draggable=false;
const overlayGrid=document.createElement('div');overlayGrid.className='moss-overlay-grid';overlayGrid.setAttribute('aria-hidden','true');
const regionLayer=document.createElement('div');regionLayer.id='mossBoxLayer';regionLayer.className='moss-box-layer';$('mossGrid').append(overlayImage,overlayGrid,regionLayer);let failedOverlayKey='';
function overlayOptions(){const saved=data?.overlayPreview||{};return {enabled:saved.enabled!==false,opacity:Number.isFinite(saved.opacity)?Math.max(0,Math.min(1,saved.opacity)):.55};}
function syncOverlay(){
 const options=overlayOptions(),enabled=active()&&isMoss()&&options.enabled;
 $('mossOverlayToggle').checked=options.enabled;$('mossOverlayOpacity').value=String(Math.round(options.opacity*100));$('mossOverlayPercent').textContent=Math.round(options.opacity*100)+'%';overlayImage.style.opacity=String(options.opacity);
 const rows=(window.__workspaceOwnership?.visibleItems('generate')||[]).filter(r=>r.status==='done'&&r.url&&!r.trashRegistry&&!r.deletedRegistry&&!r.missingRegistry&&!r.unavailableLibrary);
 const item=rows.find(r=>r.id===selectedGenerationPreviewId)||rows[0];$('mossGrid').style.setProperty('--moss-hud-opacity',String(enabled&&item?1-options.opacity*.7:1));
 $('mossOverlayOpacity').disabled=!enabled||!item;
 if(!enabled||!item){overlayImage.hidden=true;overlayImage.removeAttribute('src');overlayImage.dataset.key='';$('mossOverlayCaption').textContent=options.enabled?'생성 이미지 없음':'미리보기 끔';return;}
 const key=context+'|'+(item.assetId||item.id)+'|'+item.url;
 if(failedOverlayKey===key){overlayImage.hidden=true;$('mossOverlayCaption').textContent='이미지 파일을 불러올 수 없습니다.';return;}
 $('mossOverlayCaption').textContent='미리보기 표시 중';overlayImage.hidden=false;
 if(overlayImage.dataset.key!==key){overlayImage.dataset.key=key;overlayImage.onerror=()=>{if(overlayImage.dataset.key!==key)return;failedOverlayKey=key;overlayImage.hidden=true;$('mossOverlayCaption').textContent='이미지 파일을 불러올 수 없습니다.';};overlayImage.src=item.url;}
}
$('mossOverlayToggle').onchange=()=>{data.overlayPreview={...overlayOptions(),enabled:$('mossOverlayToggle').checked};persist();syncOverlay();};
$('mossOverlayOpacity').oninput=()=>{data.overlayPreview={...overlayOptions(),opacity:Number($('mossOverlayOpacity').value)/100};persist();syncOverlay();};
const renderOverlayPreview=renderGenerationPreview;renderGenerationPreview=function(){const result=renderOverlayPreview.apply(this,arguments);syncOverlay();return result;};

function paint(){if(!data)return;syncMainCanvas();const grid=$('mossGrid'),s=size();grid.style.aspectRatio=s.width+'/'+s.height;grid.style.setProperty('--moss-cell-x',(1600/s.width)+'%');grid.style.setProperty('--moss-cell-y',(1600/s.height)+'%');
 regionLayer.replaceChildren();for(const [i,r]of data.regions.entries()){const box=document.createElement('div');box.className='moss-box'+(r.id===selected?' selected':'')+(M.regionContent(r).type==='text'?' text-region':'');box.dataset.regionId=r.id;box.tabIndex=0;box.setAttribute('role','button');box.setAttribute('aria-label','영역 '+(i+1));Object.assign(box.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.width*100+'%',height:r.height*100+'%'});const badge=document.createElement('span');badge.className='moss-box-number';badge.textContent=String(i+1);const caption=document.createElement('span');caption.className='moss-box-caption';const c=M.regionContent(r);
 if(c.description){const description=document.createElement('span');description.className='moss-box-description';description.textContent=c.description;caption.append(description);}
 if(c.text){const text=document.createElement('span');text.className='moss-box-text';text.textContent='text: '+c.text;caption.append(text);}
 const actions=document.createElement('div');actions.className='moss-box-actions';
 const textButton=document.createElement('button');textButton.type='button';textButton.className='moss-region-text';textButton.textContent='T';textButton.title='영역 '+(i+1)+' 텍스트 입력';textButton.setAttribute('aria-label',textButton.title);
 const deleteButton=document.createElement('button');deleteButton.type='button';deleteButton.className='moss-region-delete';deleteButton.textContent='×';deleteButton.title='영역 '+(i+1)+' 삭제';deleteButton.setAttribute('aria-label',deleteButton.title);
 const humanButton=document.createElement('button');humanButton.type='button';humanButton.className='moss-region-human';humanButton.textContent='H';humanButton.title='영역 '+(i+1)+' 인물';humanButton.setAttribute('aria-label',humanButton.title);humanButton.setAttribute('aria-pressed',String(!!r.character));humanButton.disabled=c.type==='text';humanButton.onclick=e=>{e.stopPropagation();r.character=!r.character;persist();paint();refreshPreview();};
 for(const button of [textButton,humanButton,deleteButton]){button.onpointerdown=e=>e.stopPropagation();button.onkeydown=e=>e.stopPropagation();}
 textButton.onclick=e=>{e.stopPropagation();select(r.id);$('mossTextButton').click();};deleteButton.onclick=e=>{e.stopPropagation();deleteRegion(r.id);};actions.append(textButton,humanButton,deleteButton);
 const resize=document.createElement('span');resize.className='moss-resize';resize.dataset.resize='true';box.append(badge,caption,actions,resize);box.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(r.id);}};regionLayer.append(box);}
 $('mossDeleteRegion').disabled=!region()||selected===data.regions[0]?.id;fitGrid();syncOverlay();
}
function fitGrid(){if(!active())return;const stage=moss.querySelector('.moss-stage'),s=size();const width=Math.max(32,Math.min(stage.clientWidth-8,(stage.clientHeight-8)*s.width/s.height));const next=width+'px';if($('mossGrid').style.width!==next)$('mossGrid').style.width=next;}
let fitFrame=0;new ResizeObserver(()=>{if(!fitFrame)fitFrame=requestAnimationFrame(()=>{fitFrame=0;fitGrid();});}).observe(moss.querySelector('.moss-stage'));
function point(e){const rect=$('mossGrid').getBoundingClientRect(),s=size();return {x:Math.max(0,Math.min(1,Math.round((e.clientX-rect.left)/rect.width*s.width/16)*16/s.width)),y:Math.max(0,Math.min(1,Math.round((e.clientY-rect.top)/rect.height*s.height/16)*16/s.height))};}
const resetTags=document.createElement('button');resetTags.id='selectedTagReset';resetTags.type='button';resetTags.className='generation-preview-clear-btn';resetTags.textContent='초기화';$('selectedTagSort').before(resetTags);
resetTags.onclick=()=>{if(!confirm('모든 태그를 제거합니다.\n정말 진행하시겠습니까?'))return;window.__tagUndoRedo?.commit();const empty=Object.fromEntries(customKeys.map(k=>[k,'']));if(active()&&region())region().text='';Object.assign(userSettings,empty);syncCustomPromptSidebarFromSettings();const initial=defaultState();applyState({...initial,characterSlots:{activeId:'main',slots:[{id:'main',state:initial,custom:empty,wildcards:[]}]}});renderPrompt();if(active()&&region()){captureRegion();persist();renderEditors();paint();refreshPreview();}else{if(currentFilename)captureState(currentFilename);persistUserSettings();scheduleAutoSaveCurrent();}window.__tagUndoRedo?.commit();};
const grid=$('mossGrid');grid.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();grid.focus({preventScroll:true});captureRegion();const priorSelected=selected,p=point(e),box=e.shiftKey?null:e.target.closest('.moss-box'),before=clone(data);if(box){select(box.dataset.regionId);drag={mode:e.target.dataset.resize?'resize':'move',start:p,initial:clone(region()),before,priorSelected,id:selected};}else{const r={id:crypto.randomUUID(),x:p.x,y:p.y,width:0,height:0,tags:'',text:'',character:false};data.regions.push(r);select(r.id);drag={mode:'draw',start:p,before,priorSelected,id:r.id};}grid.setPointerCapture(e.pointerId);paint();});
grid.addEventListener('pointermove',e=>{if(!drag)return;e.preventDefault();e.stopPropagation();const p=point(e),r=region(),s=size(),minW=16/s.width,minH=16/s.height;if(drag.mode==='draw'){r.x=Math.min(p.x,drag.start.x);r.y=Math.min(p.y,drag.start.y);r.width=Math.abs(p.x-drag.start.x);r.height=Math.abs(p.y-drag.start.y);}else if(drag.mode==='move'){r.x=Math.max(0,Math.min(1-r.width,drag.initial.x+p.x-drag.start.x));r.y=Math.max(0,Math.min(1-r.height,drag.initial.y+p.y-drag.start.y));}else{r.width=Math.max(minW,Math.min(1-r.x,drag.initial.width+p.x-drag.start.x));r.height=Math.max(minH,Math.min(1-r.y,drag.initial.height+p.y-drag.start.y));}paint();});
function endDrag(e,cancel=false){if(!drag)return;e.stopPropagation();if(cancel||region().width<=0||region().height<=0){leaveRegion();data=drag.before;}if(!cancel)recordLayout({regions:drag.before.regions,selected:drag.priorSelected});drag=null;enterFirstRegion();persist();renderEditors();paint();refreshPreview();}
grid.addEventListener('pointerup',e=>endDrag(e));grid.addEventListener('pointercancel',e=>endDrag(e,true));grid.addEventListener('keydown',e=>{if(e.key==='Delete'&&region()){e.preventDefault();deleteRegion(selected);}if(e.key==='Escape'){if(drag){leaveRegion();data=drag.before;drag=null;persist();}select(data.regions[0]?.id);}});
// Normal tags now use the original editor; only literal text has a separate field.
function addSelectedTag(){return false;}
function removeSelectedTag(){return false;}
const addCustom=addCustomPromptTag;addCustomPromptTag=function(raw){if(active()&&region()&&/^text\s*:/i.test(String(raw))){region().text=String(raw).replace(/^text\s*:\s?/i,'');persist();inlineText();paint();refreshPreview();return true;}return addCustom.apply(this,arguments);};
const originalPrompt=getWorkflowPromptText;getWorkflowPromptText=function(){if(!data)return originalPrompt.apply(this,arguments);const base=isMoss()?data.scenePrompt||'':originalPrompt.apply(this,arguments);const text=isMoss()?M.preview(data):'';return text?base+M.marker+text:base;};
function refreshPreview(){if(!isMoss())return;const text=getWorkflowPromptText();if($('promptPreview').textContent!==text)$('promptPreview').textContent=text;if($('promptOutputText').textContent!==text)$('promptOutputText').textContent=text;window.__promptDocument?.refresh();}
function sync(force=false){if(redrawing||editorSwitching)return;redrawing=true;try{if(selected&&context!==keyFor(api.current()))leaveRegion();const changed=ensure();if(mainDialog.open&&mainDialogKey!==context)closeMainDialog();const p=api.current(),profile=api.workspace+':'+p.id+':'+M.kind(p);if(profile!==lastProfile){lastProfile=profile;if(M.kind(p)==='moss'&&api.workspace!=='inpaint'){if(!userSettings.mossMode)setUserSetting('mossMode',true);}else if(lastProfile&&document.documentElement.classList.contains('moss-mode'))setUserSetting('mossMode',false);force=true;}
 $('mossModeToggle').checked=!!userSettings.mossMode;const on=active();if(!on&&selected)leaveRegion();if(on)enterFirstRegion();if(selected)captureRegion();document.documentElement.classList.toggle('moss-mode',on);moss.hidden=editors.hidden=!on;if(!on&&textDialog.open)textDialog.close();renderRef();renderReference();if(changed||force)renderEditors();inlineText();if(on)paint();else syncOverlay();refreshPreview();
 }finally{redrawing=false;}}
window.__specialWorkflow={handleCanvasUndo,addSelectedTag,removeSelectedTag,capture(p){if(!M.kind(p))return undefined;ensure();if(uploading)throw Error('레퍼런스 이미지 저장이 끝난 뒤 생성하세요.');captureRegion();if(isMoss())ensureFirstRegion();const result=clone(data);if(M.kind(p)==='ref'&&!result.reference?.token)throw Error('레퍼런스 버튼에서 이미지를 지정하세요.');return result;},payload(p){if(M.kind(p)!=='ref')return {};return {reference_assets:{adapter_node:p.bindings.refAdapter[0].node,token:p.specialInput.reference.token,token_2:p.specialInput.reference2?.token}};},restore(input,profileId){if(!input)return;const select=$('wfProfile');if(profileId&&[...select.options].some(o=>o.value===profileId)){select.value=profileId;select.dispatchEvent(new Event('change'));}ensure();data=clone(input);if(M.kind(api.current())==='ref'){slots[0].selectReference(input.reference);slots[1].selectReference(input.reference2);}persist();selected=null;sync(true);},leaveRegion,flushEditor(){captureRegion();persist();},editingRegion:()=>active()&&!!selected,switchingEditor:()=>!!editorSwitching,editKey:()=>active()&&selected?context+':region:'+selected:null,settingsForPersistence(settings){return selected&&mainEditor?{...settings,...mainEditor.custom}:settings;},sync,inspect:()=>({context,selected,data:clone(data),active:active()})};
const render=renderPrompt;renderPrompt=function(){const result=render.apply(this,arguments);sync();return result;};const apply=applySettingsVisualState;applySettingsVisualState=function(){const result=apply.apply(this,arguments);sync(true);return result;};
const load=loadIndex;loadIndex=async function(){templateLoading++;leaveRegion();try{return await load.apply(this,arguments);}finally{templateLoading--;sync(true);}};$('wfProfile').addEventListener('change',leaveRegion,true);
const captureGeneration=window.__workspaceCommands.captureGeneration;window.__workspaceCommands.captureGeneration=function(){return withMain(()=>captureGeneration.apply(this,arguments));};
const negative=window.__negative.negativePrompt;window.__negative.negativePrompt=function(){return selected&&mainEditor&&!editorSwitching?data.mainNegative||'':negative.apply(this,arguments);};
const scheduleSave=scheduleAutoSaveCurrent;scheduleAutoSaveCurrent=function(){if(selected||editorSwitching){clearTimeout(autoSaveTimer);return;}return scheduleSave.apply(this,arguments);};
window.addEventListener('workflow-profile-updated',()=>sync(true));
// The quick panel exposes the same profile selector as advanced settings.
const quickWorkflow=document.createElement('select');quickWorkflow.id='quickWorkflowSelect';quickWorkflow.setAttribute('aria-label','워크플로 선택');quickWorkflow.title='워크플로 바로 선택';const modelRow=document.createElement('div');modelRow.id='quickModelRow';modelRow.className='quick-model-row';$('quickProfile').after(modelRow);const customButton=$('quickAdvanced');customButton.textContent='+';customButton.title='커스텀 워크플로';customButton.setAttribute('aria-label','커스텀 워크플로');modelRow.append(quickWorkflow,customButton);modelRow.after($('quickConnection'));
function syncQuickWorkflow(){const source=$('wfProfile'),values=[...source.options].map(o=>[o.value,o.textContent]),signature=JSON.stringify(values);if(quickWorkflow.dataset.options!==signature){quickWorkflow.replaceChildren(...values.map(([value,text])=>{const option=document.createElement('option');option.value=value;option.textContent=text;return option;}));quickWorkflow.dataset.options=signature;}quickWorkflow.value=source.value;quickWorkflow.hidden=api.workspace==='inpaint'||$('quickNormalPanel').hidden;modelRow.hidden=quickWorkflow.hidden;$('quickInpaintModelRow').hidden=!quickWorkflow.hidden;$('ipProfile').hidden=true;$('ipConnection').hidden=!quickWorkflow.hidden||!$('ipConnection').textContent;}
quickWorkflow.onchange=()=>{const source=$('wfProfile');source.value=quickWorkflow.value;source.dispatchEvent(new Event('change',{bubbles:true}));syncQuickWorkflow();};
new MutationObserver(syncQuickWorkflow).observe($('wfProfile'),{childList:true});new MutationObserver(syncQuickWorkflow).observe($('quickNormalPanel'),{attributes:true,attributeFilter:['hidden']});window.addEventListener('workflow-profile-updated',syncQuickWorkflow);syncQuickWorkflow();

window.addEventListener('resize',fitGrid);for(const id of ['sizePreset','sizeMultiplier'])$(id)?.addEventListener('change',()=>{if(active())paint();});sync(true);
})();
