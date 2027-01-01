(()=>{
'use strict';
const known={
 VAELoader:['vae_name'],UNETLoader:['unet_name','weight_dtype'],UnetLoaderGGUF:['unet_name'],UnetLoaderGGUFAdvanced:['unet_name','dequant_dtype','patch_dtype','patch_on_device'],
 CLIPLoader:['clip_name','type','device'],CLIPLoaderGGUF:['clip_name','type'],DualCLIPLoader:['clip_name1','clip_name2','type','device'],DualCLIPLoaderGGUF:['clip_name1','clip_name2','type'],
 CheckpointLoaderSimple:['ckpt_name'],CLIPSetLastLayer:['stop_at_clip_layer'],ModelSamplingDiscrete:['sampling','zsnr'],
 CLIPTextEncode:['text'],'Text Multiline':['text'],RegexExtract:['string','regex_pattern','mode','case_insensitive','multiline','dotall','group_index'],
 KSampler:['seed','steps','cfg','sampler_name','scheduler','denoise'],KSamplerAdvanced:['add_noise','noise_seed','steps','cfg','sampler_name','scheduler','start_at_step','end_at_step','return_with_leftover_noise'],
 EmptyLatentImage:['width','height','batch_size'],EmptySD3LatentImage:['width','height','batch_size'],SaveImage:['filename_prefix'],PreviewImage:[],
 LoraLoaderModelOnly:['lora_name','strength_model'],LoraLoader:['lora_name','strength_model','strength_clip'],LoadImage:['image'],LoadImageMask:['image','channel'],
 ImageScale:['upscale_method','width','height','crop'],ImageScaleBy:['upscale_method','scale_by'],LatentUpscaleBy:['upscale_method','scale_by'],VAEEncode:[],VAEDecode:[],VAEEncodeForInpaint:['grow_mask_by'],
 ControlNetLoader:['control_net_name'],ControlNetApplyAdvanced:['strength','start_percent','end_percent'],SetLatentNoiseMask:[]
};
const clone=value=>JSON.parse(JSON.stringify(value));
const isRef=value=>Array.isArray(value)&&value.length===2&&(typeof value[0]==='string'||typeof value[0]==='number')&&Number.isInteger(value[1]);
function checkGraph(graph){
 if(!graph||typeof graph!=='object'||Array.isArray(graph)||!Object.keys(graph).length)throw Error('실행할 노드가 없습니다.');
 for(const [id,node]of Object.entries(graph)){
  if(!node?.class_type||!node.inputs||typeof node.inputs!=='object'||Array.isArray(node.inputs))throw Error(`#${id}: class_type / inputs가 없는 실행용 노드입니다.`);
  for(const [field,value]of Object.entries(node.inputs))if(isRef(value)&&!graph[String(value[0])])throw Error(`#${id} · ${field}: 연결 대상 #${value[0]}가 없습니다.`);
 }
 return graph;
}
function widgetNames(node,info){
 if(info?.input){
  const order=info.input_order||{};const names=[];
  for(const section of ['required','optional'])for(const key of order[section]||Object.keys(info.input[section]||{})){
   const entry=info.input[section]?.[key];if(!Array.isArray(entry))continue;
   const [type,options={}] = entry;const converted=node.inputs?.some(input=>input.name===key&&input.widget);
   if((Array.isArray(type)||['INT','FLOAT','STRING','BOOLEAN','COMBO'].includes(type))&&(!options.forceInput||converted))names.push(key);
  }
  return names;
 }
 if(Object.hasOwn(known,node.type))return known[node.type];
 throw Error(`#${node.id} ${node.type}: 노드 정의가 필요합니다. ComfyUI 연결 후 다시 불러오거나 실행용 API JSON을 사용하세요.`);
}
function convert(source,definitions={}){
 if(['image-tagger-workflow-profile','image-tagger-workflow-profile-v1'].includes(source?.format)){
  const profile=clone(source.profile);checkGraph(profile.graph);return {graph:profile.graph,ui:profile.ui||null,seedModes:profile.seedModes||{},profile};
 }
 if(source?.prompt&&typeof source.prompt==='object'&&!source.nodes)source=source.prompt;
 if(!Array.isArray(source?.nodes)){const graph=checkGraph(clone(source));return {graph,ui:null,seedModes:{}};}
 const nodes=new Map(source.nodes.map(node=>[String(node.id),node]));const links=new Map((source.links||[]).map(link=>Array.isArray(link)?[String(link[0]),{origin_id:link[1],origin_slot:link[2],target_id:link[3],target_slot:link[4]}]:[String(link.id),link]));
 const graph={},seedModes={};
 function resolve(linkId,trail=new Set()){
  const link=links.get(String(linkId));if(!link)throw Error(`연결 #${linkId}를 찾지 못했습니다.`);
  const id=String(link.origin_id),node=nodes.get(id);if(!node)throw Error(`연결 대상 노드 #${id}가 없습니다.`);
  if(trail.has(id))throw Error(`#${id}: 순환 연결을 확인하세요.`);trail.add(id);
  if(node.type==='PrimitiveNode'){
   const values=node.widgets_values;if(!Array.isArray(values)||!values.length)throw Error(`#${id}: Primitive 값이 비어 있습니다.`);
   return clone(values[0]);
  }
  if(node.type==='Reroute'||node.mode===4){
   const connected=(node.inputs||[]).filter(input=>input.link!=null);const targetType=node.outputs?.[link.origin_slot]?.type;
   const matching=connected.filter(input=>input.type===targetType);
   const selected=matching.length===1?matching[0]:connected.length===1?connected[0]:null;
   if(!selected)throw Error(`#${id}: 우회 연결을 자동으로 결정할 수 없습니다. API 형식으로 내보내 주세요.`);
   return resolve(selected.link,trail);
  }
  if(node.mode===2)throw Error(`#${id}: 비활성 노드가 실행 경로에 연결돼 있습니다.`);
  return [id,Number(link.origin_slot)||0];
 }
 for(const node of source.nodes){
  const id=String(node.id);if(['Note','MarkdownNote','PrimitiveNode','Reroute'].includes(node.type)||[2,4].includes(node.mode))continue;
  if(node.subgraph||String(node.type).startsWith('workflow/'))throw Error(`#${id}: 서브그래프는 API 형식으로 내보내 주세요.`);
  const fields=widgetNames(node,definitions[node.type]),inputs={},values=node.widgets_values||[];let index=0;
  if(Array.isArray(values)){
   for(const name of fields){
    if(index>=values.length){const entry=definitions[node.type]?.input?.required?.[name]||definitions[node.type]?.input?.optional?.[name];if(entry?.[1]&&Object.hasOwn(entry[1],'default'))inputs[name]=clone(entry[1].default);continue;}
    inputs[name]=clone(values[index++]);
    if(['seed','noise_seed'].includes(name)&&['fixed','randomize','increment','decrement'].includes(values[index]))seedModes[id+':'+name]=values[index++];
   }
   if(index!==values.length)throw Error(`#${id} ${node.type}: 저장값 ${values.length}개와 입력 정의가 맞지 않습니다. API JSON으로 가져오세요.`);
  }else if(values&&typeof values==='object')Object.assign(inputs,clone(values));
  if(node.widgets_values_named)Object.assign(inputs,clone(node.widgets_values_named));
  for(const input of node.inputs||[])if(input.link!=null){inputs[input.name]=resolve(input.link);const origin=nodes.get(String(links.get(String(input.link))?.origin_id));if(['seed','noise_seed'].includes(input.name)&&origin?.type==='PrimitiveNode'&&['fixed','randomize','increment','decrement'].includes(origin.widgets_values?.[1]))seedModes[id+':'+input.name]=origin.widgets_values[1];}
  graph[id]={class_type:node.type,inputs,_meta:{title:node.title||definitions[node.type]?.display_name||node.type}};
 }
 return {graph:checkGraph(graph),ui:clone(source),seedModes};
}
window.__workflowCodec={convert,checkGraph,known,isRef,clone};
})();
