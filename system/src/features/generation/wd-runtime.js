(()=>{
 'use strict';
 if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id);
 const railButton=document.createElement('button');
 railButton.id='wdOpen';railButton.type='button';railButton.className='workspace-tool-button';railButton.title='WD EVA02 Large v3 / Kagami 이미지 태그 분석';
 railButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 4h8l9 9-7 7-10-9z"/><circle cx="7.5" cy="8.5" r="1"/></svg><span>태그 분석</span>';
 $('customTagsOpenBtn').after(railButton);
 const dialog=document.createElement('dialog');dialog.id='wdDialog';dialog.className='image-viewer-dialog';dialog.setAttribute('aria-labelledby','wdTitle');
 dialog.innerHTML='<header class="image-dialog-head"><div class="image-dialog-caption"><b id="wdTitle">이미지 태그 비교</b><span id="wdCaption"></span><button type="button" id="wdSetupToggle" class="wd-setup-pill" hidden>모델 확인 중</button></div><div class="image-dialog-actions"><button type="button" id="wdImport">가져오기</button><button type="button" id="wdBatchOpen">일괄 실행</button><button type="button" id="wdClose" aria-label="WD 닫기">×</button></div></header>'+
  '<div class="wd-body"><aside class="wd-options"><section class="wd-option-group"><h3>분석 대상 이미지</h3><input type="file" id="wdFile" accept="image/*" hidden><p class="wd-import-help">이 창에 이미지 한 장을 드래그해서 놓을 수 있습니다.</p><div id="wdSources" class="wd-sources"></div></section>'+
  '<section class="wd-option-group wd-model-block"><label>분석 모델<select id="wdModel"><option value="wd-eva02-large-tagger-v3">WD EVA02 Large v3</option><option value="kagami-24k">Kagami-24k</option></select></label><button type="button" id="wdAnalyze" disabled>태그 분석</button><p id="wdStatus" role="status"></p></section>'+
  "<details id=\"wdSetup\" class=\"wd-install\"><summary>설치 · 다운로드 안내</summary><section id=\"wdSetupWd\"><p><b>WD EVA02 Large v3</b></p><ol><li>ComfyUI-Manager에서 <b>ComfyUI-WD14-Tagger</b>를 검색해 설치하고 ComfyUI를 재시작합니다. <a href=\"https://github.com/pythongosssss/ComfyUI-WD14-Tagger\" target=\"_blank\" rel=\"noopener noreferrer\">노드 설치 페이지</a></li><li>WD EVA02 모델은 첫 분석 때 자동 다운로드됩니다. 인터넷 연결이 필요합니다.</li><li>분석 후 점수 필터를 사용하려면 <a href=\"system/comfyui_nodes/WorkbenchTaggers.zip\" download=\"WorkbenchTaggers.zip\">Workbench 노드 ZIP</a>을 <b>ComfyUI/custom_nodes/</b>에 풀고 ComfyUI를 재시작합니다. 기존 WD14 모델을 그대로 사용하므로 추가 모델 다운로드는 없습니다.</li></ol><details><summary>모델 수동 다운로드 · 저장 위치</summary><p><a href=\"https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3\" target=\"_blank\" rel=\"noopener noreferrer\">공식 모델 페이지</a></p><p><a href=\"https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/model.onnx\" target=\"_blank\" rel=\"noopener noreferrer\">model.onnx 다운로드</a> → <b>wd-eva02-large-tagger-v3.onnx</b>로 이름을 바꿉니다.</p><p><a href=\"https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/selected_tags.csv\" target=\"_blank\" rel=\"noopener noreferrer\">selected_tags.csv 다운로드</a> → <b>wd-eva02-large-tagger-v3.csv</b>로 이름을 바꿉니다.</p><p>두 파일을 설치한 WD14 노드의 <b>models</b> 폴더에 넣습니다. 기본 위치:</p><code>ComfyUI/custom_nodes/ComfyUI-WD14-Tagger/models/</code><button type=\"button\" data-copy-path=\"ComfyUI/custom_nodes/ComfyUI-WD14-Tagger/models/\">경로 복사</button><p>별도 WD14 모델 경로를 설정했다면 해당 경로를 사용합니다. 파일을 넣은 뒤 ComfyUI를 재시작합니다.</p></details></section><section id=\"wdSetupKagami\" hidden><p><b>Kagami-24k</b></p><ol><li><a href=\"system/comfyui_nodes/WorkbenchTaggers.zip\" download=\"WorkbenchTaggers.zip\">Kagami 노드 ZIP 다운로드</a> 후 <b>ComfyUI/custom_nodes/</b>에 압축을 풉니다.</li><li>아래 위치의 <b>install.bat</b>을 실행합니다. ComfyUI의 Python을 찾아 필요한 패키지와 모델 약 660MB를 설치합니다.</li></ol><code>ComfyUI/custom_nodes/WorkbenchTaggers/install.bat</code><button type=\"button\" data-copy-path=\"ComfyUI/custom_nodes/WorkbenchTaggers/install.bat\">경로 복사</button><p>마지막으로 ComfyUI를 재시작하고 이 창을 다시 엽니다.</p><details><summary>모델 수동 다운로드 · 저장 위치</summary><p><a href=\"https://huggingface.co/Redstonexs/kagami-24k\" target=\"_blank\" rel=\"noopener noreferrer\">공식 모델 페이지</a></p><p><a href=\"https://huggingface.co/Redstonexs/kagami-24k/resolve/main/onnx/model_prob.onnx\" target=\"_blank\" rel=\"noopener noreferrer\">model_prob.onnx 다운로드</a><br><a href=\"https://huggingface.co/Redstonexs/kagami-24k/resolve/main/selected_tags.csv\" target=\"_blank\" rel=\"noopener noreferrer\">selected_tags.csv 다운로드</a></p><p>이름을 바꾸지 말고 두 파일을 아래 폴더에 함께 넣습니다.</p><code>ComfyUI/models/taggers/kagami-24k/</code><button type=\"button\" data-copy-path=\"ComfyUI/models/taggers/kagami-24k/\">경로 복사</button><p>노드 ZIP도 설치해야 합니다. 수동 Python 환경은 ComfyUI를 실행하는 환경에서 requirements.txt의 패키지를 준비합니다.</p></details></section><p id=\"wdSetupStatus\" role=\"status\"></p></details></aside>"+
  '<div class="image-dialog-stage wd-stage" id="wdDropZone" role="region" aria-label="태그 분석 이미지 드롭 영역"><span id="wdCropDirtyBadge" class="wd-crop-dirty-badge" hidden>크롭 변경됨 · 재분석 필요</span><p id="wdDropHint">이미지를 여기에 놓거나<br>상단의 가져오기를 누르세요.</p><img id="wdImage" alt="태그 분석 이미지" hidden><div class="wd-crop-bar"><span id="wdCropSummary" class="wd-crop-summary" hidden></span><button type="button" id="wdCropReset" class="wd-crop-reset" hidden>전체 복귀</button><button type="button" id="wdCrop" aria-label="크롭 영역 지정" aria-pressed="false" disabled></button></div></div>'+
  '<section class="wd-comparison"><div class="wd-result-tabs" role="tablist" aria-label="분석 결과 보기"><button type="button" id="wdCategoriesTab" role="tab" data-wd-view="categories" aria-selected="true" aria-controls="wdCategoriesPanel" tabindex="0"><span>분류 결과</span><span id="wdCategoriesBadge" class="wd-tab-badge"></span></button><button type="button" id="wdCompareTab" role="tab" data-wd-view="compare" aria-selected="false" aria-controls="wdComparisonPanel" tabindex="-1"><span>현재 태그와 비교</span><span id="wdCompareBadge" class="wd-tab-badge"></span></button></div>'+
  '<div id="wdResultControls" class="wd-result-controls" hidden><section id="wdResultFilter"><label class="wd-threshold-row"><span>표시 threshold</span><input type="range" id="wdFilter" min="0.01" max="1" step="0.01"><output id="wdFilterValue"></output></label><p id="wdFilterStatus" role="status"></p></section><div class="wd-quick-filter"><div class="wd-state-filters" role="group" aria-label="태그 상태 필터"><button type="button" data-wd-state-filter="all" aria-pressed="true">전체</button><button type="button" data-wd-state-filter="added" aria-pressed="false">+분석만</button><button type="button" data-wd-state-filter="removed" aria-pressed="false">-현재만</button><button type="button" data-wd-state-filter="common" aria-pressed="false">공통</button><button type="button" data-wd-state-filter="external" aria-pressed="false">*외부</button></div><input type="search" id="wdTagSearch" placeholder="태그 검색" aria-label="분석 태그 검색"></div></div>'+
  '<div class="wd-comparison-scroll"><section id="wdCategoriesPanel" role="tabpanel" aria-labelledby="wdCategoriesTab"><div class="wd-selection-toolbar"><div class="wd-selection-left"><label><input id="wdSelectAll" type="checkbox" disabled> 전체 선택</label><button type="button" id="wdDefaultCategories" class="wd-preset-btn" disabled>기본 5분류</button></div><span id="wdSelectionCount" role="status">0 / 0개 선택</span></div><p class="wd-interaction-hint"><span class="tag-added">초록 클릭: 추가</span><span class="tag-removed">빨강 우클릭: 삭제</span><span class="wd-deleted-legend">취소선 클릭: 복원</span><span class="wd-external-hint">*외부 사전</span></p><div id="wdCategoryTables" aria-live="polite"></div><p id="wdTaxonomyStatus" class="wd-category-note" role="status"></p><button type="button" id="wdTaxonomyRetry" hidden>분류표 다시 불러오기</button></section><section id="wdComparisonPanel" role="tabpanel" aria-labelledby="wdCompareTab" hidden><div class="wd-compare-head"><h3>이미지 생성 태그와 비교</h3><div class="wd-compare-mode" role="group" aria-label="비교 보기 방식"><button type="button" data-wd-compare-mode="flat" aria-pressed="true">점수순</button><button type="button" data-wd-compare-mode="grouped" aria-pressed="false">상태별</button></div></div><p class="wd-legend"><span class="tag-added generation-tag">분석에만 있음</span><span class="tag-removed generation-tag">현재 태그에만 있음</span><span class="generation-tag">공통 태그</span><span class="wd-deleted-legend">삭제한 태그</span></p><p class="wd-interaction-hint"><span class="tag-added">초록 클릭: 추가</span><span class="tag-removed">빨강 우클릭: 삭제</span></p><div id="wdDiff" aria-live="polite"></div></section></div>'+
  '<footer class="wd-tag-actions"><p id="wdApplyStatus" role="status"></p><span id="wdDirtyBadge" class="wd-dirty-badge" hidden></span><div class="wd-selected-actions"><button type="button" id="wdRollback" disabled>롤백</button><button type="button" id="wdSelectedReplace" disabled title="체크한 카테고리의 분석 태그로 교체하고 확정합니다.">결정</button></div><button type="button" id="wdApply" hidden aria-controls="wdApplyOptions" aria-expanded="false" disabled>태그 입력</button>'+
  '<div id="wdApplyOptions" hidden><button type="button" data-operation="internal-replace"><span class="wd-op-head"><b>필수 태그 교체 (권장)</b><span class="wd-op-count"></span></span><small>인식된 분석 태그 중 내부 태그 리스트에 포함된 태그로 교체합니다.</small></button>'+
  '<button type="button" data-operation="all-replace"><span class="wd-op-head"><b>모든 태그 교체</b><span class="wd-op-count"></span></span><small>인식된 분석 태그로 현재 태그를 모두 교체합니다.</small></button>'+
  '<button type="button" data-operation="internal-add"><span class="wd-op-head"><b>필수 태그 추가</b><span class="wd-op-count"></span></span><small>인식된 분석 태그 중 내부 태그 리스트에 포함된 태그만 추가합니다.</small></button>'+
  '<button type="button" data-operation="all-add"><span class="wd-op-head"><b>모든 태그 추가</b><span class="wd-op-count"></span></span><small>인식된 분석 태그를 모두 추가합니다.</small></button></div></footer></section></div>';
 document.body.append(dialog);
 const WD_MODEL='wd-eva02-large-tagger-v3',KAGAMI_MODEL='kagami-24k';
 const model=$('wdModel'),analyze=$('wdAnalyze');
 const DEFAULT_THRESHOLD=.22,DEFAULT_CHARACTER_THRESHOLD=.22,defaultCategories=new Set(['people','pose','expression','body','equipment']);
 const applyButton=$('wdApply'),applyOptions=$('wdApplyOptions');
 const positiveFields=['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom'];
 const results=new Map(),categoryCards=new Map();
 let editBaseline=null,cropDirtyKey=null;
 let resultView='categories',compareMode='flat',stateFilter='all',searchQuery='';
 let taxonomyData=null,taxonomyPromise=null,taxonomyError='',classifierCache=null,classificationRevision=0;
 let choices=[],selected=null,busy=false,importing=false,externalSource=null,availableModels=[],modelRequest=0,modelsFor='';
 const message=text=>{$('wdStatus').textContent=text;};
 const base=()=>sanitizeComfyBaseUrl(userSettings.comfyuiAddress);
 const endpoint=(address,extra={})=>'/api/comfy/wd?'+new URLSearchParams({comfyui_address:address,...extra});
 const syncRun=()=>{
  const hasResult=results.has(selected?.key);
  analyze.disabled=busy||importing||!selected||modelsFor!==base()||!availableModels.includes(model.value);
  $('wdImport').disabled=busy||importing;$('wdBatchOpen').disabled=busy||importing;$('wdFile').disabled=busy||importing;model.disabled=busy||importing;analyze.classList.toggle('wd-pending',!hasResult);
  $('wdCropDirtyBadge').hidden=!selected||cropDirtyKey!==selected.key||hasResult;
  crop.refresh();updateSelectionControls();
 };

 const crop=window.TaggerWDCrop.create({stage:$('wdDropZone'),image:$('wdImage'),button:$('wdCrop'),resetButton:$('wdCropReset'),summaryEl:$('wdCropSummary'),isBusy:()=>busy||importing,onChange(){if(selected){results.delete(selected.key);cropDirtyKey=selected.key;}renderDiff();syncRun();message('크롭 영역을 변경했습니다. 태그 분석을 누르세요.');}});
 function syncSetupPill(){
  const pill=$('wdSetupToggle');if(!pill)return;
  if(TaggerPlatform.browser){pill.hidden=true;return;}
  pill.hidden=false;
  if(modelsFor!==base()){pill.textContent='모델 확인 중';pill.classList.remove('is-ready','is-warning');return;}
  const ready=availableModels.includes(model.value);
  pill.textContent=ready?'모델 준비됨':'노드 설치 필요';
  pill.classList.toggle('is-ready',ready);pill.classList.toggle('is-warning',!ready);
 }
 function configureModel(reset=false){
  const wd=model.value===WD_MODEL;
  $('wdSetupWd').hidden=!wd;$('wdSetupKagami').hidden=wd;
  if(modelsFor===base()&&!availableModels.includes(model.value)){
   $('wdSetup').open=true;message('선택한 모델의 노드가 없습니다. 아래 설치 · 다운로드 안내를 확인하세요.');
  }else if(modelsFor===base())message(selected?'':'분석할 이미지를 가져오세요.');
  syncSetupPill();syncRun();
 }
 model.onchange=()=>configureModel(true);
 $('wdSetupToggle').onclick=()=>{const el=$('wdSetup');el.open=!el.open;if(el.open)el.scrollIntoView({block:'nearest'});};
 $('wdSetup').addEventListener('click',async event=>{
  const value=event.target.closest('[data-copy-path]')?.dataset.copyPath;if(!value)return;
  try{
   if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);
   else{const box=document.createElement('textarea');box.value=value;document.body.append(box);box.select();const copied=document.execCommand('copy');box.remove();if(!copied)throw Error();}
   $('wdSetupStatus').textContent='경로를 복사했습니다.';
  }catch{$('wdSetupStatus').textContent='표시된 경로를 선택해 복사하세요.';}
 });

 function sourceChoices(){
  const items=[];
  if(externalSource)items.push(externalSource);
  const i2i=window.__i2i?.current?.()?.image;
  if(i2i?.url&&i2i?.token)items.push({key:'i2i:'+i2i.token,name:i2i.name,kind:'i2i 이미지',src:i2i.url});
  const inpaint=window.__inpaint;
  if(inpaint?.active&&inpaint.inspect().width){
   const info=inpaint.inspect(),src=inpaint.sourcePNG();
   items.push({key:'inpaint:'+JSON.stringify([info.sourceToken||info.source,inpaint.orientation]),name:info.source,kind:'인페인트 원본',src});
  }
  const file=imageFiles[currentIndex];
  if(file&&!/\.prompt\.txt$/i.test(file.name)){
   const src=getSourcePreviewUrl(file);
   items.push({key:'file:'+src,name:file.name,kind:'현재 원본',src});
  }
  const generated=window.__generationActions?.selected();
  if(generated?.url&&generated.status==='done')items.push({key:'generation:'+generated.id,name:generated.label,kind:'선택한 생성 이미지',src:generated.url});
  return items;
 }
 function tagMap(text,current=false){
  const tags=new Map();
  for(const raw of parseTagText(text)){
   if(current&&/^<lora:/i.test(raw))continue;
   for(const part of parseTagText(current?window.__tagWeights.decode(raw).tag:raw)){
    const value=part.replace(/\\([()])/g,'$1').trim();
    const key=normalizeTag(resolvePromptAliasToUiTag(value)||value);
    if(key&&!tags.has(key))tags.set(key,value);
   }
  }
  return tags;
 }
 function projectCategoryRows(){
  const rows=[];
  for(const group of TAG_GROUPS)forEachGroupTagItem(group,(item,_group,context={})=>{
   const variants=item?.variant&&item?.base?[item.plural||((item.prefixPlural||'arms')+' '+item.base),item.singular||((item.prefixSingular||'arm')+' '+item.base)]:item?.tag?[item.tag]:[];
   for(const tag of variants)rows.push({tag,category:group.id,categoryLabel:group.title,subcategory:context.subgroupName||context.bundleLabel||context.sectionTitle||'',translation:window.__cardManager?.get(tag)?.translation??getItemKoreanLabel(item,tag)});
  });
  for(const row of window.__cardManager?.cards||[]){
   if(!row.custom&&!row.category&&!row.subcategory)continue;
   const classified=window.__cardManager.classify(row),schema=TAG_DICTIONARY.assembly.blocks[classified.category];
   const record={tag:row.tag,category:classified.category,categoryLabel:schema?.label||(classified.category==='custom_cards'?'커스텀 카드':classified.category),subcategory:classified.label,translation:row.translation};
   const index=rows.findIndex(item=>window.TaggerWDCategoryModel.normalize(item.tag)===window.TaggerWDCategoryModel.normalize(row.tag));
   if(index>=0)rows[index]=record;else rows.push(record);
  }
  return rows;
 }
 function categoryClassifier(){
  const revision=(window.__cardManager?.revision||0)+':'+classificationRevision;
  if(!classifierCache||classifierCache.revision!==revision)classifierCache={revision,value:window.TaggerWDCategoryModel.create({taxonomy:taxonomyData,projectRows:projectCategoryRows()})};
  return classifierCache.value;
 }
 async function loadTaxonomy(){
  if(taxonomyData)return taxonomyData;if(taxonomyPromise)return taxonomyPromise;
  taxonomyError='';$('wdTaxonomyStatus').textContent='분류표를 불러오는 중…';$('wdTaxonomyRetry').hidden=true;
  taxonomyPromise=TaggerIO.fetch(new URL('assets/json/wd_tag_taxonomy.json',document.baseURI).href).then(async response=>{
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.json();if(data.version!==1||!Array.isArray(data.slots)||!data.tags||!data.aliases)throw Error('분류표 형식을 확인하세요.');
   taxonomyData=data;classificationRevision++;return data;
  }).catch(error=>{taxonomyError='외부 분류표를 불러오지 못했습니다. 프로젝트 밖의 태그도 미분류에 표시하며 선택·적용할 수 있습니다.';return null;}).finally(()=>{
   taxonomyPromise=null;if(dialog.open)renderDiff();
  });
  return taxonomyPromise;
 }
 function analyzedTags(result=results.get(selected?.key)){
  if(!result)return new Map();
  if(!result.scores?.length)return tagMap(result.text);
  return new Map(result.scores.filter(row=>row.score >= result.filter).sort((a,b)=>b.score-a.score).map(row=>[row.key,row.tag]));
 }
 function selectedKeys(){
  const result=results.get(selected?.key);if(!result)return new Set();
  if(!(result.includedCategories instanceof Set))result.includedCategories=new Set(defaultCategories);
  return new Set([...analyzedTags(result)].filter(([,tag])=>result.includedCategories.has(categoryClassifier().classify(tag).bucket)).map(([key])=>key));
 }
 function updateDirtyBadge(current=tagMap(window.__inpaint.generationTagText(),true)){
  const badge=$('wdDirtyBadge');if(!badge)return;
  const baseKeys=editBaseline?.tagKeys;
  if(!baseKeys){badge.hidden=true;return;}
  let added=0,removed=0;
  for(const key of current.keys())if(!baseKeys.has(key))added++;
  for(const key of baseKeys)if(!current.has(key))removed++;
  badge.hidden=!added&&!removed;
  if(!badge.hidden)badge.textContent='기준선 대비 +'+added+' / -'+removed;
 }
 function updateApplyCounts(snapshot=resultSnapshot()){
  const {wd,current}=snapshot;
  const catalog=new Map(getAllSearchableTags().map(item=>[normalizeTag(item.tag),item]));
  const internal=[...wd].filter(([key])=>catalog.has(key));
  const counts={'internal-replace':internal.length+'개','all-replace':wd.size+'개','internal-add':'+'+internal.filter(([key])=>!current.has(key)).length+'개','all-add':'+'+[...wd].filter(([key])=>!current.has(key)).length+'개'};
  for(const button of applyOptions.querySelectorAll('[data-operation]')){const el=button.querySelector('.wd-op-count');if(el)el.textContent=counts[button.dataset.operation]||'';}
 }
 function updateSelectionControls(){
  const result=results.get(selected?.key),keys=selectedKeys(),wd=analyzedTags(result),total=wd.size;
  $('wdSelectionCount').textContent=keys.size+' / '+total+'개 선택';
  const all=$('wdSelectAll');all.disabled=!total;all.checked=total>0&&keys.size===total;all.indeterminate=keys.size>0&&keys.size<total;
  const preset=$('wdDefaultCategories');if(preset)preset.disabled=!total;
  const decide=$('wdSelectedReplace');
  decide.disabled=busy||!keys.size||tagLoadPending||tagLoadFailed;
  decide.title=keys.size?'체크한 카테고리의 분석 태그 '+keys.size+'개로 교체하고 확정합니다.':'체크한 카테고리의 분석 태그로 교체하고 확정합니다.';
  $('wdRollback').disabled=!editBaseline||busy;
  for(const card of categoryCards.values()){
   const rows=card.group.rows.filter(row=>wd.has(row.key)),count=rows.filter(row=>keys.has(row.key)).length;
   card.check.disabled=!rows.length;card.check.checked=rows.length>0&&count===rows.length;card.check.indeterminate=count>0&&count<rows.length;
   card.count.textContent=rows.length?count+'/'+rows.length:card.group.rows.length+'개';
   card.section.classList.toggle('is-checked',rows.length>0&&count===rows.length);
  }
  updateDirtyBadge();
 }
 function syncFilter(){
  const result=results.get(selected?.key);$('wdResultControls').hidden=!result;$('wdResultFilter').hidden=!result;
  if(!result)return;
  const scored=!!result.scores?.length;
  $('wdFilter').disabled=!scored;
  $('wdFilter').value=result.filter;$('wdFilterValue').textContent=Number(result.filter).toFixed(2);
  $('wdFilterStatus').textContent=scored?'분석 없이 즉시 재필터링 · 점수 높은 순':'점수 필터를 사용하려면 설치 안내의 Workbench 노드를 업데이트하고 ComfyUI를 재시작하세요.';
 }
 $('wdFilter').oninput=()=>{const result=results.get(selected?.key);if(!result)return;result.filter=Math.max(.01,Math.min(1,$('wdFilter').valueAsNumber||.01));renderDiff();};
 for(const button of dialog.querySelectorAll('[data-wd-state-filter]'))button.onclick=()=>{stateFilter=button.dataset.wdStateFilter||'all';for(const b of dialog.querySelectorAll('[data-wd-state-filter]'))b.setAttribute('aria-pressed',String(b===button));renderDiff();};
 $('wdTagSearch').oninput=()=>{searchQuery=$('wdTagSearch').value.trim().toLowerCase();renderDiff();};
 $('wdDefaultCategories').onclick=()=>{const result=results.get(selected?.key);if(!result)return;result.includedCategories=new Set(defaultCategories);updateSelectionControls();};
 for(const button of dialog.querySelectorAll('[data-wd-compare-mode]'))button.onclick=()=>{compareMode=button.dataset.wdCompareMode==='grouped'?'grouped':'flat';for(const b of dialog.querySelectorAll('[data-wd-compare-mode]'))b.setAttribute('aria-pressed',String(b===button));renderDiff();};
 function resultSnapshot(){
  const result=results.get(selected?.key),wd=analyzedTags(result),current=tagMap(window.__inpaint.generationTagText(),true);
  if(result&&!(result.removedTags instanceof Map))result.removedTags=new Map();
  return {result,wd,current,removed:result?.removedTags||new Map()};
 }
 function chipState(key,snapshot=resultSnapshot()){
  if(snapshot.current.has(key))return snapshot.wd.has(key)?'common':'removed';
  if(snapshot.removed.has(key))return 'deleted';
  return snapshot.wd.has(key)?'added':'common';
 }
 const hover=document.createElement('div');hover.id='wdTagHoverCard';hover.className='selected-tag-hover-card';hover.hidden=true;hover.setAttribute('role','tooltip');dialog.append(hover);
 let hoverAnchor=null,hoverSerial=0;
 function hideTagCard(){hoverSerial++;hover.hidden=true;hover.replaceChildren();hoverAnchor?.removeAttribute('aria-describedby');hoverAnchor=null;}
 const dictionaryIndexes=new Map();
 const dictionaryNormal=tag=>window.TaggerWDCategoryModel.normalize(tag);
 function isInternalTag(tag){return !!(window.__dictionary?.isInternal(tag)||window.__cardManager?.isCustom(tag)||categoryClassifier().classify(tag).source==='project');}
 function externalEntry(tag){
  if(isInternalTag(tag))return null;
  const key=dictionaryNormal(tag);
  for(const kind of ['general','characters']){
   const rows=window.__searchDictionaries?.stores[kind]?.rows;if(!rows)continue;
   let index=dictionaryIndexes.get(kind);if(index?.rows!==rows){index={rows,map:new Map()};for(const row of rows){index.map.set(dictionaryNormal(row.english_name),row);index.map.set(dictionaryNormal(resolvePromptAliasToUiTag(row.english_name)||row.english_name),row);}dictionaryIndexes.set(kind,index);}
   const row=index.map.get(key);if(row)return {...row,tag:row.english_name,kor:row.korean_name||row.kor||'',description:row.description||''};
  }
  return window.__dictionary?.meta(tag)||null;
 }
 async function loadCardDictionaries(){await Promise.all(['general','characters'].map(kind=>window.__searchDictionaries?.ensure(kind)));}
 async function showTagCard(chip,tag){
  hideTagCard();const serial=hoverSerial;hoverAnchor=chip;
  const internal=isInternalTag(tag);let external=externalEntry(tag);
  if(!internal&&!external){await loadCardDictionaries();external=externalEntry(tag);}
  if(serial!==hoverSerial||!chip.isConnected||!dialog.open)return;
  const norm=value=>dictionaryNormal(resolvePromptAliasToUiTag(value)||value);
  const meta=internal?(window.__autoRecommend?.getAllCards?.()||[]).find(row=>norm(row.tag)===norm(tag)):null;
  const card=internal?window.__autoRecommend?.buildCard(meta||{tag,norm:normalizeTag(tag)}):window.__dictionary?.buildCard(external||{tag,kor:'',description:'사전에 번역·설명이 없는 태그입니다.'});
  if(!card)return;card.removeAttribute('title');card.tabIndex=-1;card.setAttribute('aria-hidden','true');hover.replaceChildren(card);hover.hidden=false;chip.setAttribute('aria-describedby',hover.id);
  const r=chip.getBoundingClientRect(),box=hover.getBoundingClientRect();let left=r.left-box.width-10;if(left<8)left=r.right+10;
  hover.style.left=Math.max(8,Math.min(innerWidth-box.width-8,left))+'px';hover.style.top=Math.max(8,Math.min(innerHeight-box.height-8,r.top))+'px';
 }
 dialog.addEventListener('scroll',hideTagCard,true);window.addEventListener('resize',hideTagCard);dialog.addEventListener('close',hideTagCard);
 function makeResultChip(key,tag,info,snapshot){
  const chip=document.createElement('button');chip.type='button';chip.className='wd-tag-chip';chip.dataset.tagKey=key;chip.dataset.tag=tag;
  const state=chipState(key,snapshot);chip.dataset.state=state;
  if(state==='added')chip.classList.add('tag-added');if(state==='removed')chip.classList.add('tag-removed');if(state==='deleted')chip.classList.add('wd-tag-deleted');
  const external=externalEntry(tag);chip.textContent=(external?'*':'')+tag;chip.classList.toggle('wd-external-tag',!!external);
  const action=snapshot.current.has(key)?'우클릭하면 삭제':'클릭하면 추가';chip.setAttribute('aria-label',tag+' · '+action);
  chip.addEventListener('pointerenter',()=>void showTagCard(chip,tag));chip.addEventListener('pointerleave',hideTagCard);chip.addEventListener('focus',()=>void showTagCard(chip,tag));chip.addEventListener('blur',hideTagCard);
  chip.onclick=()=>{hideTagCard();if(!resultSnapshot().current.has(key))applyTags('all-add',new Set([key]));};
  chip.oncontextmenu=event=>{event.preventDefault();hideTagCard();if(resultSnapshot().current.has(key))removeResultTag(key,tag);};
  chip.onkeydown=event=>{if(event.key==='Delete'&&resultSnapshot().current.has(key)){event.preventDefault();removeResultTag(key,tag);}};
  return chip;
 }
 function resultEntries(snapshot){
  const entries=new Map([...snapshot.wd,...snapshot.current,...snapshot.removed]);
  for(const [key,value]of snapshot.current)entries.set(key,value);for(const [key,value]of snapshot.wd)entries.set(key,value);
  const scores=new Map((snapshot.result?.scores||[]).map(row=>[row.key,row.score]));
  // Stable order for tags without a detector score; no alphabetical tie breaker.
  return [...entries].sort((a,b)=>(scores.get(b[0])??-1)-(scores.get(a[0])??-1));
 }
 function matchesDisplayFilter(key,tag,snapshot){
  const state=chipState(key,snapshot);
  if(stateFilter==='added'&&state!=='added')return false;
  if(stateFilter==='removed'&&state!=='removed')return false;
  if(stateFilter==='common'&&state!=='common')return false;
  if(stateFilter==='external'&&!externalEntry(tag))return false;
  if(searchQuery){
   const lower=tag.toLowerCase(),ext=externalEntry(tag);
   const kor=String(ext?.kor||categoryClassifier().classify(tag).translation||'').toLowerCase();
   if(!lower.includes(searchQuery)&&!key.includes(searchQuery)&&!kor.includes(searchQuery))return false;
  }
  return true;
 }
 function filteredEntries(snapshot){
  const all=resultEntries(snapshot);
  return stateFilter==='all'&&!searchQuery?all:all.filter(([key,tag])=>matchesDisplayFilter(key,tag,snapshot));
 }
 function updateTabBadges(snapshot){
  const {result,wd}=snapshot;
  const catBadge=$('wdCategoriesBadge'),cmpBadge=$('wdCompareBadge');
  if(!result){if(catBadge)catBadge.textContent='';if(cmpBadge)cmpBadge.textContent='';return;}
  const all=resultEntries(snapshot);
  let added=0,removed=0;
  for(const [key] of all){const st=chipState(key,snapshot);if(st==='added')added++;else if(st==='removed')removed++;}
  if(catBadge)catBadge.textContent=String(wd.size);
  if(cmpBadge)cmpBadge.textContent='+'+added+' / -'+removed;
 }
 function renderCategories(snapshot=resultSnapshot()){
  const host=$('wdCategoryTables'),{result,wd}=snapshot;host.replaceChildren();categoryCards.clear();
  $('wdTaxonomyStatus').textContent=taxonomyError||(taxonomyPromise?'분류표를 불러오는 중…':'');$('wdTaxonomyRetry').hidden=!taxonomyError;
  if(!result){const text=document.createElement('p');text.className='wd-category-note';text.textContent='이미지를 분석하면 분류별 태그가 표시됩니다.';host.append(text);updateSelectionControls();return;}
  const entries=filteredEntries(snapshot),groups=categoryClassifier().group(entries);host.classList.toggle('wd-dense',entries.length>65);
  if(!groups.length){const text=document.createElement('p');text.className='wd-category-note';text.textContent=(stateFilter!=='all'||searchQuery)?'현재 필터 조건에 해당하는 태그가 없습니다.':'검출된 태그가 없습니다.';host.append(text);}
  for(const group of groups){
   const section=document.createElement('section');section.className='wd-category-row';section.dataset.category=group.id;section.setAttribute('aria-label',group.label);
   const heading=document.createElement('label');heading.className='wd-category-heading';
   const check=document.createElement('input');check.type='checkbox';check.dataset.categoryToggle=group.id;check.setAttribute('aria-label',group.label+' 전체 선택');
   const name=document.createElement('b');name.textContent=group.label;const count=document.createElement('span');count.className='wd-category-count';heading.append(check,name,count);
   const list=document.createElement('div');list.className='wd-tag-cloud';list.setAttribute('role','list');
   for(const row of group.rows){
    const entry=document.createElement('span');entry.className='wd-tag-entry';entry.dataset.tagKey=row.key;entry.setAttribute('role','listitem');entry.dataset.source=row.source;
    entry.append(makeResultChip(row.key,row.tag,row,snapshot));list.append(entry);
   }
   section.append(heading,list);host.append(section);categoryCards.set(group.id,{section,group,check,count});
   check.onchange=()=>{if(check.checked)result.includedCategories.add(group.id);else result.includedCategories.delete(group.id);updateSelectionControls();};
  }
  updateSelectionControls();
 }
 function setResultView(view){
  resultView=view==='compare'?'compare':'categories';
  for(const button of dialog.querySelectorAll('[data-wd-view]')){const active=button.dataset.wdView===resultView;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;}
  $('wdCategoriesPanel').hidden=resultView!=='categories';$('wdComparisonPanel').hidden=resultView!=='compare';
  applyButton.hidden=resultView!=='compare';setApplyOptions(false);renderDiff();
 }
 for(const button of dialog.querySelectorAll('[data-wd-view]'))button.onclick=()=>setResultView(button.dataset.wdView);
 dialog.querySelector('.wd-result-tabs').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();
  const tabs=[...dialog.querySelectorAll('[data-wd-view]')],index=tabs.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
  setResultView(tabs[next].dataset.wdView);tabs[next].focus();
 });
 $('wdSelectAll').onchange=event=>{const result=results.get(selected?.key);if(!result)return;result.includedCategories=new Set(event.target.checked?categoryClassifier().group([...analyzedTags(result)]).map(group=>group.id):[]);updateSelectionControls();};
 $('wdSelectedReplace').onclick=()=>{ensureEditBaseline();applyTags('all-replace',new Set(selectedKeys()));saveEditBaseline();$('wdApplyStatus').textContent='선택한 카테고리의 태그로 결정했습니다.';};
 $('wdRollback').onclick=rollbackEdits;
 $('wdTaxonomyRetry').onclick=()=>void loadTaxonomy();
 document.addEventListener('tagger:cards-updated',()=>{classifierCache=null;if(dialog.open)renderDiff();});

 function renderDiff(){
  hideTagCard();syncFilter();const snapshot=resultSnapshot();updateTabBadges(snapshot);updateApplyCounts(snapshot);renderCategories(snapshot);
  const host=$('wdDiff'),{result,wd}=snapshot;host.replaceChildren();
  applyButton.disabled=!wd.size;if(applyButton.disabled)setApplyOptions(false);
  if(!result){host.textContent='이미지를 선택하고 태그 분석을 실행하세요.';return;}
  const entries=filteredEntries(snapshot);
  if(!entries.length){const empty=document.createElement('p');empty.className='wd-category-note';empty.textContent='현재 필터 조건에 해당하는 태그가 없습니다.';host.append(empty);return;}
  if(compareMode==='grouped'){
   const buckets=[['added','분석에만 있음','tag-added'],['removed','현재 태그에만 있음','tag-removed'],['common','공통 태그',''],['deleted','삭제한 태그','wd-deleted-legend']];
   for(const [state,title,cls] of buckets){
    const rows=entries.filter(([key])=>chipState(key,snapshot)===state);
    if(!rows.length)continue;
    const sec=document.createElement('section');sec.className='wd-compare-group';
    const head=document.createElement('div');head.className='wd-compare-group-head';
    const label=document.createElement('b');label.className=cls;label.textContent=title;
    const cnt=document.createElement('span');cnt.textContent=rows.length+'개';
    head.append(label,cnt);
    const list=document.createElement('div');list.className='wd-tag-cloud wd-comparison-cloud';list.setAttribute('role','list');
    for(const [key,tag] of rows){const item=document.createElement('span');item.setAttribute('role','listitem');item.append(makeResultChip(key,tag,categoryClassifier().classify(tag),snapshot));list.append(item);}
    sec.append(head,list);host.append(sec);
   }
   return;
  }
  const list=document.createElement('div');list.className='wd-tag-cloud wd-comparison-cloud';list.setAttribute('role','list');
  for(const [key,tag]of entries){const item=document.createElement('span');item.setAttribute('role','listitem');item.append(makeResultChip(key,tag,categoryClassifier().classify(tag),snapshot));list.append(item);}
  host.append(list);
 }
 function setApplyOptions(open){
  applyOptions.hidden=!open;
  applyButton.setAttribute('aria-expanded',String(open));
  if(open)applyOptions.querySelector('button').focus();
 }
 function editIdentity(){return String(currentFilename||'__wdDraft__');}
 function saveEditBaseline(){
  const filename=editIdentity();captureState(filename);
  editBaseline={filename,tagKeys:new Set(tagMap(window.__inpaint.generationTagText(),true).keys()),state:structuredClone(stateByFilename[filename]),fields:Object.fromEntries(positiveFields.map(key=>[key,userSettings[key]||'']))};
 }
 function ensureEditBaseline(){if(!editBaseline||editBaseline.filename!==editIdentity())saveEditBaseline();}
 function rollbackEdits(){
  ensureEditBaseline();if(!editBaseline)return;
  window.__inpaint.switchMode(false);window.__tagUndoRedo?.commit();
  Object.assign(userSettings,editBaseline.fields);syncCustomPromptSidebarFromSettings();applyState(structuredClone(editBaseline.state));
  captureState(editBaseline.filename);persistUserSettings();scheduleRecommendations();renderRecommendationPanels();window.__tagUndoRedo?.commit();scheduleAutoSaveCurrent();
  for(const result of results.values())result.removedTags.clear();renderDiff();$('wdApplyStatus').textContent='수정 전 태그로 롤백했습니다.';
 }
 function removeTagFromText(text,key){
  let changed=false;
  function filterToken(token){
   const members=window.__taggerBundle?.members(token);
   if(members){const remaining=members.map(filterToken).filter(Boolean);return remaining.length===members.length&&remaining.every((value,index)=>value===members[index])?token:remaining.length?window.__taggerBundle.make(remaining):'';}
   const decoded=window.__tagWeights.decode(token),parts=parseTagText(decoded.tag),remaining=parts.filter(part=>!tagMap(part,true).has(key));
   if(remaining.length===parts.length)return token;changed=true;
   if(!remaining.length)return '';
   return decoded.explicit?'('+remaining.join(', ')+':'+decoded.weight+')':remaining.join(', ');
  }
  const remaining=parseTagText(text).map(filterToken).filter(Boolean);return changed?remaining.join(', '):text;
 }
 function removeResultTag(key,tag){
  const snapshot=resultSnapshot(),result=snapshot.result;
  if(!result||busy||!snapshot.current.has(key)||tagLoadPending||tagLoadFailed)return;
  ensureEditBaseline();
  const weights=result.removedWeights||(result.removedWeights=new Map());let weight=window.__tagWeights.get(tag);
  for(const raw of parseTagText(window.__inpaint.generationTagText())){const decoded=window.__tagWeights.decode(raw);if(decoded.explicit&&tagMap(decoded.tag).has(key)){weight=decoded.weight;break;}}weights.set(key,weight);
  window.__inpaint.switchMode(false);window.__tagUndoRedo?.commit();
  const filename=currentFilename||'__wdDraft__';captureState(filename);
  const item=(currentAutoPromptItems||[]).find(row=>{const tags=tagMap(row.raw,true);return tags.size===1&&tags.has(key);});
  let settingsChanged=false;
  for(const field of positiveFields){const before=userSettings[field]||'',after=removeTagFromText(before,key);if(after!==before){userSettings[field]=after;settingsChanged=true;}}
  for(const row of customRows){if(!row.checkboxEl.checked)continue;const before=row.tagInputEl.value,after=removeTagFromText(before,key);if(after!==before){row.tagInputEl.value=after;if(!after){row.checkboxEl.checked=false;row.descInputEl.value='';}}}
  for(const input of [poseFreeText,...Object.values(freeInputs)])if(input?.value)input.value=removeTagFromText(input.value,key);
  if(item)removeAutoPromptItem(item);else deactivateTagEverywhere(tag);
  if(settingsChanged){syncCustomPromptSidebarFromSettings();persistUserSettings();}
  renderPrompt();captureState(filename);scheduleRecommendations();renderRecommendationPanels();window.__tagUndoRedo?.commit();scheduleAutoSaveCurrent();
  const removed=!tagMap(window.__inpaint.generationTagText(),true).has(key);
  if(removed)result.removedTags.set(key,tag);
  renderDiff();$('wdApplyStatus').textContent=removed?tag+' 삭제 완료':'연결된 설정에서 자동으로 추가되는 태그입니다.';
 }

 function applyTags(operation,onlyKeys=null){
  setApplyOptions(false);
  if(!applyButton.hidden)applyButton.focus();
  const status=$('wdApplyStatus'),result=results.get(selected?.key);
  if(!result||busy||tagLoadPending||tagLoadFailed)return;
  const internal=operation.startsWith('internal-'),replace=operation.endsWith('-replace');
  const catalog=new Map(getAllSearchableTags().map(item=>[normalizeTag(item.tag),item]));
  const current=tagMap(window.__inpaint.generationTagText(),true);
  const candidates=new Map([...analyzedTags(result),...result.removedTags]);
  const entries=[...candidates].filter(([key])=>(!onlyKeys||onlyKeys.has(key))&&(!internal||catalog.has(key))&&(replace||!current.has(key)));
  if(!entries.length){status.textContent=replace?'교체할 태그가 없습니다.':'추가할 새 태그가 없습니다.';return;}

  ensureEditBaseline();
  // Apply through the generation editor so its undo and save behavior also covers WD changes.
  window.__inpaint.switchMode(false);
  window.__tagUndoRedo?.commit();
  const filename=currentFilename||'__wdDraft__';
  captureState(filename);
  const previous=stateByFilename[filename];
  const tags=entries.map(([key,tag])=>catalog.get(key)?.tag||tag);
  if(!internal&&tags.some(tag=>!canonicalTag(tag)))window.__preserveLiteralUserTags=true;
  if(replace){
   for(const key of positiveFields)userSettings[key]='';
   syncCustomPromptSidebarFromSettings();
   applyState({...previous,...stateFromTags(tags),selectionOrder:tags,tagBoxOrder:[]});
  }
  const present=tagMap(window.__inpaint.generationTagText(),true);
  const missing=entries.filter(([key])=>!present.has(key));
  if(missing.length){
   captureState(filename);
   const state=stateByFilename[filename];
   const custom=state.custom.concat(missing.map(([key,tag])=>({checked:true,tag:catalog.get(key)?.tag||tag,desc:catalog.get(key)?.desc||''})));
   applyState({...state,custom});
  }
  for(const [key,tag]of entries)if(!current.has(key)&&result.removedWeights?.has(key))window.__tagWeights.set(catalog.get(key)?.tag||tag,result.removedWeights.get(key));
  renderPrompt();captureState(filename);
  if(replace)persistUserSettings();
  scheduleRecommendations();
  renderRecommendationPanels();
  window.__tagUndoRedo?.commit();
  scheduleAutoSaveCurrent();
  renderDiff();
  status.textContent='이미지 생성 태그 '+entries.length+'개 '+(replace?'교체':'추가')+' 완료';
 }
 applyButton.onclick=()=>setApplyOptions(applyOptions.hidden);
 applyOptions.addEventListener('click',event=>{
  const option=event.target.closest('[data-operation]');
  if(option)applyTags(option.dataset.operation);
 });
 function selectSource(item){
  selected=item;
  setApplyOptions(false);$('wdApplyStatus').textContent='';
  const img=$('wdImage');crop.setSource(item?.key||null);img.hidden=!item;$('wdDropHint').hidden=!!item;
  if(item)img.src=item.src;else img.removeAttribute('src');
  $('wdCaption').textContent=item?.name||'분석할 이미지 없음';
  for(const button of $('wdSources').querySelectorAll('button'))button.setAttribute('aria-pressed',String(choices[Number(button.dataset.sourceIndex)]===item));
  renderDiff();syncRun();
 }
 function renderSources(){
  choices=sourceChoices();const list=$('wdSources');list.replaceChildren();
  for(const [index,item] of choices.entries()){
   const button=document.createElement('button');button.type='button';button.dataset.sourceIndex=String(index);button.disabled=busy;
   button.classList.toggle('is-analyzed',results.has(item.key));
   const img=document.createElement('img');img.src=item.src;img.alt='';
   const meta=document.createElement('span');meta.className='wd-source-meta';
   const kind=document.createElement('b');kind.textContent=item.kind;
   const name=document.createElement('small');name.textContent=item.name||'';
   meta.append(kind,name);button.append(img,meta);
   button.onclick=()=>selectSource(item);list.append(button);
  }
  selectSource(choices.find(item=>item.key===selected?.key)||choices[0]||null);
 }
 async function loadModels(){
  const ticket=++modelRequest,address=base();modelsFor='';syncSetupPill();syncRun();
  if(TaggerPlatform.browser){message('태그 분석은 로컬 브리지와 ComfyUI 연결이 필요합니다.');return;}
  message('분석 모델 준비 상태를 확인하는 중…');
  try{
   const {models}=await TaggerIO.json(endpoint(address));
   if(ticket!==modelRequest)return;
   availableModels=models;modelsFor=address;configureModel();
  }catch(error){if(ticket===modelRequest){syncSetupPill();message(error.message);}}
 }
 async function toPNG(src,rect=null){
  const img=new Image();img.src=src;await img.decode();
  const w=rect?.width||img.naturalWidth,h=rect?.height||img.naturalHeight,scale=Math.min(1,8192/w,8192/h,Math.sqrt(16000000/(w*h)));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.floor(w*scale));canvas.height=Math.max(1,Math.floor(h*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);if(rect)ctx.drawImage(img,rect.x,rect.y,rect.width,rect.height,0,0,canvas.width,canvas.height);else ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
 }
 async function waitForText(address,promptId,signal){
  const until=Date.now()+15*60*1000;
  while(Date.now()<until){
   signal?.throwIfAborted();await new Promise(resolve=>setTimeout(resolve,1000));signal?.throwIfAborted();
   const response=await TaggerIO.fetch(endpoint(address,{prompt_id:promptId}),{cache:'no-store',signal}).catch(()=>null);
   if(!response||response.status>=500)continue;
   const result=await response.json();
   if(!response.ok||result.ok===false||result.failed)throw Error(result.error||'분석 결과를 불러오지 못했습니다.');
   if(result.done)return result;
  }
  throw Error('WD 작업이 응답하지 않습니다. ComfyUI에서 대기열을 확인하세요.');
 }
 analyze.onclick=async()=>{
  if(busy||!selected||modelsFor!==base())return;
  const source=selected,address=base(),settings={model:model.value,threshold:DEFAULT_THRESHOLD,...(model.value===WD_MODEL?{character_threshold:DEFAULT_CHARACTER_THRESHOLD}:{})};
  userSettings.wdSettings=settings;persistUserSettings();
  busy=true;syncRun();for(const button of $('wdSources').querySelectorAll('button'))button.disabled=true;
  message('이미지를 ComfyUI에 보내는 중…');
  try{
   const {prompt_id}=await TaggerIO.json('/api/comfy/wd',{comfyui_address:address,...settings,include_scores:true,image:await toPNG(source.src,crop.rect)});
   message('분석 결과 대기 중…');
   const response=await waitForText(address,prompt_id),text=response.text;
   if(results.size>=20)results.delete(results.keys().next().value);
   const scores=new Map();for(const row of response.scores||[]){const entry=tagMap(row.tag).entries().next().value;if(!entry)continue;const [key,tag]=entry;if(!scores.has(key)||scores.get(key).score<row.score)scores.set(key,{key,tag,score:row.score,category:row.category||0});}
   results.set(source.key,{text,model:settings.model,scores:[...scores.values()],filter:settings.threshold,includedCategories:new Set(defaultCategories),removedTags:new Map()});
   if(cropDirtyKey===source.key)cropDirtyKey=null;
   for(const button of $('wdSources').querySelectorAll('button')){const item=choices[Number(button.dataset.sourceIndex)];if(item)button.classList.toggle('is-analyzed',results.has(item.key));}
   if(selected?.key===source.key)renderDiff();
   message('태그 분석 완료');
  }catch(error){message(error.message);}
  finally{busy=false;syncRun();for(const button of $('wdSources').querySelectorAll('button'))button.disabled=false;}
 };
 railButton.onclick=()=>{
  const saved=userSettings.wdSettings||{};
  if(!busy){model.value=[WD_MODEL,KAGAMI_MODEL].includes(saved.model)?saved.model:WD_MODEL;configureModel();}
  if(!dialog.open){saveEditBaseline();dialog.show();}renderSources();
  void loadTaxonomy();void loadCardDictionaries().then(()=>{if(dialog.open)renderDiff();});
  if(!busy)void loadModels();
 };
 async function importImage(file){
  if(busy||importing)return;
  if(!file||!(file.type.startsWith('image/')||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name))){message('이미지 파일을 선택하세요.');return;}
  if(file.size>50*1024*1024){message('50MB 이하의 이미지 파일을 선택하세요.');return;}
  importing=true;syncRun();message('이미지를 불러오는 중…');
  const url=URL.createObjectURL(file);
  try{
   const src=await toPNG(url);
   if(externalSource)results.delete(externalSource.key);
   externalSource={key:'import:'+crypto.randomUUID(),name:file.name,kind:'가져온 이미지',src};
   selected=externalSource;renderSources();message('이미지를 가져왔습니다. 태그 분석을 누르세요.');
  }catch(error){message('이미지를 불러오지 못했습니다. 다른 이미지 파일을 선택하세요.');}
  finally{URL.revokeObjectURL(url);importing=false;syncRun();}
 }
 $('wdImport').onclick=()=>$('wdFile').click();
 $('wdFile').onchange=()=>{const file=$('wdFile').files[0];$('wdFile').value='';void importImage(file);};
 let dragDepth=0;
 dialog.addEventListener('dragenter',event=>{event.preventDefault();event.stopPropagation();if(++dragDepth===1&&!busy&&!importing)dialog.classList.add('wd-dragging');});
 dialog.addEventListener('dragover',event=>{event.preventDefault();event.stopPropagation();if(event.dataTransfer)event.dataTransfer.dropEffect=busy||importing?'none':'copy';});
 dialog.addEventListener('dragleave',event=>{event.preventDefault();event.stopPropagation();if(--dragDepth<=0){dragDepth=0;dialog.classList.remove('wd-dragging');}});
 dialog.addEventListener('drop',event=>{
  event.preventDefault();event.stopPropagation();dragDepth=0;dialog.classList.remove('wd-dragging');
  if(busy||importing)return;
  const files=[...(event.dataTransfer?.files||[])];
  if(files.length!==1){message('이미지 파일을 한 장씩 가져오세요.');return;}
  void importImage(files[0]);
 });
 dialog.addEventListener('close',()=>{dragDepth=0;dialog.classList.remove('wd-dragging');});
 $('wdClose').onclick=()=>dialog.close();
 dialog.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  event.preventDefault();
  if(applyOptions.hidden)dialog.close();else{setApplyOptions(false);applyButton.focus();}
 });

 window.__wdTagger={
  openI2i(){
   railButton.onclick();
   const item=choices.find(row=>String(row.key||'').startsWith('i2i:'));
   if(item)selectSource(item);
  },
  async models(address=base(),signal){const response=await TaggerIO.fetch(endpoint(address),{signal});const data=await response.json();if(!response.ok||data.ok===false)throw Error(data.error||'WD 모델을 불러오지 못했습니다.');return data.models||[];},
  async analyze(src,options){return (await window.__wdTagger.analyzeResult(src,options)).text;},
  async analyzeResult(src,{address=base(),model=WD_MODEL,threshold=.22,character_threshold=.85,signal,onStatus=()=>{}}={}){
   signal?.throwIfAborted();onStatus('분석 태그 검출 중…');
   const response=await TaggerIO.fetch('/api/comfy/wd',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({comfyui_address:address,model,threshold,character_threshold,include_scores:true,image:await toPNG(src)})});
   const data=await response.json();if(!response.ok||data.ok===false||!data.prompt_id)throw Error(data.error||'WD 검출 요청에 실패했습니다.');
   onStatus('분석 결과 대기 중…');return waitForText(address,data.prompt_id,signal);
  }
 };

 const deck=$('selectedDeckList');
 if(deck)new MutationObserver(()=>{if(dialog.open&&results.has(selected?.key))renderDiff();}).observe(deck,{childList:true,subtree:true});
})();
