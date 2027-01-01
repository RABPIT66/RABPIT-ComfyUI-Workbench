(()=>{
 'use strict';
 if(!window.__inpaint)return;
 const $=id=>document.getElementById(id),work=$('ipWorkspace'),image=$('ipCanvas'),picture=work.querySelector('.ip-picture');
 const button=document.createElement('button');
 button.id='ipCrop';button.type='button';button.className='ip-brush-toggle ip-crop-toggle';
 button.title='크롭 영역 지정 (가로·세로 8px 단위)';button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed','false');
 button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="1"/></svg>';
 $('ipPaint').after(button);
 const box=document.createElement('div');box.className='ip-crop-box';box.hidden=true;
 const close=document.createElement('button');close.type='button';close.className='ip-crop-close';close.textContent='×';close.title='지정 영역 삭제';close.setAttribute('aria-label',close.title);box.append(close);
 for(const corner of ['nw','ne','sw','se']){
  const handle=document.createElement('span');handle.className='ip-crop-handle '+corner;handle.dataset.corner=corner;handle.setAttribute('aria-hidden','true');box.append(handle);
 }
 const dimensions=document.createElement('span');dimensions.className='ip-crop-dimensions';box.append(dimensions);picture.append(box);
 const warning=document.createElement('p');warning.id='ipCropWarning';warning.hidden=true;warning.textContent='넓은 영역을 인페인트할 경우 크롭 영역을 지정하지 않는 것이 좋습니다';warning.setAttribute('role','status');work.append(warning);
 let enabled=false,rect=null,drag=null;
 const effectiveRect=()=>rect||window.__inpaint.autoCrop()||null;
 const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
 function point(e){
  const r=image.getBoundingClientRect();
  return {x:limit((e.clientX-r.left)*image.width/r.width,0,image.width),y:limit((e.clientY-r.top)*image.height/r.height,0,image.height)};
 }
 function render(){
  const {width,height}=window.__inpaint.inspect();
  const ready=Math.min(width,height)>=TaggerInpaintModel.CROP_STEP;
  button.disabled=!ready;button.setAttribute('aria-pressed',String(enabled));picture.classList.toggle('crop-editing',enabled);
  const current=effectiveRect();
  box.hidden=!current||image.hidden;box.classList.toggle('is-editable',enabled&&!!rect);
  box.classList.toggle('is-auto',!!current&&!rect);
  if(current&&!image.hidden){
   const i=image.getBoundingClientRect(),p=picture.getBoundingClientRect(),sx=i.width/image.width,sy=i.height/image.height;
   const view=orient(current);
   Object.assign(box.style,{left:(i.left-p.left+picture.scrollLeft+view.x*sx)+'px',top:(i.top-p.top+picture.scrollTop+view.y*sy)+'px',width:(view.width*sx)+'px',height:(view.height*sy)+'px'});
   dimensions.textContent=(rect?'':'자동 ')+current.width+' × '+current.height;
  }
  refreshWarning();
  window.__inpaint.refreshSourceInfo(current);
 }
 function orient(value){return TaggerInpaintModel.orientRect(value,image.width,image.height,window.__inpaint.orientation);}
 function refreshWarning(){
  const bounds=rect?window.__inpaint.maskBounds?.():null;
  const outside=!!bounds&&(bounds.left<rect.x||bounds.top<rect.y||bounds.right>rect.x+rect.width||bounds.bottom>rect.y+rect.height);
  const large=!!rect&&rect.width*rect.height>image.width*image.height/3;
  const message=outside?'마스크가 크롭 영역을 벗어났습니다. 크롭 영역을 조정하세요.':large?'넓은 영역을 인페인트할 경우 크롭 영역을 지정하지 않는 것이 좋습니다':'';
  if(warning.textContent!==message)warning.textContent=message;
  warning.hidden=!message;
  box.classList.toggle('mask-outside',outside);
 }
 function setEnabled(value){
  enabled=!!value;if(enabled&&$('ipPaint').getAttribute('aria-pressed')==='true')$('ipPaint').click();
  render();
 }
 button.onclick=()=>setEnabled(!enabled);
 $('ipPaint').addEventListener('click',()=>{if($('ipPaint').getAttribute('aria-pressed')==='true')setEnabled(false);});
 close.onclick=e=>{e.preventDefault();e.stopPropagation();rect=null;drag=null;render();window.__inpaint.saveCrop?.(null);};
 picture.addEventListener('pointerdown',e=>{
  const corner=box.contains(e.target)?e.target.dataset.corner:null;
  if((!enabled&&!corner)||!window.__inpaint.active||e.button!==0||e.target.closest('button')||(!window.__inpaint.inspect().width||window.__inpaint.inspect().busy))return;
  if(e.target!==image&&!box.contains(e.target))return;
  if(rect&&!box.contains(e.target))return;
  e.preventDefault();e.stopImmediatePropagation();
  const p=point(e);
  drag={id:e.pointerId,start:p,original:rect?{...rect}:null,mode:corner|| (box.contains(e.target)?'move':'new')};
  if(drag.mode==='new')rect=orient(TaggerInpaintModel.cropRect({...p,width:0,height:0},image.width,image.height));
  picture.setPointerCapture(e.pointerId);render();
 },true);
 picture.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;e.preventDefault();e.stopImmediatePropagation();
  const p=point(e),o=orient(drag.original);
  if(drag.mode==='move'){
   rect={...o,x:limit(o.x+p.x-drag.start.x,0,image.width-o.width),y:limit(o.y+p.y-drag.start.y,0,image.height-o.height)};
  }else{
   const anchor=drag.mode==='new'?drag.start:{x:drag.mode.endsWith('w')?o.x+o.width:o.x,y:drag.mode.startsWith('n')?o.y+o.height:o.y};
   rect={...anchor,width:p.x-anchor.x,height:p.y-anchor.y};
  }
  rect=orient(TaggerInpaintModel.cropRect(rect,image.width,image.height));render();
 },true);
 function end(e){
  if(!drag||drag.id!==e.pointerId)return;
  if(e.type==='pointercancel')rect=drag.original;
  else if(JSON.stringify(rect)!==JSON.stringify(drag.original))window.__inpaint.saveCrop?.(rect);
  drag=null;if(picture.hasPointerCapture(e.pointerId))picture.releasePointerCapture(e.pointerId);render();e.stopImmediatePropagation();
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])picture.addEventListener(event,end,true);
 image.addEventListener('tagger:source-changed',()=>{rect=null;drag=null;setEnabled(false);});
 image.addEventListener('tagger:orientation-changed',render);
 window.addEventListener('workflow-profile-updated',()=>{if(window.__inpaint.active)render();});
 new ResizeObserver(render).observe(image);new ResizeObserver(render).observe(picture);
 new MutationObserver(render).observe(image,{attributes:true,attributeFilter:['style','hidden']});
 for(const key of ['inpaintAutoCrop','inpaintAutoScale']){
  document.querySelector('[data-setting-key="'+key+'"]').addEventListener('change',()=>queueMicrotask(render));
 }
 $('settingsResetBtn').addEventListener('click',()=>queueMicrotask(render));
 window.__inpaintCrop={refresh:render,restore(saved){rect=TaggerInpaintModel.cropRect(saved?{x:saved.position_x,y:saved.position_y,width:saved.width,height:saved.height}:null,image.width,image.height);render();},get enabled(){return enabled;},get dragging(){return !!drag;},get rect(){return rect?{...rect}:null;}};
 render();
})();
