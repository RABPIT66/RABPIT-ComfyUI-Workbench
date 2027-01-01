/* WD uses the inpaint crop geometry and the same draw / move / corner-resize interaction. */
(()=>{'use strict';
window.TaggerWDCrop={create({stage,image,button,resetButton=null,summaryEl=null,isBusy,onChange}){
 const crops=new Map();let key=null,enabled=false,drag=null;
 button.title='크롭 영역 지정 (가로·세로 8px 단위)';button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="1"/></svg>';
 const box=document.createElement('div');box.id='wdCropBox';box.className='ip-crop-box';box.hidden=true;
 const close=document.createElement('button');close.type='button';close.className='ip-crop-close';close.textContent='×';close.title='지정 영역 삭제';close.setAttribute('aria-label',close.title);box.append(close);
 for(const corner of ['nw','ne','sw','se']){const handle=document.createElement('span');handle.className='ip-crop-handle '+corner;handle.dataset.corner=corner;box.append(handle);}
 const dimensions=document.createElement('span');dimensions.className='ip-crop-dimensions';box.append(dimensions);stage.append(box);
 const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
 const rect=()=>crops.get(key)||null;
 function view(){const bounds=image.getBoundingClientRect(),w=image.naturalWidth,h=image.naturalHeight,scale=Math.min(bounds.width/w,bounds.height/h);return {left:bounds.left+(bounds.width-w*scale)/2,top:bounds.top+(bounds.height-h*scale)/2,width:w*scale,height:h*scale,scale};}
 function point(event){const bounds=view();return {x:limit((event.clientX-bounds.left)/bounds.scale,0,image.naturalWidth),y:limit((event.clientY-bounds.top)/bounds.scale,0,image.naturalHeight)};}
 function refresh(){
  const ready=!!key&&!image.hidden&&image.complete&&Math.min(image.naturalWidth,image.naturalHeight)>=8;
  button.disabled=!ready||isBusy();button.setAttribute('aria-pressed',String(enabled));stage.classList.toggle('wd-crop-editing',enabled&&!isBusy());
  const current=rect();box.hidden=!ready||!current;box.classList.toggle('is-editable',enabled&&!isBusy());
  if(resetButton){resetButton.hidden=!ready||!current;resetButton.disabled=isBusy();}
  if(summaryEl){summaryEl.hidden=!ready||!current;if(current)summaryEl.textContent=current.width+' × '+current.height;}
  if(!box.hidden){const v=view(),p=stage.getBoundingClientRect();Object.assign(box.style,{left:(v.left-p.left+current.x*v.scale)+'px',top:(v.top-p.top+current.y*v.scale)+'px',width:current.width*v.scale+'px',height:current.height*v.scale+'px'});dimensions.textContent=current.width+' × '+current.height;}
 }
 function setRect(value){if(value)crops.set(key,value);else crops.delete(key);refresh();}
 function clearRect(event){if(event){event.preventDefault();event.stopPropagation();}if(isBusy())return;setRect(null);onChange();}
 function end(event){if(!drag||event.pointerId!==drag.id)return;const original=drag.original,id=drag.id;drag=null;if(event.type==='pointercancel')setRect(original);if(stage.hasPointerCapture(id))stage.releasePointerCapture(id);refresh();if(event.type!=='pointercancel'&&JSON.stringify(rect())!==JSON.stringify(original))onChange();event.stopImmediatePropagation();}
 button.onclick=()=>{enabled=!enabled;refresh();};
 close.onclick=clearRect;
 if(resetButton)resetButton.onclick=clearRect;
 stage.addEventListener('pointerdown',event=>{
  const corner=box.contains(event.target)?event.target.dataset.corner:null;
  if((!enabled&&!corner)||event.button!==0||isBusy()||button.disabled||event.target.closest('button'))return;
  if(rect()&&!box.contains(event.target))return;
  const v=view();if(!box.contains(event.target)&&(event.clientX<v.left||event.clientX>v.left+v.width||event.clientY<v.top||event.clientY>v.top+v.height))return;
  event.preventDefault();event.stopImmediatePropagation();const p=point(event);
  drag={id:event.pointerId,start:p,original:rect()?{...rect()}:null,mode:corner||(box.contains(event.target)?'move':'new')};
  if(drag.mode==='new')setRect(TaggerInpaintModel.cropRect({...p,width:0,height:0},image.naturalWidth,image.naturalHeight));
  stage.setPointerCapture(event.pointerId);refresh();
 },true);
 stage.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.id)return;event.preventDefault();event.stopImmediatePropagation();const p=point(event),o=drag.original;let next;
  if(drag.mode==='move')next={...o,x:limit(o.x+p.x-drag.start.x,0,image.naturalWidth-o.width),y:limit(o.y+p.y-drag.start.y,0,image.naturalHeight-o.height)};
  else{const anchor=drag.mode==='new'?drag.start:{x:drag.mode.endsWith('w')?o.x+o.width:o.x,y:drag.mode.startsWith('n')?o.y+o.height:o.y};next={...anchor,width:p.x-anchor.x,height:p.y-anchor.y};}
  setRect(TaggerInpaintModel.cropRect(next,image.naturalWidth,image.naturalHeight));
 },true);
 for(const name of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(name,end,true);
 image.addEventListener('load',refresh);new ResizeObserver(refresh).observe(stage);new ResizeObserver(refresh).observe(image);
 return {refresh,setSource(value){if(key!==value){if(drag){const id=drag.id;setRect(drag.original);drag=null;if(stage.hasPointerCapture(id))stage.releasePointerCapture(id);}key=value;enabled=false;}refresh();},get rect(){return rect()?{...rect()}:null;}};
}};
})();
