(function(root){'use strict';
const defaults={image:'138',mask:'125',positive:'54',negative:'8',sampler:'101',lllite:'109',grow:'129',resizeImage:'172',resizeMask:'173',toMask:'128',vae:'106',noise:'107',output:'17'};
function size(w,h){if(!Number.isFinite(w*h)||w<=0||h<=0)throw Error('이미지 크기를 확인하세요.');const scale=Math.sqrt(400000/(w*h));return {width:Math.max(8,Math.round(w*scale/8)*8),height:Math.max(8,Math.round(h*scale/8)*8)};}
function detect(graph){const entries=Object.entries(graph),find=(type,n=0)=>entries.filter(([,v])=>v.class_type===type)[n]?.[0]||'';const cropSource=entries.find(([,v])=>v.class_type==='ImageCropV2')?.[1]?.inputs?.image?.[0];const images=entries.filter(([,v])=>v.class_type==='LoadImage'),texts=entries.filter(([,v])=>v.class_type==='CLIPTextEncode');return {image:cropSource||images[0]?.[0]||'',mask:images.find(([id])=>id!==(cropSource||images[0]?.[0]))?.[0]||'__ip_mask',positive:texts.find(([,v])=>/positive|포지티브/i.test(v._meta?.title||''))?.[0]||texts.find(([,v])=>!/negative|네거티브/i.test(v._meta?.title||''))?.[0]||'',negative:texts.find(([,v])=>/negative|네거티브/i.test(v._meta?.title||''))?.[0]||texts[1]?.[0]||'',sampler:find('KSampler'),lllite:find('AnimaLLLiteApply'),grow:find('GrowMask'),resizeImage:find('ResizeImageMaskNode'),resizeMask:find('ResizeImageMaskNode',1),toMask:find('ImageToMask'),vae:find('VAEEncode'),noise:find('SetLatentNoiseMask'),output:find('SaveImage')};}
function build(template,files,settings){const graph=JSON.parse(JSON.stringify(template)),b={...defaults,...settings.bindings},{strength,start,end,denoise}=settings,expand=Number(settings.expand||0);if(!Number.isFinite(strength)||strength<0||strength>10||![start,end,denoise].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||start>end||!Number.isInteger(expand)||Math.abs(expand)>128)throw Error('인페인트 설정값 범위를 확인하세요.');for(const role of ['image','positive','negative','sampler','output'])if(!graph[b[role]]?.inputs)throw Error(role+' 노드를 연결하세요.');if(b.image===b.mask||b.positive===b.negative)throw Error('이미지/마스크 및 두 프롬프트 노드는 각각 별도로 연결하세요.');if(graph[b.image].class_type!=='LoadImage'||graph[b.output].class_type!=='SaveImage')throw Error('원본은 LoadImage, 출력은 SaveImage 노드를 선택하세요.');graph[b.image].inputs.image=files.image;if(!b.mask)throw Error('마스크 노드를 연결하세요.');graph[b.mask]??={class_type:'LoadImage',inputs:{}};if(graph[b.mask].class_type!=='LoadImage')throw Error('마스크는 별도의 LoadImage 노드를 선택하세요.');graph[b.mask].inputs.image=files.mask;
if(Object.values(graph).some(n=>n.class_type==='PrimitiveBoundingBox')){
 for(const node of Object.values(graph)){
  if(node.class_type==='AnimaLLLiteApply')Object.assign(node.inputs,{strength,start_percent:start,end_percent:end});
  if(node.class_type==='GrowMask')Object.assign(node.inputs,{expand,tapered_corners:settings.tapered!==false});
 }
 Object.assign(graph[b.sampler].inputs,{denoise});
 graph[b.positive].inputs.text=String(settings.positive||'');graph[b.negative].inputs.text=String(settings.negative||'');
 applyCrop(graph,settings.crop||null,settings.width||1,settings.height||1);return graph;
}

const at=role=>graph[b[role]]?.inputs;if(at('resizeImage')){at('resizeImage').input=[b.image,0];at('resizeImage')['resize_type.megapixels']=.4;}if(at('resizeMask')){at('resizeMask').input=[b.mask,0];at('resizeMask')['resize_type.megapixels']=.4;}let maskLink;if(at('toMask')){at('toMask').image=[b.resizeMask&&at('resizeMask')?b.resizeMask:b.mask,0];maskLink=[b.toMask,0];}else{let id='__ip_toMask';if(graph[id])throw Error('예약된 노드 ID입니다.');graph[id]={class_type:'ImageToMask',inputs:{channel:'red',image:[b.mask,0]}};maskLink=[id,0];}
if(at('grow'))Object.assign(at('grow'),{mask:maskLink,expand,tapered_corners:settings.tapered!==false});else if(expand)throw Error('마스크 확장을 사용할 GrowMask 노드를 연결하세요.');if(at('vae')&&at('resizeImage'))at('vae').pixels=[b.resizeImage,0];if(at('noise'))at('noise').mask=maskLink;
if(at('lllite'))Object.assign(at('lllite'),{strength,start_percent:start,end_percent:end,image:[at('resizeImage')?b.resizeImage:b.image,0],mask:at('grow')?[b.grow,0]:maskLink});Object.assign(at('sampler'),{denoise,seed:Math.floor(Math.random()*281474976710656)});at('positive').text=String(settings.positive||'');at('negative').text=String(settings.negative||'');return graph;}

const CROP_STEP=8;
const MIN_AUTO_CROP=512;
function cropAxis(anchor,length,limit){
 const maxSize=Math.floor(limit/CROP_STEP)*CROP_STEP;
 const snapped=Math.ceil(Math.round(Math.abs(length))/CROP_STEP)*CROP_STEP;
 const size=Math.max(CROP_STEP,Math.min(maxSize,snapped));
 const start=Math.round(anchor)-(length<0?size:0);
 return [Math.max(0,Math.min(limit-size,start)),size];
}
function cropRect(rect,w,h){
 if(!rect||w<CROP_STEP||h<CROP_STEP)return null;
 const [x,width]=cropAxis(rect.x,rect.width,w),[y,height]=cropAxis(rect.y,rect.height,h);
 if(![x,y,width,height].every(Number.isFinite))throw Error('크롭 영역 좌표를 확인하세요.');
 return {x,y,width,height};
}
function autoCrop(bounds,w,h){
 if(!bounds||w<CROP_STEP||h<CROP_STEP)return null;
 const {left,top,right,bottom}=bounds,maskWidth=right-left,maskHeight=bottom-top;
 if(maskWidth<=0||maskHeight<=0)return null;
 const scale=Math.sqrt(2.5);
 const pad=(length,limit)=>Math.min(Math.floor(limit/CROP_STEP),Math.ceil(length*scale/CROP_STEP))*CROP_STEP;
 const paddedWidth=pad(maskWidth,w),paddedHeight=pad(maskHeight,h);
 // Classify the mask before expanding either axis to the minimum crop size.
 if(paddedWidth<maskWidth||paddedHeight<maskHeight||paddedWidth*paddedHeight>w*h/3)return null;
 const minSize=(length,limit)=>Math.max(length,Math.min(MIN_AUTO_CROP,Math.floor(limit/CROP_STEP)*CROP_STEP));
 const width=minSize(paddedWidth,w),height=minSize(paddedHeight,h);
 return cropRect({x:(left+right-width)/2,y:(top+bottom-height)/2,width,height},w,h);
}
const cropFields={cropX:'x',cropY:'y',cropWidth:'width',cropHeight:'height'};
function cropConnections(graph){
 const flags=new Set(),bindings={};
 for(const node of Object.values(graph)){
  if(node.class_type!=='ComfySwitchNode')continue;
  const flag=graph[node.inputs.switch?.[0]],crop=graph[node.inputs.on_true?.[0]];
  if(flag?.class_type!=='PrimitiveBoolean'||crop?.class_type!=='ImageCropV2')continue;
  flags.add(flag);
  const box=graph[crop.inputs.crop_region?.[0]];
  if(box?.class_type!=='PrimitiveBoundingBox')continue;
  for(const [role,key] of Object.entries(cropFields)){
   const id=box.inputs[key]?.[0];
   if(graph[id]?.class_type==='PrimitiveInt')bindings[role]=[{node:String(id),input:'value'}];
  }
 }
 return {flags,bindings};
}
function applyCrop(graph,rect,w,h,configured){
 const {flags,bindings}=cropConnections(graph),r=cropRect(rect,w,h);
 if(r&&!flags.size)throw Error('이 워크플로에 crop active 스위치와 ImageCropV2를 연결하세요.');
 if(r){
  const assignments=Object.entries(cropFields).map(([role,key])=>{
   const binding=(configured||bindings)[role]?.[0],node=graph[binding?.node];
   if(node?.class_type!=='PrimitiveInt'||binding.input!=='value')throw Error('인페인트 고급 설정 → 노드 연결에서 '+({x:'position_x',y:'position_y'}[key]||key)+' INT 노드를 지정하세요.');
   return [node,r[key]];
  });
  for(const [node,value]of assignments)node.inputs.value=value;
 }
 for(const flag of flags)flag.inputs.value=!!r;
 return r;
}
function disableAutoScaling(graph,imageNode,maskNode,width,height){
 const inputs=new Set([String(imageNode),String(maskNode)]);
 const resizes=new Map(Object.entries(graph).filter(([,node])=>node.class_type==='ResizeImageMaskNode'&&
  node.inputs.resize_type==='scale total pixels'&&Number(node.inputs['resize_type.megapixels'])===0.4&&
  Array.isArray(node.inputs.input)&&node.inputs.input[1]===0&&inputs.has(String(node.inputs.input[0])))
  .map(([id,node])=>[id,node.inputs.input]));
 if(!resizes.size)return;
 const restore=Object.values(graph).find(node=>{
  if(node.class_type!=='ImageScale'||node.inputs.crop!=='disabled'||graph[node.inputs.image?.[0]]?.class_type!=='VAEDecode')return false;
  const {width:w,height:h}=node.inputs, sizeNode=Array.isArray(w)&&graph[w[0]];
  return sizeNode?.class_type==='GetImageSize'&&String(sizeNode.inputs.image?.[0])===String(imageNode)&&
   w[1]===0&&Array.isArray(h)&&h[0]===w[0]&&h[1]===1;
 });
 const paddedWidth=Math.ceil(width/CROP_STEP)*CROP_STEP,paddedHeight=Math.ceil(height/CROP_STEP)*CROP_STEP;
 const bothInputs=[...inputs].every(id=>[...resizes.values()].some(ref=>String(ref[0])===id));
 // Keep the source pixels and mask aligned when the VAE needs dimensions divisible by eight.
 if(restore&&bothInputs&&(paddedWidth!==width||paddedHeight!==height)){
  let id='__ip_native_canvas';
  while(Object.hasOwn(graph,id))id+='_';
  graph[id]={class_type:'EmptyImage',inputs:{width:paddedWidth,height:paddedHeight,batch_size:1,color:0}};
  for(const [resize,source]of resizes)Object.assign(graph[resize],{class_type:'ImageCompositeMasked',
   inputs:{destination:[id,0],source,x:0,y:0,resize_source:false}});
 }else{
  for(const node of Object.values(graph))for(const [name,ref]of Object.entries(node.inputs)){
   if(Array.isArray(ref)&&ref[1]===0&&resizes.has(String(ref[0])))node.inputs[name]=resizes.get(String(ref[0]));
  }
  for(const id of resizes.keys())delete graph[id];
 }
 if(restore)Object.assign(restore,{class_type:'ImageCrop',inputs:{image:restore.inputs.image,width,height,x:0,y:0}});
}
function orientationAxes({rotate=false,flip=false}={}){
 return {x:rotate!==flip,y:rotate};
}
function orientRect(rect,w,h,orientation){
 if(!rect)return null;
 const axes=orientationAxes(orientation);
 return {...rect,x:axes.x?w-rect.x-rect.width:rect.x,y:axes.y?h-rect.y-rect.height:rect.y};
}
function restoreOutputOrientation(graph,{rotate,flip},bindings=[]){
 if(!rotate&&!flip)return;
 const selected=new Set(bindings.map(binding=>String(binding.node)));
 const restored=new Map();
 const targets=Object.entries(graph).filter(([id,node])=>['SaveImage','PreviewImage'].includes(node.class_type)||selected.has(id));
 if(!targets.length)throw Error('방향을 복원할 이미지 출력 노드를 연결하세요.');
 let serial=0;
 for(const [,node]of targets){
  const field=['images','image'].find(name=>Array.isArray(node.inputs[name]));
  if(!field)throw Error('방향 복원에는 이미지 입력이 연결된 출력 노드가 필요합니다.');
  const image=node.inputs[field],key=JSON.stringify(image);
  if(!restored.has(key)){
   let input=image;
   const add=(class_type,settings)=>{
    let id;
    do{id='__ip_orientation_'+(++serial);}while(Object.hasOwn(graph,id));
    graph[id]={class_type,inputs:{image:input,...settings}};
    input=[id,0];
   };
   if(flip)add('ImageFlip',{flip_method:'y-axis: horizontally'});
   if(rotate)add('ImageRotate',{rotation:'180 degrees'});
   restored.set(key,input);
  }
  node.inputs[field]=restored.get(key);
 }
}
const api={size,build,defaults,detect,CROP_STEP,cropRect,autoCrop,applyCrop,cropConnections,disableAutoScaling,orientationAxes,orientRect,restoreOutputOrientation};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TaggerInpaintModel=api;
})(typeof window!=='undefined'?window:globalThis);
