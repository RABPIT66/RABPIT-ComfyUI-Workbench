(()=>{'use strict';if(!window.__wdTagger)return;
const $=id=>document.getElementById(id),parse=text=>parseTagText(String(text||'').replace(/\r?\n/g,', ')),model=window.TaggerWDBatchModel.create({parse,decode:raw=>window.__tagWeights.decode(raw),normalize:normalizeTag});
const dialog=document.createElement('dialog');dialog.id='wdBatchDialog';dialog.className='image-viewer-dialog wd-batch-dialog';dialog.setAttribute('aria-labelledby','wdBatchTitle');
dialog.innerHTML='<header class="image-dialog-head"><div class="image-dialog-caption"><b id="wdBatchTitle">일괄 태그 분석</b><span id="wdBatchFolder"></span></div><div class="image-dialog-actions"><button type="button" id="wdBatchSingle">단일 비교</button><button type="button" id="wdBatchRefresh">새로고침</button><button type="button" id="wdBatchClose" aria-label="일괄 태그 분석 닫기">×</button></div></header><div class="wd-batch-body"><aside class="wd-batch-options"><label>분석 모델<select id="wdBatchModel"><option value="wd-eva02-large-tagger-v3">WD EVA02 Large v3</option><option value="kagami-24k">Kagami-24k</option></select></label><label>맨 앞에 추가할 태그<textarea id="wdBatchPrefix" rows="3" placeholder="예: masterpiece, best quality"></textarea></label><label>제외할 태그<textarea id="wdBatchExclude" rows="4" placeholder="예: watermark, text, signature"></textarea></label><p class="wd-batch-note">쉼표 또는 줄바꿈으로 구분합니다. 밑줄과 공백은 같은 태그로 처리합니다. 제외 목록은 앞에 추가할 태그에도 적용합니다.</p><label>분석 후 threshold <output id="wdBatchThresholdValue">0.22</output><input id="wdBatchThreshold" type="range" min="0.01" max="1" step="0.01" value="0.22"></label><p id="wdBatchModelStatus" role="status"></p><p class="wd-batch-note">선택한 이미지만 분석합니다. 결과 확인 후 선택한 템플릿의 태그 파일만 교체합니다.</p></aside><section class="wd-batch-results"><div class="wd-batch-toolbar"><label><input type="checkbox" id="wdBatchSelectAll"> 전체 선택</label><div class="wd-batch-filters" role="group" aria-label="상태 필터"><button type="button" data-batch-filter="all" aria-pressed="true">전체</button><button type="button" data-batch-filter="selected" aria-pressed="false">선택</button><button type="button" data-batch-filter="ready" aria-pressed="false">교체 대기</button><button type="button" data-batch-filter="error" aria-pressed="false">오류</button></div><input type="search" id="wdBatchSearch" placeholder="파일명 검색" aria-label="일괄 분석 이미지 검색"><span id="wdBatchCount"></span></div><div id="wdBatchGrid"></div></section></div><footer class="wd-batch-footer"><p id="wdBatchStatus" role="status"></p><progress id="wdBatchProgress" max="1" value="0" hidden></progress><button type="button" id="wdBatchStop" hidden>중지</button><button type="button" id="wdBatchAnalyze" disabled>선택 이미지 분석</button><button type="button" id="wdBatchApply" disabled>선택 템플릿 태그 교체</button></footer>';
document.body.append(dialog);let session=null,rows=[],busy='',stop=false,loading=false,models=[],loadSerial=0,statusFilter='all';
const fields=['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom','customPromptNegative'],message=text=>$('wdBatchStatus').textContent=text;
const directory=()=>String(WorkingDirectoryPath||WorkingDirectoryName||selectedDirectoryHandle?.name||'');
const folderKey=()=>JSON.stringify([directory(),!!BridgeWorkingDirectoryActive]);
const pending=row=>window.__unsaved?.pendingSnapshot(row.key)||null;
const pendingStamp=row=>pending(row)?.value??null;
const options=()=>({prefix:$('wdBatchPrefix').value,exclude:$('wdBatchExclude').value,threshold:Number($('wdBatchThreshold').value)});
const proposal=row=>model.compose(row.result,options());
const selected=()=>rows.filter(row=>row.selected);
const signature=tags=>tags.join('\u0000');
const textSignature=text=>JSON.stringify(parse(text).map(raw=>{const decoded=window.__tagWeights.decode(raw);return [model.key(raw),decoded.weight];}));
function inScope(){return session&&session.scope===folderKey()&&rows.every(row=>imageFiles.includes(row.file));}
function sync(){
 const chosen=selected(),ready=chosen.filter(row=>row.result&&!row.error&&signature(proposal(row))!==row.appliedSignature),valid=!!session&&inScope();
 $('wdBatchCount').textContent=chosen.length+' / '+rows.length+'개 선택';
 $('wdBatchSelectAll').checked=!!rows.length&&chosen.length===rows.length;$('wdBatchSelectAll').indeterminate=chosen.length>0&&chosen.length<rows.length;$('wdBatchSelectAll').disabled=!!busy||loading||!rows.length;
 $('wdBatchAnalyze').disabled=!!busy||loading||!chosen.length||!valid||!models.includes($('wdBatchModel').value);
 $('wdBatchApply').disabled=!!busy||loading||!ready.length||!valid;
 for(const id of ['wdBatchModel','wdBatchPrefix','wdBatchExclude','wdBatchThreshold','wdBatchRefresh'])$(id).disabled=!!busy||loading;
 $('wdBatchClose').disabled=busy==='save';$('wdBatchSingle').disabled=!!busy;$('wdBatchStop').hidden=!busy;$('wdBatchStop').disabled=stop;$('wdBatchProgress').hidden=!busy;
 $('wdBatchThreshold').disabled=!!busy||loading||!rows.some(row=>row.result?.scores?.length);
 if(!busy&&models.includes($('wdBatchModel').value)&&rows.some(row=>row.result)&&!rows.some(row=>row.result?.scores?.length))$('wdBatchModelStatus').textContent='점수 재필터링은 Workbench 노드를 업데이트한 뒤 사용할 수 있습니다.';
 for(const row of rows)if(row.checkbox)row.checkbox.disabled=!!busy||!row.loaded||!!row.loadError;
}
function source(row){if(row.file instanceof Blob){if(!row.url)row.url=URL.createObjectURL(row.file);return row.url;}return getSourcePreviewUrl(row.file);}
function release(){for(const row of rows)if(row.url){URL.revokeObjectURL(row.url);row.url=null;}}
const thumbnails=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){const img=entry.target,row=rows.find(r=>r.path===img.dataset.path);if(row)img.src=source(row);thumbnails.unobserve(img);}},{rootMargin:'250px'});
function renderRow(row){
 if(!row.card)return;row.card.classList.toggle('is-selected',row.selected);row.checkbox.checked=row.selected;
 const tags=row.result?proposal(row):[],diff=row.result?tags.length-row.tags.length:0;
 const deltaText=row.result&&!row.error?(' → '+tags.length+'개 ('+(diff>=0?'+':'')+diff+')'):'';
 row.count.textContent=row.loaded?'현재 태그 '+row.tags.length+'개'+(row.pendingBaseline!==null?' · 미저장 편집 포함':'')+deltaText:'태그 수 확인 중…';
 row.preview.textContent=tags.join(', ');row.details.hidden=!row.result;row.summary.textContent='분석 후 교체 '+tags.length+'개';
 row.state.textContent=row.loadError||row.error||row.phase||(row.result?(signature(tags)===row.appliedSignature?'교체 완료':'분석 완료 · 교체 전'):'분석 전');row.state.classList.toggle('is-error',!!row.error||!!row.loadError);
}
function render(){
 thumbnails.disconnect();const host=$('wdBatchGrid');host.replaceChildren();
 if(!rows.length){const empty=document.createElement('p');empty.className='wd-batch-empty';empty.textContent='폴더 열기로 이미지가 있는 작업 폴더를 먼저 선택하세요.';host.append(empty);sync();return;}
 for(const row of rows){
  const card=document.createElement('article');card.className='wd-batch-card';card.dataset.path=row.path;
  const label=document.createElement('label');label.className='wd-batch-pick';const check=document.createElement('input');check.type='checkbox';check.setAttribute('aria-label',row.path+' 선택');const name=document.createElement('span');name.textContent=row.path;label.append(check,name);
  const img=document.createElement('img');img.alt=row.path;img.loading='lazy';img.dataset.path=row.path;
  const count=document.createElement('b'),state=document.createElement('p');state.className='wd-batch-row-status';
  const details=document.createElement('details'),summary=document.createElement('summary'),preview=document.createElement('p');preview.className='wd-batch-tags';details.append(summary,preview);
  card.append(label,img,count,state,details);host.append(card);Object.assign(row,{card,checkbox:check,count,state,details,summary,preview});
  check.onchange=()=>{row.selected=check.checked;renderRow(row);sync();};img.onclick=()=>{if(!check.disabled){check.click();}};thumbnails.observe(img);renderRow(row);
 }
 search();sync();
}
function search(){
 const query=$('wdBatchSearch').value.trim().toLowerCase();
 for(const row of rows){
  if(!row.card)continue;
  const matchQuery=row.path.toLowerCase().includes(query);
  let matchState=true;
  if(statusFilter==='selected')matchState=row.selected;
  else if(statusFilter==='ready')matchState=!!row.result&&!row.error&&signature(proposal(row))!==row.appliedSignature;
  else if(statusFilter==='error')matchState=!!row.error||!!row.loadError;
  row.card.hidden=!matchQuery||!matchState;
 }
}
for(const button of dialog.querySelectorAll('[data-batch-filter]'))button.onclick=()=>{statusFilter=button.dataset.batchFilter||'all';for(const b of dialog.querySelectorAll('[data-batch-filter]'))b.setAttribute('aria-pressed',String(b===button));search();};
$('wdBatchSingle').onclick=()=>{if(busy)return;dialog.close();$('wdOpen')?.click();};
function savePreferences(){userSettings.wdBatchSettings={prefix:$('wdBatchPrefix').value,exclude:$('wdBatchExclude').value,model:$('wdBatchModel').value};persistUserSettings();}
function refreshResults(){for(const row of rows)renderRow(row);$('wdBatchThresholdValue').textContent=Number($('wdBatchThreshold').value).toFixed(2);sync();}
for(const id of ['wdBatchPrefix','wdBatchExclude','wdBatchThreshold'])$(id).oninput=()=>{refreshResults();savePreferences();};
$('wdBatchSearch').oninput=search;
$('wdBatchSelectAll').onchange=event=>{for(const row of rows)if(row.loaded&&!row.loadError)row.selected=event.target.checked;refreshResults();};
function storedSource(file){const keys=siblingTxtKeys(file),path=getFileRelativePath(file),base=path.replace(/\.[^/.]+$/,''),candidates=Object.entries(textFilesByPath).filter(([key])=>key===base+'_tag.txt'||key.startsWith(base+'_tag_')&&/^\d+\.txt$/i.test(key.slice((base+'_tag_').length)));candidates.sort(([a,fa],[b,fb])=>Number(fb.lastModified||0)-Number(fa.lastModified||0)||b.localeCompare(a,undefined,{numeric:true}));const found=candidates[0]||keys.slice(0,2).filter(k=>textFilesByPath[k]).map(k=>[k,textFilesByPath[k]])[0];return {file:found?.[1],primary:textFilesByPath[base+'_tag.txt']||null};}
async function readBaseline(row){const found=storedSource(row.file),content=found.file?await found.file.text():'',primaryContent=found.primary?(found.primary===found.file?content:await found.primary.text()):'';return {content,expectedTagFile:{exists:!!found.primary,content:primaryContent}};}
async function loadRows(){
 if(busy)return;const ticket=++loadSerial;release();loading=true;
 session={scope:folderKey(),directory:directory(),workdir:WorkingDirectoryPath,folderName:WorkingDirectoryName,bridge:!!BridgeWorkingDirectoryActive,handle:selectedDirectoryHandle,address:sanitizeComfyBaseUrl(userSettings.comfyuiAddress)};
 rows=imageFiles.filter(file=>/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)).map(file=>{const path=getFileRelativePath(file);return {file,path,key:session.directory+'|'+path,selected:false,loaded:false,tags:[],result:null,appliedSignature:null};});
 $('wdBatchFolder').textContent=session.directory||'폴더 미선택';render();message(rows.length+'개 이미지의 태그 수를 확인하는 중…');
 let cursor=0,done=0;await Promise.all(Array.from({length:Math.min(4,rows.length)},async()=>{while(cursor<rows.length){const row=rows[cursor++];try{const baseline=await readBaseline(row);if(ticket!==loadSerial)return;Object.assign(row,baseline);row.pendingBaseline=pendingStamp(row);row.tags=parse(row.pendingBaseline??row.content);row.loaded=true;}catch(error){row.loadError=error.message;row.loaded=true;}done++;if(ticket===loadSerial){renderRow(row);message(done+' / '+rows.length+'개 태그 수 확인');}}}));
 if(ticket!==loadSerial)return;loading=false;message(rows.length?'교체할 템플릿을 선택하고 분석하세요.':'폴더 열기로 이미지가 있는 작업 폴더를 선택하세요.');sync();
}
async function loadModels(){const address=sanitizeComfyBaseUrl(userSettings.comfyuiAddress);models=[];$('wdBatchModelStatus').textContent='모델 확인 중…';sync();try{models=await window.__wdTagger.models(address);$('wdBatchModelStatus').textContent=models.includes($('wdBatchModel').value)?'':'선택한 모델이 없습니다. 태그 분석 창의 설치 안내를 확인하세요.';}catch(error){$('wdBatchModelStatus').textContent=error.message;}sync();}
$('wdBatchModel').onchange=()=>{savePreferences();for(const row of rows){row.result=null;row.appliedSignature=null;row.error='';}refreshResults();void loadModels();};
$('wdBatchRefresh').onclick=()=>void loadRows();
$('wdBatchOpen').onclick=()=>{$('wdDialog').close();if(!dialog.open)dialog.show();if(!session&&!busy){const saved=userSettings.wdBatchSettings||{};const choice=saved.model||userSettings.wdSettings?.model;if(['wd-eva02-large-tagger-v3','kagami-24k'].includes(choice))$('wdBatchModel').value=choice;$('wdBatchPrefix').value=saved.prefix||'';$('wdBatchExclude').value=saved.exclude||'';}if(!session||!inScope())void loadRows();else render();void loadModels();};
$('wdBatchStop').onclick=()=>{stop=true;message('현재 이미지 작업을 마친 뒤 중지합니다.');sync();};
$('wdBatchClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(busy)stop=true;else release();});dialog.addEventListener('cancel',event=>{if(busy==='save'){event.preventDefault();$('wdBatchStop').click();}});
async function analyze(){
 if(busy||loading||!inScope())return;const chosen=selected().filter(r=>r.loaded&&!r.loadError),batchModel=$('wdBatchModel').value,address=sanitizeComfyBaseUrl(userSettings.comfyuiAddress);if(!chosen.length)return;
 busy='analyze';stop=false;$('wdBatchProgress').max=chosen.length;$('wdBatchProgress').value=0;sync();let completed=0,failed=0;
 try{for(const row of chosen){if(stop||!inScope())break;row.phase='분석 중…';row.error='';renderRow(row);try{const baseline=await readBaseline(row);row.pendingBaseline=pendingStamp(row);row.tags=parse(row.pendingBaseline??baseline.content);Object.assign(row,baseline);row.result=await window.__wdTagger.analyzeResult(source(row),{address,model:batchModel,threshold:.22,character_threshold:.22,onStatus:text=>message((completed+failed+1)+' / '+chosen.length+' · '+row.path+' · '+text)});row.appliedSignature=null;completed++;}catch(error){row.result=null;row.error='분석 실패: '+error.message;failed++;}row.phase='';renderRow(row);$('wdBatchProgress').value=completed+failed;}}
 finally{busy='';sync();message((stop?'중지 · ':'')+'분석 완료 '+completed+'개'+(failed?' · 실패 '+failed+'개':'')+' · 결과 확인 후 교체할 템플릿을 선택하세요.');if(!inScope())message('작업 폴더가 변경되었습니다. 새로고침으로 현재 폴더를 다시 불러오세요.');if(!dialog.open)release();}
}
function serializeResult(tags){
 const formatted=tags.map(raw=>{const decoded=window.__tagWeights.decode(raw),escaped=escapePromptTagParentheses(decoded.tag).replace(/_/g,' ').replace(/\s+/g,' ').trim(),token=decoded.explicit?'('+escaped+':'+decoded.weight+')':escaped;return userSettings.saveTokenFormat==='underscore'?token.replace(/\s+/g,'_'):token;}).filter(Boolean);
 return userSettings.txtSaveFormat==='newline'?formatted.join('\n')+(formatted.length?'\n':''):formatted.join(', ')+(formatted.length?', ':'');
}
function snapshot(tags){const state=defaultState();state.custom=tags.map(raw=>{const decoded=window.__tagWeights.decode(raw);return {checked:true,tag:decoded.tag,desc:window.__dictionary?.meta(decoded.tag)?.description||''};});state.tagWeights=Object.fromEntries(tags.map(raw=>window.__tagWeights.decode(raw)).filter(row=>row.explicit&&row.weight!==1).map(row=>[normalizeTag(row.tag),row.weight]));state.selectionOrder=tags.map(raw=>window.__tagWeights.decode(raw).tag);state.tagBoxOrder=tags.map(promptOrderKey);return {state,custom:Object.fromEntries(fields.map(key=>[key,key==='customPromptNegative'?String(userSettings[key]||''):'']))};}
async function apply(){
 if(busy||loading||!inScope())return;const chosen=selected().filter(r=>r.result&&!r.error&&signature(proposal(r))!==r.appliedSignature);if(!chosen.length)return;
 if(!session.bridge&&!session.handle){message('파일에 교체 저장할 수 있도록 폴더 열기로 쓰기 가능한 작업 폴더를 선택하세요.');return;}
 if(!session.bridge&&!await ensureDirectoryWritePermission(session.handle)){message('선택한 폴더의 파일 수정 권한이 필요합니다.');return;}
 if(chosen.some(row=>row.path===currentFilename)&&(window.__inpaint?.active||window.__specialWorkflow?.editingRegion?.())){message('현재 템플릿의 이미지 편집을 마친 뒤 태그를 교체하세요.');return;}
 const releases=chosen.map(row=>window.__tagSaves.holdReplacement(row.key));
 busy='save';stop=false;$('wdBatchProgress').max=chosen.length;$('wdBatchProgress').value=0;sync();let completed=0,failed=0;
 try{for(const row of chosen){if(stop||!inScope())break;row.phase='교체 저장 중…';renderRow(row);try{
  await window.__tagSaves.settle(row.key);const latest=await readBaseline(row);if(textSignature(latest.content)!==textSignature(row.content)||pendingStamp(row)!==row.pendingBaseline)throw Error('분석 후 태그 또는 편집 내용이 변경되었습니다. 다시 분석하세요.');
  const tags=proposal(row);if(!tags.length)throw Error('교체 결과가 비어 있습니다. 앞 태그·제외 목록·threshold를 확인하세요.');
  const value=serializeResult(tags),entry={key:row.key,value,file:row.file,filename:row.path,path:row.path,directory:session.directory,folderName:session.folderName,workdir:session.workdir,bridge:session.bridge,handle:session.handle,overwrite:true,expectedTagFile:latest.expectedTagFile,snapshot:snapshot(tags)};
  if(!await saveCurrentTags({entry,single:true,silent:false}))throw Error('태그 파일 저장에 실패했습니다. 파일 변경 또는 저장 권한을 확인하세요.');
  stateByFilename[row.path]=structuredClone(entry.snapshot.state);recognizedTagsByFilename[row.path]=parse(value);preserveUnmatchedSavedTagFiles.add(savedTagSourceKey(row.file));window.__unsaved?.acceptReplacement(entry);
  Object.assign(row,await readBaseline(row));row.tags=tags;row.pendingBaseline=pendingStamp(row);row.appliedSignature=signature(tags);completed++;
 }catch(error){row.error='교체 실패: '+error.message;failed++;}row.phase='';renderRow(row);$('wdBatchProgress').value=completed+failed;}}
 finally{for(const release of releases)release();busy='';window.__libraryLibrary?.refresh?.();sync();message((stop?'중지 · ':'')+'태그 교체 '+completed+'개'+(failed?' · 실패 '+failed+'개':'')+' · 선택하지 않은 템플릿은 유지했습니다.');}
}
$('wdBatchAnalyze').onclick=()=>void analyze();$('wdBatchApply').onclick=()=>void apply();
window.__wdBatch={open:()=>$('wdBatchOpen').click()};
})();
