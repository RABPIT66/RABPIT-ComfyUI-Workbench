
(()=>{
 'use strict';
 if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id);
 const main=document.querySelector('.main'),pane=document.querySelector('.prompt-pane'),workspace=$('imageWorkspace');
 const icons={source:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',example:'<circle cx="12" cy="4" r="2"/><path d="M12 6v7m-7-4 7 2 7-2m-7 4-5 7m5-7 5 7"/>',generated:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM19 3v4m-2-2h4"/>',folder:'<path d="M3 7V5h7l2 2h9v13H3zM3 9h18"/>',save:'<path d="M5 3h12l3 3v15H4V3zM8 3v6h8V3M8 21v-8h8v8"/>',run:'<path d="m8 4 12 8-12 8z"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3v1"/>'};
 const icon=key=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>`;
 const rail=document.createElement('nav');rail.className='unified-image-rail';rail.setAttribute('aria-label','이미지 보기와 작업 도구');
 rail.innerHTML=`<div class="unified-rail-group" role="tablist" aria-label="이미지 종류"><button class="unified-rail-button" id="imageSourceTab" role="tab" aria-controls="sourceViewer" data-image-view="source">${icon('source')}<span>원본</span></button><button class="unified-rail-button" id="imageExampleTab" role="tab" aria-controls="examplePane" data-image-view="example">${icon('example')}<span>자세 예시</span></button><button class="unified-rail-button" id="imageGeneratedTab" role="tab" aria-controls="generationPreviewPanel" data-image-view="generated">${icon('generated')}<span>생성</span></button></div><div class="unified-rail-divider"></div><div id="unifiedFileActions" class="unified-rail-group"></div><div class="unified-rail-divider"></div><button class="unified-rail-button" id="workspaceHelpButton" aria-label="사용 안내">${icon('help')}<span>사용 안내</span></button><div class="unified-rail-utilities"></div>`;
 main.prepend(rail);
 const source=document.querySelector('.image-preview-area');source.id='sourceViewer';source.setAttribute('role','tabpanel');source.setAttribute('aria-labelledby','imageSourceTab');
 $('examplePane').setAttribute('role','tabpanel');$('examplePane').setAttribute('aria-labelledby','imageExampleTab');
 const generation=$('generationPreviewPanel');generation.setAttribute('role','tabpanel');generation.setAttribute('aria-labelledby','imageGeneratedTab');workspace.append(generation);
 const meta=$('exampleMetaBox');$('examplePane').insertBefore(meta,document.querySelector('.example-footer'));
 const actionBox=$('unifiedFileActions');
 [['openFolderBtn','folder','폴더 열기','이미지 폴더 열기'],['comfyRunBtn','run','생성 실행','현재 프롬프트를 ComfyUI로 전송'],['saveBtn','save','태그 저장','현재 이미지의 태그를 텍스트 파일로 저장']].forEach(([id,key,label,title])=>{
   const button=$(id);button.className='unified-rail-button'+(key==='run'?' primary':'');button.innerHTML=icon(key)+`<span>${label}</span>`;button.title=title;button.setAttribute('aria-label',title);actionBox.append(button);
 });
 const folder=$('folderInput');folder.hidden=true;actionBox.append(folder);
 rail.querySelector('.unified-rail-utilities').append($('sidebarRail'));
 const heading=document.querySelector('.topbar h1');document.querySelector('.topbar').replaceChildren(heading);
 const assembly=document.querySelector('.assembly-work-card'),dictionary=document.querySelector('.category-recommend-card'),rec=document.querySelector('#autoRecommendSidebar .auto-recommend-layout');
 pane.replaceChildren();
 const tabs=document.createElement('div');tabs.className='workspace-main-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','태그 작업');
 tabs.innerHTML='<button class="workspace-main-tab" id="workDictionaryTab" role="tab" aria-controls="workspaceDictionary" data-task-view="dictionary">태그사전</button><button class="workspace-main-tab" id="workAssemblyTab" role="tab" aria-controls="workspaceAssembly" data-task-view="assembly">태그조립 / 프롬프트</button>';
 pane.append(tabs);
 const panels={};
 [['cards','workspaceCards','workCardsTab'],['assembly','workspaceAssembly','workAssemblyTab'],['dictionary','workspaceDictionary','workDictionaryTab']].forEach(([key,id,tab])=>{const panel=document.createElement('section');panel.id=id;panel.className='workspace-task-panel';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab);panels[key]=panel;pane.append(panel);});

 panels.cards.append(rec);
 panels.assembly.append(assembly);panels.dictionary.append(dictionary);panels.dictionary.classList.add('workbench-grid');
 rec.querySelector('.auto-recommend-sub').textContent='마음에 드는 카드를 눌러 태그를 추가하세요. 다른 제안은 새 카드 뽑기로 확인할 수 있습니다.';
 const summary=document.createElement('div');summary.className='workspace-selection-summary';summary.innerHTML='<span id="workspaceTagCount">태그 0</span><span class="workspace-summary-tags" id="workspaceTagSummary">자세를 선택하거나 추천 태그로 시작하세요.</span><button class="workspace-context-button" id="workspaceEditTags">편집</button>';pane.append(summary);
 let imageView='example',taskView='dictionary';
 function activateTabs(container,attribute,value){container.querySelectorAll(`[${attribute}]`).forEach(button=>{const selected=button.getAttribute(attribute)===value;button.classList.toggle('active',selected);button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;});}
 function showImage(view){
   if(view==='generated'){window.__gallery?.openGenerated();return;}
   if(!['source','example'].includes(view))return;
   if(view==='source')view='example';
   imageView=view;$('examplePane').hidden=view!=='example';generation.hidden=view!=='generated';document.querySelector('.source-nav-dock').hidden=false;updateSourcePopup();
   activateTabs(rail,'data-image-view',view);$('imageSidebar').classList.toggle('open',view==='generated');
   if(view==='example')requestAnimationFrame(()=>{resizeExampleCanvasToImage();queueHUD();});
   if(view==='generated')renderGenerationPreview();
 }
 function showTask(view){
   if(view==='cards')view='dictionary';
   if(!panels[view])return;taskView=view;Object.entries(panels).forEach(([key,panel])=>panel.hidden=key!==view);activateTabs(tabs,'data-task-view',view);
   $('autoRecommendSidebar').classList.toggle('open',false);
   if(view==='dictionary')requestAnimationFrame(()=>window.__cardBrowser?.refreshScores?.());
   if(view==='assembly')setWorkbenchViewMode(workbenchViewMode);
 }
 rail.querySelectorAll('[data-image-view]').forEach(button=>button.addEventListener('click',()=>showImage(button.dataset.imageView)));
 tabs.querySelectorAll('[data-task-view]').forEach(button=>button.addEventListener('click',()=>showTask(button.dataset.taskView)));
 function keyboardTabs(container,attribute,callback){container.addEventListener('keydown',event=>{if(!event.target.matches(`[${attribute}]`)||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();const buttons=[...container.querySelectorAll(`[${attribute}]`)];let index=buttons.indexOf(event.target);index=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(['ArrowLeft','ArrowUp'].includes(event.key)?-1:1)+buttons.length)%buttons.length;buttons[index].focus();callback(buttons[index].getAttribute(attribute));});}
 keyboardTabs(rail,'data-image-view',showImage);keyboardTabs(tabs,'data-task-view',showTask);
 $('openFolderBtn').addEventListener('click',()=>showImage('source'));
 $('workspaceEditTags').addEventListener('click',()=>showTask('assembly'));
 document.addEventListener('tagger:recommendation-data-loaded',()=>{if(taskView==='cards' && !window.__autoRecommend?.game?.hand?.length)requestAnimationFrame(()=>window.__autoRecommend?.draw?.());});
 const priorSidebar=setSidebarOpen;
 setSidebarOpen=function(name,open){if(name==='image'){if(open)showImage('generated');return;}if(name==='recommend'){if(open){showTask('dictionary');window.__cardBrowser?.openRecommendedAll?.();}return;}return priorSidebar.apply(this,arguments);};
 const priorTarget=setCategoryRecommendationTarget;
 setCategoryRecommendationTarget=function(){const result=priorTarget.apply(this,arguments);showTask('dictionary');return result;};
 // The original buttons keep their original event listeners after reparenting.
 $('assemblyViewBtn').addEventListener('click',()=>showTask('assembly'));$('autoPromptViewBtn').addEventListener('click',()=>showTask('assembly'));
 const hud=document.createElement('div');hud.className='hud-callout-layer';hud.setAttribute('aria-label','부위별 태그 사전 바로가기');$('exampleStage').append(hud);
 const hudToggle=document.createElement('button');hudToggle.type='button';hudToggle.className='hud-toggle';hudToggle.textContent='HUD';hudToggle.setAttribute('aria-pressed','true');document.querySelector('.example-head-actions').append(hudToggle);
 let hudEnabled=true,hudQueued=false;
 hudToggle.addEventListener('click',()=>{hudEnabled=!hudEnabled;hudToggle.setAttribute('aria-pressed',String(hudEnabled));$('exampleStage').classList.toggle('hud-off',!hudEnabled);resizeExampleCanvasToImage();queueHUD();});
 function queueHUD(){if(hudQueued)return;hudQueued=true;requestAnimationFrame(()=>{hudQueued=false;renderHUD();});}
 function selectedItems(){return getSelectedAssemblyItems().filter(item=>item?.raw);}
 function renderHUD(){
   hud.replaceChildren();
   if(imageView!=='example'||!hudEnabled||!exampleImg.naturalWidth||exampleImg.style.display==='none')return;
   const stageRect=exampleStage.getBoundingClientRect(),imageRect=window.__imageGeometry?.keypointRect()||exampleImg.getBoundingClientRect();
   const w=stageRect.width,h=stageRect.height;if(w<1||h<1||imageRect.width<=0||imageRect.height<=0||![stageRect.left,stageRect.top,imageRect.left,imageRect.top,imageRect.right,imageRect.bottom,imageRect.width,imageRect.height].every(Number.isFinite))return;hud.classList.toggle('hud-compact',h<480);
   const defs=getVisibleExampleAnchorDefs();
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('hud-callout-lines');svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('aria-hidden','true');hud.append(svg);
   const canvasRect=exampleAnchorCanvas.getBoundingClientRect(),baseRadius=Math.max(8,Math.min(exampleAnchorCanvas.width,exampleAnchorCanvas.height)*.015)*getKeypointScale(),radiusX=baseRadius*canvasRect.width/Math.max(1,exampleAnchorCanvas.width),radiusY=baseRadius*canvasRect.height/Math.max(1,exampleAnchorCanvas.height);
   
   const groups=[];
   defs.forEach(def=>{
     const point=currentExamplePoints[def.key];
     if(!point||![point.x,point.y].every(Number.isFinite))return;
     const groupKey=['right_elbow','left_elbow'].includes(def.key)?'arms':['right_knee','left_knee'].includes(def.key)?'legs':def.key;
     let group=groups.find(group=>group.key===groupKey);
     if(!group){group={key:groupKey,def:{...def,key:groupKey,label:groupKey==='arms'?'팔':groupKey==='legs'?'다리':def.label},points:[]};groups.push(group);}
     const sourceW=Math.max(1,Number(currentExampleCoordinateSpace.width)||exampleImg.naturalWidth),sourceH=Math.max(1,Number(currentExampleCoordinateSpace.height)||exampleImg.naturalHeight);
     group.points.push({x:imageRect.left-stageRect.left+point.x/sourceW*imageRect.width,y:imageRect.top-stageRect.top+point.y/sourceH*imageRect.height});
   });
   groups.push({def:{key:'framing',label:'프레이밍',category:{groupId:'angle_meta',bundleKey:'angle_framing',blockKey:'special',groupKey:'framing'},categoryLabel:'프레이밍',color:'#94c7e9'},points:[{x:exampleImg.getBoundingClientRect().left-stageRect.left,y:exampleImg.getBoundingClientRect().bottom-stageRect.top}]});
   const menu=document.createElement('div');menu.id='hudMenuDock';menu.setAttribute('aria-label','부위별 태그');hud.append(menu);
   const anchorOf=group=>group.points.reduce((a,b)=>b.x<a.x?b:a);groups.sort((a,b)=>a.def.key==='framing'?1:b.def.key==='framing'?-1:anchorOf(a).y-anchorOf(b).y);
   const nodes=[];
   for(const {def,points}of groups){const callout=document.createElement('section');callout.className='hud-callout hud-navigation';callout.style.setProperty('--hud-color',def.color);callout.dataset.point=def.key;const head=document.createElement('button');head.type='button';head.className='hud-callout-head';head.textContent=def.label==='배꼽'?'복부':def.label;head.title=`${def.categoryLabel} 태그 선택`;head.addEventListener('click',()=>setCategoryRecommendationTarget(def.category,def.categoryLabel));callout.append(head);menu.append(callout);const anchor=anchorOf({points});callout.dataset.anchorY=anchor.y;callout.dataset.anchorX=anchor.x;nodes.push({el:callout,points,def,anchor});}
   const cumulative=[],blocks=[];for(let i=0;i<nodes.length;i++){const height=nodes[i].el.getBoundingClientRect().height;nodes[i].height=height;cumulative[i]=i?cumulative[i-1]+(nodes[i-1].height+height)/2+4:0;blocks.push({start:i,end:i,sum:nodes[i].anchor.y-cumulative[i],count:1});while(blocks.length>1){const a=blocks.at(-2),b=blocks.at(-1);if(a.sum/a.count<=b.sum/b.count)break;blocks.splice(-2,2,{start:a.start,end:b.end,sum:a.sum+b.sum,count:a.count+b.count});}}
   const lo=8+(nodes[0]?.height||0)/2,hi=Math.max(lo,h-36-(nodes.at(-1)?.height||0)/2-(cumulative.at(-1)||0));for(const block of blocks){const value=Math.max(lo,Math.min(hi,block.sum/block.count));for(let i=block.start;i<=block.end;i++)nodes[i].el.style.top=(value+cumulative[i]-nodes[i].height/2)+'px';}
   function wires(){svg.replaceChildren();const mr=menu.getBoundingClientRect();for(const {el,points,def}of nodes){const r=el.getBoundingClientRect();if(r.bottom<=mr.top||r.top>=mr.bottom)continue;if(points.length>1){const pair=document.createElementNS('http://www.w3.org/2000/svg','line'),a=points[0],b=points[1],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d,radius=1/Math.sqrt((ux/Math.max(1,radiusX))**2+(uy/Math.max(1,radiusY))**2),reach=Math.min(radius,d/2);pair.classList.add('hud-limb-pair');pair.dataset.limb=def.key;for(const [k,v]of Object.entries({x1:a.x+ux*reach,y1:a.y+uy*reach,x2:b.x-ux*reach,y2:b.y-uy*reach,stroke:def.color,'stroke-width':1.2,'stroke-dasharray':'4 5',opacity:.6}))pair.setAttribute(k,v);svg.append(pair);}const endX=r.right-stageRect.left,endY=r.top-stageRect.top+r.height/2,anchor=points.reduce((a,b)=>b.x<a.x?b:a),radius=def.key==='framing'?0:radiusX,startX=anchor.x-radius,startY=anchor.y,lead=Math.min(20,Math.max(7,Math.abs(startX-endX)/3));const line=document.createElementNS('http://www.w3.org/2000/svg','polyline');line.classList.add('hud-wire');line.dataset.point=def.key;line.dataset.anchorX=anchor.x;line.dataset.anchorY=anchor.y;line.dataset.radius=radius;for(const[k,v]of Object.entries({points:`${startX},${startY} ${startX-lead},${startY} ${endX+14},${endY} ${endX},${endY}`,fill:'none',stroke:def.color,'stroke-width':1.25,'stroke-linejoin':'bevel'}))line.setAttribute(k,v);svg.append(line);if(def.key==='framing'){const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');dot.classList.add('hud-framing-point');for(const[k,v]of Object.entries({cx:anchor.x,cy:anchor.y,r:4,fill:def.color,stroke:'#fff','stroke-width':1}))dot.setAttribute(k,v);svg.append(dot);}if(def.key!=='framing'){const cap=document.createElementNS('http://www.w3.org/2000/svg','path');cap.setAttribute('d',`M${endX+3},${endY-4} L${endX},${endY} L${endX+3},${endY+4}`);cap.setAttribute('stroke',def.color);cap.setAttribute('fill','none');cap.setAttribute('stroke-width','1.3');svg.append(cap);}}}
   wires();

 }
 function refreshSummary(){const tags=[...new Set(selectedItems().map(item=>item.raw))];$('workspaceTagCount').textContent=`태그 ${tags.length}`;$('workspaceTagSummary').textContent=tags.length?tags.map(tag=>getVisibleLabelForTag(tag)).join(' · '):'자세를 선택하거나 추천 태그로 시작하세요.';queueHUD();queueDeck();}
 const observer=new MutationObserver(refreshSummary);observer.observe($('recognizedPromptPreview'),{childList:true,subtree:true});
 const drawAnchors=drawExampleAnchors;drawExampleAnchors=function(){const result=drawAnchors.apply(this,arguments);queueHUD();return result;};
 new ResizeObserver(queueHUD).observe($('exampleStage'));exampleImg.addEventListener('load',queueHUD);
 $('workspaceHelpButton').addEventListener('click',()=>window.open('help/help.html','_blank','noopener'));
 window.__unifiedWorkspace={showImage,showTask,queueHUD,get imageView(){return imageView},get taskView(){return taskView}};
  // Reference image stays inside the pose workspace; its original node and controls are retained.
 $('imageSourceTab').remove();
 source.classList.add('source-image-popup');$('exampleStage').append(source);source.removeAttribute('role');source.removeAttribute('aria-labelledby');
 source.append(document.querySelector('.source-nav-dock'));$('prevBtn').textContent='◁';$('nextBtn').textContent='▷';$('prevBtn').setAttribute('aria-label','이전 원본 이미지');$('nextBtn').setAttribute('aria-label','다음 원본 이미지');
 const sourceToggle=document.createElement('button');sourceToggle.type='button';sourceToggle.id='sourcePopupToggle';sourceToggle.className='hud-toggle';sourceToggle.textContent='원본 이미지';sourceToggle.setAttribute('aria-pressed','true');sourceToggle.setAttribute('aria-controls','sourceViewer');document.querySelector('.example-head-actions').append(sourceToggle);
 let sourcePopupEnabled=true;
 function updateSourcePopup(){
   const available=!!previewImg.getAttribute('src')&&previewImg.style.display!=='none';
   source.hidden=!sourcePopupEnabled||!available;sourceToggle.setAttribute('aria-pressed',String(sourcePopupEnabled));sourceToggle.title=available?'원본 이미지 창 켜기 / 끄기':'폴더를 열면 원본 이미지가 표시됩니다.';
   if(!source.hidden){const r=previewImg.naturalWidth/Math.max(1,previewImg.naturalHeight)||1,stage=exampleStage.getBoundingClientRect();const maxH=Math.max(55,Math.min(230,stage.height*.36));const width=Math.min(stage.width*.29,280,maxH*r);source.style.width=Math.max(48,width)+'px';source.classList.toggle('popup-compact',width<110);emptyHint.style.display='none';source.style.setProperty('--source-ratio',String(r));}
   queueHUD();
 }
 sourceToggle.addEventListener('click',()=>{sourcePopupEnabled=!sourcePopupEnabled;updateSourcePopup();});
 previewImg.addEventListener('load',updateSourcePopup);new MutationObserver(updateSourcePopup).observe(previewImg,{attributes:true,attributeFilter:['src','style']});new ResizeObserver(updateSourcePopup).observe(exampleStage);
 // Stack the pose and angle controls in the upper-left corner.
 exampleStage.append($('exampleMetaBox'));
 $('exampleMetaBox').classList.add('pose-control-box');
 $('examplePosePrev')?.remove();
 const oldPoseNext=$('examplePoseNext'),poseButton=oldPoseNext.cloneNode(true);oldPoseNext.replaceWith(poseButton);poseButton.textContent='▷';poseButton.title='자세 목록';poseButton.setAttribute('aria-label','자세 목록 열기');poseButton.setAttribute('aria-haspopup','listbox');poseButton.setAttribute('aria-expanded','false');
 const poseList=document.createElement('div');poseList.id='poseChoiceList';poseList.className='pose-choice-list';poseList.hidden=true;poseList.innerHTML='<label class="pose-list-search">자세 찾기<input type="search" placeholder="자세 이름 검색" aria-label="자세 이름 검색"></label><div class="pose-list-options" role="listbox" aria-label="자세 선택"></div>';$('examplePane').append(poseList);
 const priorMeta=renderExampleMetaBox;renderExampleMetaBox=function(){const result=priorMeta.apply(this,arguments);$('exampleMetaBox').hidden=false;return result;};$('exampleMetaBox').hidden=false;
 const poseEntries=EXAMPLE_POSE_CATALOG,poseGroups=EXAMPLE_POSE_GROUPS;
 const poseBody=document.createElement('div');poseBody.className='pose-browser-body';const poseNav=document.createElement('nav');poseNav.className='pose-group-nav';poseNav.setAttribute('aria-label','자세 분류');const poseOptions=poseList.querySelector('.pose-list-options');poseOptions.removeAttribute('role');poseOptions.removeAttribute('aria-label');poseBody.append(poseNav,poseOptions);poseList.append(poseBody);
 const poseHover=document.createElement('div');poseHover.id='poseTagHoverCard';poseHover.className='pose-tag-hover-card';poseHover.hidden=true;poseHover.setAttribute('role','tooltip');document.body.append(poseHover);
 function hidePoseHover(){poseHover.hidden=true;poseHover.replaceChildren();}
 function showPoseHover(entry,anchor){hidePoseHover();const tag=entry.tags.at(-1),meta=(window.__autoRecommend?.getAllCards?.()||[]).find(item=>normalizeTag(item.tag)===normalizeTag(tag));const card=window.__autoRecommend?.buildCard?.(meta||{tag,norm:normalizeTag(tag),kor:getVisibleLabelForTag(tag),accent:'96,166,184'});if(!card)return;card.tabIndex=-1;poseHover.append(card);poseHover.hidden=false;anchor.setAttribute('aria-describedby',poseHover.id);const r=anchor.getBoundingClientRect(),box=poseList.getBoundingClientRect(),width=158,height=238;let left=box.right+10;if(left+width>innerWidth-8)left=Math.max(8,r.left-width-10);poseHover.style.left=left+'px';poseHover.style.top=Math.max(8,Math.min(innerHeight-height-8,r.top))+'px';}
 function setPoseListOpen(open){poseList.hidden=!open;poseButton.setAttribute('aria-expanded',String(open));hidePoseHover();if(open){renderPoseOptions();poseList.querySelector('input').focus();}}
 function renderPoseOptions(){hidePoseHover();const query=normalizeSearchText(poseList.querySelector('input').value),current=getExamplePoseCode().split('_')[0],supported=new Set(getAllSearchableTags().filter(item=>advancedAllowed(item.tag)).map(item=>normalizeTag(item.tag))),matched=poseEntries.filter(entry=>entry.group==='special'||entry.tags.every(tag=>supported.has(normalizeTag(tag)))).filter(entry=>!query||normalizeSearchText(entry.tags.map(tag=>`${tag} ${getItemKoreanLabel(getAllSearchableTags().find(item=>normalizeTag(item.tag)===normalizeTag(tag))||{},tag)}`).join(' ')).includes(query));poseOptions.replaceChildren();poseNav.replaceChildren();
   poseGroups.forEach(([key,label])=>{const rows=matched.filter(entry=>entry.group===key),section=document.createElement('section');section.className='pose-group-section';section.id='pose-group-'+key;section.dataset.poseGroup=key;const heading=document.createElement('h3');heading.textContent=label;section.append(heading);const grid=document.createElement('div');grid.className='pose-group-grid';grid.setAttribute('role','listbox');grid.setAttribute('aria-label',label);section.append(grid);
     const nav=document.createElement('button');nav.type='button';nav.textContent=label;nav.dataset.poseGroup=key;if(['standing-position','special'].includes(key)){nav.style.borderTop='1px solid #52616d';section.style.borderTop='1px solid #52616d';}nav.disabled=!rows.length;nav.setAttribute('aria-current','false');nav.addEventListener('click',()=>{hidePoseHover();poseOptions.scrollTo({top:section.offsetTop-poseOptions.offsetTop,behavior:'smooth'});});poseNav.append(nav);if(!rows.length)return;
     rows.forEach(entry=>{const option=document.createElement('button');option.type='button';option.setAttribute('role','option');option.setAttribute('aria-selected',String(current===entry.code));option.className='pose-choice-option';option.dataset.poseCode=entry.code;const title=document.createElement('span');title.textContent=entry.tags.map(getVisibleLabelForTag).join(' + ');option.append(title);option.addEventListener('pointerenter',()=>showPoseHover(entry,option));option.addEventListener('pointerleave',hidePoseHover);option.addEventListener('focus',()=>showPoseHover(entry,option));option.addEventListener('blur',hidePoseHover);
       option.addEventListener('click',()=>{const managed=new Set(poseEntries.flatMap(row=>row.tags));managed.forEach(tag=>{if(findAutoPromptItemByTag(tag))deactivateTagEverywhere(tag);});entry.tags.forEach(tag=>{if(!activateTagEverywhere(tag))addCustomPromptTag(tag);});renderPrompt();scheduleRecommendations();setPoseListOpen(false);poseButton.focus();});grid.append(option);});poseOptions.append(section);
   });if(!matched.length){const empty=document.createElement('p');empty.className='pose-list-empty';empty.textContent='일치하는 자세가 없습니다.';poseOptions.append(empty);}poseOptions.scrollTop=0;syncPoseNav();
 }
 function syncPoseNav(){const sections=[...poseOptions.querySelectorAll('.pose-group-section')];let active=sections[0];for(const section of sections){if(section.offsetTop-poseOptions.offsetTop<=poseOptions.scrollTop+20)active=section;}if(poseOptions.scrollHeight>poseOptions.clientHeight+1&&poseOptions.scrollHeight-poseOptions.clientHeight-poseOptions.scrollTop<3)active=sections.at(-1);poseNav.querySelectorAll('button').forEach(button=>button.setAttribute('aria-current',String(button.dataset.poseGroup===active?.dataset.poseGroup)));}
 poseOptions.addEventListener('scroll',()=>{hidePoseHover();syncPoseNav();},{passive:true});window.addEventListener('resize',hidePoseHover);
 poseButton.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();setPoseListOpen(poseList.hidden);});poseList.querySelector('input').addEventListener('input',renderPoseOptions);
 document.addEventListener('pointerdown',event=>{if(!poseList.hidden&&!poseList.contains(event.target)&&!poseButton.contains(event.target))setPoseListOpen(false);});
 poseList.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();setPoseListOpen(false);poseButton.focus();}if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();const options=[...poseList.querySelectorAll('[role="option"]')];if(options.length){const index=options.indexOf(document.activeElement);options[(index+(event.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();}}});
 const noDepth=$('noDepthToggleWrap');document.querySelector('.example-head-actions').prepend(noDepth);
 function renderRecent(){}
 // A persistent deck lists the actual output tokens, without imposing a new order.
 const taskBody=document.createElement('div');taskBody.className='workspace-task-body';tabs.after(taskBody);
 const taskMain=document.createElement('div');taskMain.className='workspace-task-main';Object.values(panels).forEach(panel=>taskMain.append(panel));taskBody.append(taskMain);
 const deck=document.createElement('aside');deck.id='selectedTagDeck';deck.className='selected-tag-deck';deck.setAttribute('aria-label','프롬프트 순서의 선택 태그');deck.innerHTML='<div class="selected-deck-head"><b>선택 태그</b><span id="selectedDeckCount">0</span></div><div class="selected-deck-note">프롬프트 입력 순서</div><ol id="selectedDeckList" class="selected-deck-list"></ol>';taskBody.append(deck);
 let deckQueued=false,deckSignature='';
 function queueDeck(){if(deckQueued)return;deckQueued=true;requestAnimationFrame(()=>{deckQueued=false;renderDeck();});}
  function outputTokens(){
   // Work with selected logical tags, not the structured prompt's headings or [P] text.
   const items=currentAutoPromptItems||[],tags=items.map(item=>String(item.raw||'').trim()),index=getCharacterPromptInsertIndex(items);
   const custom=id=>{try{return parseTagText(getCustomPromptBoxValue(id)).flatMap(token=>window.__taggerBundle?.members?.(token)||[token]);}catch{return [];}};
   const ordered=[...custom('customPromptTop'),...(index>=0?tags.slice(0,index+1):[]),...custom('customPromptCharacter'),...(index>=0?tags.slice(index+1):tags),...custom('customPromptBottom'),...custom('customPromptNegative'),...automaticPromptTags()];
   const seen=new Set();return sortPromptTokens(ordered).map(raw=>(window.__tagWeights?.decode?.(raw)||{tag:raw}).tag).filter(tag=>{const key=normalizeTag(tag);if(!key||seen.has(key))return false;seen.add(key);return true;});
  }
 function renderDeck(){
   const autoExpr=window.__autoExpression,autoExprOn=!!autoExpr?.isEnabled?.(),rawOrdered=window.__deck?window.__deck.ordered(outputTokens()):outputTokens(),partTokens=window.__negative?.partition(rawOrdered)||rawOrdered;
   const manualSet=new Set([...(currentAutoPromptItems||[]).map(item=>normalizeTag((window.__tagWeights?.decode?.(item?.raw||'')||{tag:item?.raw||''}).tag)),...['customPromptTop','customPromptCharacter','customPromptBottom'].flatMap(id=>{try{return parseTagText(getCustomPromptBoxValue(id)).map(t=>normalizeTag((window.__tagWeights?.decode?.(t)||{tag:t}).tag));}catch{return [];}})].filter(Boolean));
   const autoList=autoExprOn?(autoExpr.getAutoPromptTags?.()||[]):[],autoNormSet=new Set(autoList.map(normalizeTag).filter(Boolean));
   let entries;
   if(autoExprOn&&autoList.length){
     const isPureAuto=t=>{const n=normalizeTag(t);return !!(n&&autoNormSet.has(n)&&!manualSet.has(n));};
     const firstPureIdx=partTokens.findIndex(isPureAuto);
     const manualTokens=partTokens.filter(t=>!isPureAuto(t));
     const manualEntries=manualTokens.map(raw=>({raw,autoExpr:false}));
     const autoEntries=autoList.map(raw=>({raw,autoExpr:true}));
     let insertAt;
     if(firstPureIdx>=0){
       insertAt=partTokens.slice(0,firstPureIdx).filter(t=>!isPureAuto(t)).length;
     }else{
       const overlapIdx=manualEntries.findIndex(e=>autoNormSet.has(normalizeTag(e.raw)));
       if(overlapIdx>=0){
         insertAt=overlapIdx;
       }else{
         const autoRank=typeof getAutoPromptSortRank==='function'?getAutoPromptSortRank({raw:autoList[0]}):600;
         const rankIdx=manualEntries.findIndex(e=>window.__negative?.isNegative?.(e.raw)||(typeof getAutoPromptSortRank==='function'&&getAutoPromptSortRank({raw:e.raw})>=autoRank));
         insertAt=rankIdx>=0?rankIdx:manualEntries.length;
       }
     }
     entries=[...manualEntries.slice(0,insertAt),...autoEntries,...manualEntries.slice(insertAt)];
   }else{
     entries=partTokens.map(raw=>({raw,autoExpr:false}));
   }
   const tokens=entries.map(e=>e.raw);
   const autoSig=autoExprOn?autoExpr.getDeckSignature():'off',signature=entries.map(e=>e.raw+':'+(window.__negative?.isNegative(e.raw)?'-':'+')+(e.autoExpr?'*':'')).join('\u0000')+'|'+String($('tagTranslateToggle').checked)+'|'+(window.__deck?.mode||'prompt')+'|'+autoSig;
   if(signature===deckSignature)return;
   window.__deck?.hideHover?.();deckSignature=signature;
   const container=$('selectedDeckList');window.__tagMotion?.beforeDeck(container,tokens);container.replaceChildren();$('selectedDeckCount').textContent=String(entries.length);
   if(!entries.length){const empty=document.createElement('li');empty.className='selected-deck-empty';empty.textContent='카드나 사전에서 고른 태그가 이곳에 쌓입니다.';container.append(empty);window.__tagMotion?.afterDeck(container,tokens);return;}
   const catalog=new Map((window.__autoRecommend?.getAllCards?.()||[]).map(item=>[normalizeTag(item.tag),item]));
   entries.forEach((entry,index)=>container.append(buildTagRow(entry.raw,index,catalog,{autoExpr:entry.autoExpr})));
   window.__tagMotion?.afterDeck(container,tokens);
   window.__selectionGuidance?.update();
 }
 function buildTagRow(raw,index,catalog,options={}){const decoded=window.__tagWeights?.decode?.(raw)||{tag:raw},tag=decoded.tag,norm=normalizeTag(tag),meta=catalog.get(norm),isMood=!!(options.autoExpr&&window.__autoExpression?.isMoodTag?.(tag)),row=document.createElement('li');row.className='selected-tag-row'+(options.autoExpr?' auto-expr-tag-row':'')+(isMood?' mood-main-tag-row':'');row.dataset.tag=tag;row.dataset.rawTag=raw;row.style.setProperty('--deck-color',options.autoExpr?'56,212,166':(meta?.accent||'100,142,167'));
     if(window.__tagSearch&&!window.__tagSearch.isKnownTag(tag)&&!automaticPromptTags().includes(tag))row.classList.add('unknown-dictionary-tag');
     if(options.autoExpr){row.dataset.autoExpr='true';row.title='⚡ 자동 표정이 추가한 태그입니다. 클릭해 표정 믹서를 열거나 ×로 제외할 수 있습니다.';}
     else if(automaticPromptTags().includes(tag)){row.dataset.automatic='true';row.title='성기 태그 선택에 따라 자동 포함됩니다. 해당 태그를 해제하면 자동으로 빠집니다.';}
     const number=document.createElement('span');number.className='selected-tag-index';number.textContent=String(index+1).padStart(2,'0');
     const button=document.createElement('button');button.type='button';button.className='selected-tag-main';button.title=options.autoExpr?('⚡ 자동 표정: '+raw):raw;const name=document.createElement('span');name.className='selected-tag-name';if(isMood){const mb=document.createElement('span');mb.className='mood-main-badge';mb.textContent='메인';name.append(mb);}if(options.autoExpr){const bolt=document.createElement('span');bolt.className='auto-expr-bolt';bolt.textContent='⚡';bolt.setAttribute('aria-hidden','true');name.append(bolt);}name.append(document.createTextNode(getVisibleLabelForTag(tag)));button.append(name);const label=getVisibleLabelForTag(tag);if(label!==tag){const sub=document.createElement('small');sub.textContent=label;button.append(sub);}button.addEventListener('click',()=>options.onAdd?options.onAdd():(options.autoExpr||isMood)?window.__expressionMixer?.open?.():window.__cardBrowser?.goToTag?.(tag));
     const remove=document.createElement('button');remove.type='button';remove.className='selected-tag-remove';remove.textContent=options.onAdd?'+':'×';remove.title=options.onAdd?`${tag} 추가`:options.autoExpr?`자동 표정에서 ${tag} 제외`:`${tag} 삭제`;remove.setAttribute('aria-label',remove.title);remove.addEventListener('click',event=>{event.stopPropagation();if(options.onAdd)options.onAdd();else removeDeckTag(tag,!!options.autoExpr);});
     const candidates=window.__autoRecommend?.artCandidates?.(tag)||[];
     if(candidates.length){const art=document.createElement('img');art.className='selected-tag-art';art.alt='';art.setAttribute('aria-hidden','true');let attempt=0;const load=()=>{if(attempt<candidates.length)art.src=candidates[attempt++];else art.remove();};art.addEventListener('error',load);load();row.append(art);}
     row.append(number,button,remove);window.__deck?.wireRow?.(row,meta||{tag,norm});
     if(isMood&&!options.onAdd){const top5=window.__autoExpression?.getTopMoods?.(5)||window.__autoExpression?.getTop3Moods?.()||[];if(top5.length>=2){const bar=document.createElement('div');bar.className='deck-mood-top3';bar.setAttribute('role','group');bar.setAttribute('aria-label','추천 분위기 Top 5');top5.forEach(item=>{const chip=document.createElement('button');chip.type='button';chip.className='deck-mood-top3-btn'+(item.active?' active':'');chip.title=`${item.rank}위 추천: ${item.label} (${item.tag}) · ×${item.lift.toFixed(1)}`;chip.innerHTML=`<b>${item.rank}</b><span></span>`;chip.querySelector('span').textContent=item.label;chip.addEventListener('pointerenter',ev=>{ev.stopPropagation();window.__deck?.showHoverForTag?.(chip,item.tag);});chip.addEventListener('pointerleave',()=>window.__deck?.hideHover?.());chip.addEventListener('click',ev=>{ev.stopPropagation();window.__deck?.hideHover?.();window.__autoExpression?.pickTopMood?.(item.tag);});bar.append(chip);});row.append(bar);}}
     if(!options.onAdd)row.addEventListener('contextmenu',event=>{if(!event.__tagRemovalHoldApproved)return;event.preventDefault();event.stopPropagation();removeDeckTag(tag,!!options.autoExpr);});if(options.onAdd){row.classList.add('discard-tag');row.addEventListener('click',event=>{if(event.target===row||event.target.matches('img,.selected-tag-index'))options.onAdd();});}window.__workspaceDictionary?.decorateDeckRow(row);if(!options.onAdd)row.classList.toggle('latest-tag',norm===window.__deck?.latest());return row;
 }

 function removeDeckTag(tag,isAutoRow=false){if(isAutoRow&&window.__autoExpression?.isAutoTag?.(tag)){window.__autoExpression.dismissTag(tag);return;}const item=findAutoPromptItemByTag(tag);if(item)removeAutoPromptItem(item);else deactivateTagEverywhere(tag);
   ['customPromptTop','customPromptCharacter','customPromptBottom','customPromptNegative'].forEach(id=>{const input=$(id),tokens=parseTagText(input.value),filtered=tokens.filter(token=>normalizeTag((window.__tagWeights?.decode?.(token)||{tag:token}).tag)!==normalizeTag(tag));if(filtered.length!==tokens.length){input.value=filtered.join(', ');input.dispatchEvent(new Event('input',{bubbles:true}));}});queueDeck();}
 const deckObserver=new MutationObserver(queueDeck);deckObserver.observe($('promptPreview'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-value']});deckObserver.observe($('promptOutputText'),{childList:true,subtree:true,characterData:true});
 ['customPromptTop','customPromptCharacter','customPromptBottom'].forEach(id=>$(id)?.addEventListener('input',queueDeck));
 document.addEventListener('tagger:recommendation-data-loaded',()=>{deckSignature='';queueDeck();});
 window.__workspaceLayout={buildTagRow,queueDeck,renderRecent,updateSourcePopup,setPoseListOpen,outputTokens};

 showImage('example');showTask('dictionary');refreshSummary();
})();

