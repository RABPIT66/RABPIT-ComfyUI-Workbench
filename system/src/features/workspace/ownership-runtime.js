
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id),clone=x=>JSON.parse(JSON.stringify(x)),normal=tag=>normalizeTag(String(tag||'').replace(/_/g,' '));
 // Imported dictionary entries keep their own text and visual component.
 const dictionary=new Map();
 const internalBrowse=new Set();
 const keyBrowse=tag=>normal(canonicalTag(String(tag||'').replace(/^\((.*):[+-]?[\d.]+\)$/,'$1').replace(/\\([()])/g,'$1')));
 for(const [tag,item] of TAG_META_BY_NORM){internalBrowse.add(keyBrowse(tag));if(item.promptTag)internalBrowse.add(keyBrowse(item.promptTag));}
 for (const schema of Object.values(TAG_DICTIONARY.assembly.blocks)) {
  for (const row of schema.rows || []) for (const tag of row.matcher?.tags || []) internalBrowse.add(keyBrowse(tag));
 }
 function isInternal(tag){return internalBrowse.has(keyBrowse(tag));}
 for(const key of Object.keys(userSettings.dictionaryCardMetadata||{})){if(isInternal(key))delete userSettings.dictionaryCardMetadata[key];}

 function register(row){if(!row?.english_name&&!row?.tag)return;if(retiredTag(row.english_name||row.tag))return;row={...row,english_name:canonicalTag(row.english_name||row.tag),tag:canonicalTag(row.tag||row.english_name)};if(isInternal(row.english_name||row.tag)||normal(row.english_name||row.tag)==='hetero')return;const tag=String(row.english_name||row.tag).replace(/_/g,' ');dictionary.set(normal(tag),{...row,tag,english_name:tag,kor:row.korean_name||row.kor||'',description:row.description||'',dictionary:true});}
 for(const row of Object.values(userSettings.dictionaryCardMetadata||{}))register(row);
 // Search dictionaries may finish loading before this shared card registry exists.
 // Register their already indexed rows too; later loads register through indexRows.
 for(const store of Object.values(window.__searchDictionaries?.stores||{}))for(const row of store.rows||[])register(row);
 function meta(tag){return isInternal(tag)?undefined:dictionary.get(normal(tag));}
 function remember(row){register(row);const entry=meta(row.tag||row.english_name);if(!entry)return;userSettings.dictionaryCardMetadata={...(userSettings.dictionaryCardMetadata||{}),[normal(entry.tag)]:{english_name:entry.tag,korean_name:entry.kor,description:entry.description,dictionaryKind:entry.dictionaryKind}};persistUserSettings();}
 function enrich(card){const entry=meta(card?.tag);return entry?{...card,...entry,norm:normal(entry.tag)}:card;}
 function buildCard(entry,original={}){const info={...original,...entry,norm:normal(entry.tag)},button=document.createElement('button');button.type='button';button.className='tag-game-card tag-card-standalone-visual dictionary-image-card';button.dataset.tag=entry.tag;button.dataset.rarity='common';button.style.setProperty('--card-rgb','114,154,178');button._tagCardMeta=info;const head=document.createElement('div');head.className='dictionary-card-tag';head.textContent=entry.tag;const korean=document.createElement('div');korean.className='dictionary-card-korean';korean.textContent=entry.kor;const description=document.createElement('div');description.className='dictionary-card-description';description.textContent=entry.description;description.hidden=!entry.description;const badge=document.createElement('span');badge.className='dictionary-card-badge';badge.textContent='외부 사전';const frame=document.createElement('div');frame.className='dictionary-card-frame';frame.setAttribute('aria-hidden','true');frame.textContent='◇';button.append(head,korean,frame,description,badge);button.title=[entry.tag,entry.kor,entry.description].filter(Boolean).join('\n');return button;}
 window.__dictionary={register,remember,meta,enrich,buildCard,isInternal};
 const detail=getTagDetailDescription;getTagDetailDescription=function(tag){return meta(tag)?.description||detail.apply(this,arguments);};
 const label=getVisibleLabelForTag;getVisibleLabelForTag=function(tag){const row=meta(tag);return row&&useTranslatedLabels()?(row.kor||row.tag):label.apply(this,arguments);};
 // Owner identity uses the full original path, never the active thumbnail index alone.
 const legacyOwner={key:'legacy-unassigned',directory:'',path:'',index:-1,name:'이전 버전 기록'};let viewerSource=null;const selections=new Map(),commands=new Map();
 function directory(){return String(WorkingDirectoryPath||WorkingDirectoryName||'').replace(/\\/g,'/');}
 function currentOwner(poseOnly=false){if(!poseOnly&&window.__inpaint?.active&&window.__inpaint.sourceOwner)return window.__inpaint.sourceOwner;const file=imageFiles[currentIndex],path=file?getFileRelativePath(file):'';return {key:JSON.stringify([directory(),path||'__no_original__']),directory:directory(),path,index:currentIndex,name:file?.name||'원본 없음'};}
 function owner(item){return item?.owner||item?.snapshot?.owner||legacyOwner;}
 function isCurrent(item){if(!imageFiles.length&&window.__history?.restoredView)return true;return owner(item).key===currentOwner().key;}
 function isViewerSource(item){if(!viewerSource&&!imageFiles.length&&window.__history?.restoredView)return true;return owner(item).key===(viewerSource?.key||currentOwner().key);}
 function visibleItems(kind){return generationPreviewItems.filter(item=>!item._libraryOnly&&!item.cancelled&&!item.trashRegistry&&!item.deletedRegistry&&(kind==='inpaint'?!!item.snapshot?.inpaintMask:kind==='generate'?(!item.snapshot?.inpaintMask&&(owner(item).key===currentOwner(true).key||!imageFiles.length&&window.__history?.restoredView)):isCurrent(item))).sort(generationCommandNewest);}
 function viewerItems(){return window.__libraryLibrary?.recentActive?window.__libraryLibrary.recentRows.filter(item=>!item.cancelled):generationPreviewItems.filter(item=>!item.cancelled&&!item.trashRegistry&&!item.deletedRegistry&&isViewerSource(item)).sort(generationCommandNewest);}
 function setViewerSource(value){viewerSource=value;}
 function sameImage(a,b){return !!a&&!!b&&(a.libraryKeyRegistry&&b.libraryKeyRegistry?a.libraryKeyRegistry===b.libraryKeyRegistry:owner(a).key===owner(b).key&&(a.id===b.id||(a.originalUrl||a.url)===(b.originalUrl||b.url)));}
 const repaired=new WeakSet();function repairSnapshot(snapshot){if(!snapshot||repaired.has(snapshot))return;const expand=entries=>(entries||[]).flatMap(entry=>{if(entry.grouped)return [entry];let parts;try{parts=parseTagText(entry.tag);}catch{return [entry];}if(parts.length<=1)return [entry];return parts.map(raw=>{const decoded=window.__tagWeights.decode(raw),tag=decoded.tag,stored=snapshot.state?.tagWeights?.[normal(tag)],weight=Number(decoded.explicit?decoded.weight:(entry.weight??stored??1));return {tag,weight,raw:weight<0?`NEG · (${tag}:${Math.abs(weight)})`:weight!==1?`(${tag}:${weight})`:tag};});});snapshot.tags=expand(snapshot.tags);if(snapshot.previousTags)snapshot.previousTags=expand(snapshot.previousTags);repaired.add(snapshot);}
 const allFavorites=()=>Array.isArray(userSettings.generationFavorites)?userSettings.generationFavorites:[];
 function persist(){persistUserSettings();if(IS_STANDALONE_HTML){try{const settings=JSON.parse(TaggerStore.getItem('tagger.splitTrial.workspaceCommands')||'{}');settings.generationFavorites=allFavorites();settings.dictionaryCardMetadata=userSettings.dictionaryCardMetadata;TaggerStore.setItem('tagger.splitTrial.workspaceCommands',JSON.stringify(settings));}catch{}}}
 const favoritePending=new Set();
 async function toggleFavorite(item){
  if(!item?.url||item.status==='pending')return;
  const token=owner(item).key+'|'+item.id;if(favoritePending.has(token))return;
  const initial=allFavorites(),index=initial.findIndex(entry=>sameImage(entry,item)),enabled=index<0;
  if(!enabled&&!window.confirm('이 이미지의 즐겨찾기를 해제할까요?'))return;
  favoritePending.add(token);
  try{
   await window.__templates?.flush?.();
   const response=await TaggerIO.fetch('/api/comfy/favorite',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item:index>=0?initial[index]:item,enabled})});
   const data=await response.json().catch(()=>({error:'새 Python 브릿지를 실행한 뒤 다시 시도해 주세요.'}));
   if(!response.ok||!data.ok)throw Error(data.error||'즐겨찾기 파일 이동을 완료하지 못했습니다.');
   const rows=allFavorites().slice(),at=rows.findIndex(entry=>sameImage(entry,item)||entry.id===item.id&&owner(entry).key===owner(item).key),oldUrl=item.originalUrl||item.url;
   const patch={url:data.item.url,label:data.item.label,imageInfoMetadata:data.item.imageInfoMetadata,fileIdentity:data.item.fileIdentity,localPath:data.item.localPath,libraryKeyRegistry:data.item.libraryKeyRegistry};
   for(const row of generationPreviewItems)if(owner(row).key===owner(item).key&&(row.id===item.id||(row.originalUrl||row.url)===oldUrl)){Object.assign(row,patch);delete row.originalUrl;}
   Object.assign(item,patch);delete item.originalUrl;
   if(enabled){const value=clone({id:item.id,url:item.url,label:item.label,status:'done',snapshot:item.snapshot||null,owner:owner(item),requestOrder:item.requestOrder,requestedAt:item.requestedAt,outputIndex:item.outputIndex,startedAt:item.startedAt,finishedAt:item.finishedAt,elapsedMs:item.elapsedMs,imageInfoMetadata:item.imageInfoMetadata,fileIdentity:item.fileIdentity,localPath:item.localPath,baseUrl:item.baseUrl,libraryKeyRegistry:item.libraryKeyRegistry});if(at<0)rows.push(value);else rows[at]=value;}else if(at>=0)rows.splice(at,1);
   userSettings.generationFavorites=rows;persist();renderGenerationPreview();renderAllFavorites();
   for(const card of document.querySelectorAll('[data-generation-id]')){const star=card.querySelector('.template-star');if(star){const active=rows.some(row=>row.id===card.dataset.generationId);star.classList.toggle('is-favorite',active);star.setAttribute('aria-pressed',String(active));}}
  }catch(error){alert(error.message);}finally{favoritePending.delete(token);}
 }

 function makeStar(item){const star=document.createElement('button');star.type='button';star.className='generation-favorite-star';const active=allFavorites().some(row=>sameImage(row,item));star.innerHTML=window.TaggerFavoriteIcon;star.classList.toggle('is-favorite',active);star.setAttribute('aria-pressed',String(active));star.setAttribute('aria-label',active?'즐겨찾기 해제':'즐겨찾기 추가');star.title=star.getAttribute('aria-label');star.onclick=event=>{event.preventDefault();event.stopPropagation();toggleFavorite(item);};return star;}
 function selected(){return generationPreviewItems.find(item=>item.id===selectedGenerationPreviewId);}
 function syncCaption(){const rows=viewerItems(),index=rows.findIndex(item=>item.id===selectedGenerationPreviewId),item=rows[index];$('generatedImageCaption').textContent=item?(owner(item).name+' · '+(item.label||'생성 이미지')):'생성 이미지';$('generatedImageIndex').textContent=rows.length?`${index+1} / ${rows.length}`:'0 / 0';$('generatedPrevious').disabled=index<=0;$('generatedNext').disabled=index<0||index>=rows.length-1;}
 const thumbnailNodes=new WeakMap();
 function mirrorThumbnails(){
  const list=$('generatedDialogThumbs'),rows=viewerItems(),favorites=allFavorites();
  rows.forEach((item,index)=>{
   let view=thumbnailNodes.get(item);
   if(!view){
    const wrap=document.createElement('div');wrap.className='generation-preview-thumb-wrap';
    const button=document.createElement('button');button.type='button';button.className='generation-preview-thumb';
    const remove=document.createElement('button');remove.type='button';remove.className='thumb-cancel';remove.textContent='×';
    wrap.append(button,remove);view={wrap,button,remove,url:undefined,status:undefined};thumbnailNodes.set(item,view);
   }
   const {wrap,button,remove}=view;
   button.classList.toggle('active',item.id===selectedGenerationPreviewId);button.classList.toggle('pending',item.status==='pending');button.dataset.previewId=item.id;button.title=item.label||'생성 이미지';
   remove.dataset.cancelPreviewId=item.id;remove.title=item.status==='pending'?'작업 취소':'미리보기 삭제';remove.setAttribute('aria-label',remove.title);
   if(view.url!==item.url||view.status!==item.status||!button.firstChild){
    button.replaceChildren();button.classList.remove('has-live-preview');
    if(item.url){const image=document.createElement('img');image.loading='lazy';image.decoding='async';image.alt=item.label||'생성 이미지';image.src=item.url;button.append(image);}
    else{const state=document.createElement('span');state.className='thumb-state';state.textContent=item.status==='pending'?'생성 중':'오류';button.append(state);}
    view.url=item.url;view.status=item.status;
   }
   const image=button.querySelector('img:not(.live-thumb-image)');if(image)image.alt=item.label||'생성 이미지';
   if(item.url){
    if(!view.star){view.star=makeStar(item);wrap.insertBefore(view.star,remove);}
    const on=favorites.some(row=>sameImage(row,item));view.star.classList.toggle('is-favorite',on);view.star.setAttribute('aria-pressed',String(on));
    view.star.title=on?'즐겨찾기 해제':'즐겨찾기 추가';view.star.setAttribute('aria-label',view.star.title);
   }else if(view.star){view.star.remove();view.star=null;}
   if(list.children[index]!==wrap)list.insertBefore(wrap,list.children[index]||null);
  });
  while(list.children.length>rows.length)list.lastElementChild.remove();
  syncCaption();window.__livePreview?.paint();
 }
 function openFavorite(item){let target=generationPreviewItems.find(row=>sameImage(row,item));if(!target){target=clone(item);target.owner=owner(item);if(generationPreviewItems.some(row=>row.id===target.id))target.id+='_'+Date.now();generationPreviewItems.push(target);}viewerSource={...owner(target),selectedId:target.id};selectedGenerationPreviewId=target.id;window.__gallery.openGenerated(target.id);}
 const favoriteButton=document.createElement('button');favoriteButton.id='allFavoritesOpen';favoriteButton.type='button';favoriteButton.className='workspace-tool-button';favoriteButton.innerHTML='<b aria-hidden="true">☆</b><span>즐겨찾기</span>';favoriteButton.title='모든 원본의 즐겨찾기';$('generationPopupOpen').after(favoriteButton);
 const favoritesDialog=document.createElement('dialog');favoritesDialog.id='allFavoritesDialog';favoritesDialog.className='all-favorites-dialog';favoritesDialog.innerHTML='<header><div><b>즐겨찾기</b><small>모든 원본 이미지의 즐겨찾기</small></div><button type="button" id="allFavoritesClose" aria-label="즐겨찾기 닫기">×</button></header><div id="allFavoritesGrid"></div>';document.body.append(favoritesDialog);$('allFavoritesClose').onclick=()=>favoritesDialog.close();favoriteButton.onclick=()=>{renderAllFavorites();favoritesDialog.show();};
 function renderAllFavorites(){const grid=$('allFavoritesGrid');grid.replaceChildren();for(const item of allFavorites()){const row=document.createElement('article');row.className='all-favorite-card';const open=document.createElement('button');open.type='button';open.className='all-favorite-image';const image=document.createElement('img');image.src=item.url;image.alt=item.label||'생성 이미지';image.loading='lazy';open.append(image);open.onclick=()=>openFavorite(item);const source=document.createElement('b');source.textContent=owner(item).name;const caption=document.createElement('span');caption.textContent=item.label||'생성 이미지';const remove=document.createElement('button');remove.type='button';remove.className='favorite-remove';remove.textContent='삭제';remove.setAttribute('aria-label','즐겨찾기 삭제');remove.onclick=()=>toggleFavorite(item);row.append(open,makeStar(item),source,caption,remove);grid.append(row);}if(!allFavorites().length){const empty=document.createElement('p');empty.className='viewer-empty';empty.textContent='즐겨찾기한 생성 이미지가 없습니다.';grid.append(empty);}}
 const capture=window.__workspaceCommands.captureGeneration;window.__workspaceCommands.captureGeneration=function(){const result=capture.apply(this,arguments);result.owner=currentOwner();result.previousTags=commands.get(result.owner.key)?.tags?clone(commands.get(result.owner.key).tags):null;return result;};
 const accept=window.__workspaceCommands.acceptGeneration;window.__workspaceCommands.acceptGeneration=function(snapshot){commands.set(snapshot.owner.key,snapshot);return accept.apply(this,arguments);};
 async function restoreSelected(){
  const actions=window.__generationActions,item=actions?.selected()||selected();if(!item)return false;
  if(actions)await actions.resolve(item);
  const snapshot=item.snapshot?clone(item.snapshot):null,source=owner(item);
  if(!snapshot?.state)throw Error('이 이미지에는 되돌릴 태그 상태 기록이 없습니다.');
  if(source.key===legacyOwner.key)throw Error('이전 기록에 템플릿 연결 정보가 없습니다. 프롬프트 복사를 이용해 주세요.');
  if(actions&&!IS_STANDALONE_HTML){if(!await actions.openTemplate(item,false))return false;}
  else if(source.directory!==directory())throw Error('다른 작업 폴더의 태그 복원은 Python 브릿지로 HTML을 실행해 주세요.');
  const index=imageFiles.findIndex(file=>getFileRelativePath(file)===source.path);
  if(index<0)throw Error('기록에 연결된 템플릿 파일을 찾을 수 없습니다.');
  if(tagLoadPending)throw Error('템플릿을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
  window.__tagUndoRedo?.commit();if(currentIndex!==index)await loadIndex(index);
  if(tagLoadFailed||tagLoadPending||currentOwner().key!==source.key)throw Error('대상 템플릿을 불러오지 못해 태그를 변경하지 않았습니다.');
  for(const key of ['customPromptTop','customPromptCharacter','customPromptExtra','customPromptBottom','customPromptNegative'])userSettings[key]=snapshot.custom?.[key]||'';
  syncCustomPromptSidebarFromSettings();applyState(snapshot.state);window.__specialWorkflow?.restore(snapshot.workflowInputs,snapshot.workflowProfile?.id);captureState(currentFilename);persistUserSettings();renderPrompt();scheduleRecommendations();window.__tagUndoRedo?.commit();
  $('generatedImageDialog').close();if(favoritesDialog.open)favoritesDialog.close();return true;
 }

 const copy=document.createElement('button');copy.id='copyGenerationPrompt';copy.type='button';copy.textContent='프롬프트 복사';$('restoreGenerationTags').after(copy);copy.onclick=()=>copyPromptText(copy,selected()?.snapshot?.prompt||'');
 const render=renderGenerationPreview;renderGenerationPreview=function(){for(const item of allFavorites())repairSnapshot(item.snapshot);for(const item of generationPreviewItems)repairSnapshot(item.snapshot);for(const item of generationPreviewItems)if(!item.owner&&!item.snapshot?.owner)item.owner=currentOwner();const before=selectedGenerationPreviewId,activeKey=currentOwner().key;if(viewerSource&&selections.get(activeKey))selectedGenerationPreviewId=selections.get(activeKey);else if(!visibleItems().some(item=>item.id===selectedGenerationPreviewId)&&selections.get(activeKey))selectedGenerationPreviewId=selections.get(activeKey);const result=render.apply(this,arguments);if(visibleItems().some(item=>item.id===selectedGenerationPreviewId))selections.set(activeKey,selectedGenerationPreviewId);
  if(viewerSource){const rows=viewerItems(),item=rows.find(item=>item.id===before)||rows.find(item=>item.id===viewerSource.selectedId)||rows[0];if(item){selectedGenerationPreviewId=item.id;viewerSource.selectedId=item.id;if(item.url){const image=document.createElement('img');image.src=item.url;image.alt=item.label||'생성 이미지';$('generationPreviewMain').replaceChildren(image);}else{const state=document.createElement('div');state.className=item.status==='pending'?'main-pending':'main-failed';state.textContent=item.status==='pending'?(item.resultWait||'생성 중 · 미리보기 대기 중'):(item.error||'이미지 결과가 없습니다.');$('generationPreviewMain').replaceChildren(state);}window.__workspaceCommands.renderDiff();window.__workspaceCommands.renderFavorites();}}
  mirrorThumbnails();copy.disabled=!selected()?.snapshot?.prompt;const source=owner(selected());$('restoreGenerationTags').disabled=!selected()?.snapshot?.state||source.key===legacyOwner.key;$('restoreGenerationTags').title=source.key===legacyOwner.key?'원본 연결 정보가 없는 이전 기록입니다. 프롬프트 복사를 이용하세요.':'생성 당시의 원본 이미지 인덱스로 돌아가 태그를 복원';return result;};
 const load=loadIndex;loadIndex=async function(){const before=currentOwner().key,result=await load.apply(this,arguments);if(before!==currentOwner().key){viewerSource=null;if($('generatedImageDialog').open)$('generatedImageDialog').close();}renderGenerationPreview();return result;};
 $('generationPopupOpen').onclick=()=>{viewerSource=null;const rows=visibleItems();selectedGenerationPreviewId=selections.get(currentOwner().key)||rows[0]?.id||null;if(rows.length)window.__gallery.openGenerated(selectedGenerationPreviewId);else{$('generatedImageDialog').show();renderGenerationPreview();}};
 $('generatedImageDialog').addEventListener('close',()=>{viewerSource=null;renderGenerationPreview();});
 const settings=applySettingsVisualState;applySettingsVisualState=function(){const result=settings.apply(this,arguments);for(const row of Object.values(userSettings.dictionaryCardMetadata||{}))register(row);renderAllFavorites();renderGenerationPreview();return result;};
 window.__workspaceOwnership={clearPreview(){viewerSource=null;selections.delete(currentOwner().key);},followResult(item){viewerSource=null;selectedGenerationPreviewId=item.id;selections.set(owner(item).key,item.id);},refreshFavorites:renderAllFavorites,repairSnapshot,currentOwner,owner,isCurrent,isViewerSource,visibleItems,viewerItems,setViewerSource,sameImage,toggleFavorite,openFavorite,mirrorThumbnails,restoreSelected};renderGenerationPreview();renderAllFavorites();
})();

