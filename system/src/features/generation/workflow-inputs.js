/* Input contracts shared by the editors and workflow compiler. */
(()=>{'use strict';
const clone=x=>JSON.parse(JSON.stringify(x)),marker='\n\n[MOSS 영역]\n';

const specialRoles={refAdapter:['SnapRefSimple','SnapRef v3'],boundingBoxes:['CreateBoundingBoxes','바운딩 박스']};
function detectKind(p){const nodes=Object.values(p?.graph||{});if(nodes.some(n=>/^MOSS/i.test(n.class_type)||n.inputs?.type==='moss_image'))return 'moss';return nodes.some(n=>n.class_type==='SnapRefSimple')?'ref':'';}
function kind(p){return ['normal','ref','moss'].includes(p?.modelType)?(p.modelType==='normal'?'':p.modelType):detectKind(p);}
function node(p,type){if(type==='MOSSImageLayoutPrompt'&&kind(p)==='moss'&&Object.hasOwn(p.bindings||{},'positive')){const id=p.bindings.positive?.[0]?.node,n=p.graph?.[id];return n?.class_type===type?[String(id),n]:undefined;}const role=Object.keys(specialRoles).find(key=>specialRoles[key][0]===type);if(role&&Object.hasOwn(p.bindings||{},role)){const id=p.bindings[role]?.[0]?.node,n=p.graph?.[id];return n?.class_type===type?[String(id),n]:undefined;}return Object.entries(p.graph||{}).find(([,n])=>n.class_type===type);}

function depends(p,start,target,seen=new Set()){start=String(start);if(start===String(target))return true;if(seen.has(start))return false;seen.add(start);return Object.values(p.graph?.[start]?.inputs||{}).some(v=>Array.isArray(v)&&v.length===2&&Number.isInteger(v[1])&&depends(p,v[0],target,seen));}

function requiredRoles(p){return ['positive','negative','sampler',...(kind(p)==='ref'?['refAdapter']:kind(p)==='moss'?['boundingBoxes']:[])];}
function validSpecialBinding(p,role){const b=p.bindings?.[role]?.[0],n=p.graph?.[b?.node];return !!n&&n.class_type===specialRoles[role]?.[0];}
function upstream(p,start,type,seen=new Set()){if(!start||seen.has(String(start)))return;seen.add(String(start));const n=p.graph?.[start];if(!n)return;if(n.class_type===type)return [String(start),n];for(const v of Object.values(n.inputs||{}))if(Array.isArray(v)&&v.length===2&&Number.isInteger(v[1])){const found=upstream(p,v[0],type,seen);if(found)return found;}}

// Simplify only shipped profiles; imported/custom workflows retain every node.
function cleanupBuiltin(p){
 if(!p.builtin||!['example-anima-int8-turbo','moss-layout'].includes(p.id))return false;
 const before=JSON.stringify(p),g=p.graph||{},ref=v=>Array.isArray(v)&&v.length===2&&typeof v[0]==='string'&&Number.isInteger(v[1]);
 const bypass=(id,type,input)=>{const n=g[id];if(n?.class_type!==type||!Object.hasOwn(n.inputs,input))return;const value=n.inputs[input];for(const target of Object.values(g))for(const [key,v]of Object.entries(target.inputs||{}))if(ref(v)&&v[0]===id&&v[1]===0)target.inputs[key]=clone(value);};
 if(p.id==='example-anima-int8-turbo'&&g['4']?.class_type==='CLIPTextEncode'&&g['12']?.class_type==='RegexExtract'&&g['11']?.class_type==='Text Multiline'&&JSON.stringify(g['4'].inputs.text)==='["12",0]'&&JSON.stringify(g['12'].inputs.string)==='["11",0]')g['4'].inputs.text=String(g['11'].inputs.text||'');
 if(p.id==='moss-layout'){
  if(p.name==='MOSS Layout'||p.name==='MOSS Yume 0.1')p.name='MOSS';
  for(const [id,type,input]of [['37','PreviewAny','source'],['18:17','PrimitiveStringMultiline','value'],['18:13','PreviewAny','source']])bypass(id,type,input);
  for(const id of ['18:16','18:32']){const n=g[id];if(n?.class_type==='ComfySwitchNode'&&typeof n.inputs.switch==='boolean')bypass(id,'ComfySwitchNode',n.inputs.switch?'on_true':'on_false');}
 }
 const needed=new Set(),visit=id=>{if(needed.has(id)||!g[id])return;needed.add(id);for(const v of Object.values(g[id].inputs||{}))if(ref(v))visit(v[0]);};
 for(const [id,n]of Object.entries(g))if(n.class_type==='SaveImage')visit(id);
 for(const list of Object.values(p.bindings||{}))for(const b of list)visit(String(b.node));
 if(needed.size)for(const id of Object.keys(g))if(!needed.has(id))delete g[id];
 for(const [key,option]of Object.entries(p.options||{}))if(option.node&&!g[option.node])delete p.options[key];
 if(p.ui?.nodes){
  p.ui.nodes=p.ui.nodes.filter(n=>g[String(n.id)]);
  const links=(p.ui.links||[]).filter(link=>g[String(link[1])]&&g[String(link[3])]);
  const ids=new Set(links.map(link=>link[0]));p.ui.links=links;
  for(const n of p.ui.nodes){for(const input of n.inputs||[])if(input.link!=null&&!ids.has(input.link))input.link=null;for(const output of n.outputs||[])if(output.links)output.links=output.links.filter(id=>ids.has(id));
   if(String(n.id)==='4'&&typeof g['4']?.inputs.text==='string'){n.widgets_values=[g['4'].inputs.text];n.widgets_values_named={...n.widgets_values_named,text:g['4'].inputs.text};}
  }
 }
 return before!==JSON.stringify(p);
}


function syncMossDimensions(p,graph,size){
 const width=Math.max(64,Math.round((Number(size.width)||1024)/16)*16),height=Math.max(64,Math.round((Number(size.height)||1024)/16)*16);
 const targets=new Set([node(p,'MOSSImageLayoutPrompt')?.[0],node(p,'CreateBoundingBoxes')?.[0],p.bindings?.width?.[0]?.node,p.bindings?.height?.[0]?.node].filter(Boolean));
 for(const id of targets)if(graph[id]&&(/^Empty.*Latent/.test(graph[id].class_type)||['MOSSImageLayoutPrompt','CreateBoundingBoxes'].includes(graph[id].class_type)))Object.assign(graph[id].inputs,{width,height});
 for(const [id,n]of Object.entries(graph))if(n.class_type==='ResolutionSelector'&&!Object.values(graph).some(target=>Object.values(target.inputs||{}).some(v=>Array.isArray(v)&&v.length===2&&Number.isInteger(v[1])&&String(v[0])===id)))delete graph[id];
 return {width,height};
}
function normalizeMossResolution(p){
 const latent=upstream(p,p.bindings.sampler?.[0]?.node,'EmptyFlux2LatentImage')||Object.entries(p.graph).find(([,n])=>/^Empty.*Latent/.test(n.class_type));if(!latent)return;
 for(const key of ['width','height']){if(typeof latent[1].inputs[key]!=='number')latent[1].inputs[key]=Number(p.run?.[key])||1024;if(!p.bindings[key]?.length)p.bindings[key]=[{node:latent[0],input:key}];}
 const get=key=>{const b=p.bindings[key]?.[0];return Number(p.graph[b?.node]?.inputs[b?.input])||Number(latent[1].inputs[key])||1024;};
 syncMossDimensions(p,p.graph,{width:get('width'),height:get('height')});delete p.resolution;
}

function normalize(p){
 cleanupBuiltin(p);

 p.bindings=p.bindings||{};if(!['normal','ref','moss'].includes(p.modelType))p.modelType=detectKind(p)||'normal';
 if(kind(p)==='ref'){
  if(!Object.hasOwn(p.bindings,'refAdapter')){const sampler=p.bindings.sampler?.[0]?.node,entry=upstream(p,sampler,'SnapRefSimple')||Object.entries(p.graph).find(([,n])=>n.class_type==='SnapRefSimple');p.bindings.refAdapter=entry?[{node:entry[0],input:''}]:[];}
  delete p.bindings.referenceImage;
 }

 if(kind(p)==='moss'){
  if(p.mossBindingRevision!==1){
   const positive=p.bindings.positive?.[0],legacy=p.bindings.mossLayout?.[0],sampler=p.bindings.sampler?.[0]?.node;
   const id=p.graph[positive?.node]?.class_type==='MOSSImageLayoutPrompt'?positive.node:p.graph[legacy?.node]?.class_type==='MOSSImageLayoutPrompt'?legacy.node:(upstream(p,sampler,'MOSSImageLayoutPrompt')||Object.entries(p.graph).find(([,n])=>n.class_type==='MOSSImageLayoutPrompt'))?.[0];
   p.bindings.positive=id?[{node:String(id),input:'prompt'}]:[];p.mossBindingRevision=1;
  }
  delete p.bindings.mossLayout;
  if(!Object.hasOwn(p.bindings,'boundingBoxes')){const layout=node(p,'MOSSImageLayoutPrompt'),box=upstream(p,layout?.[1].inputs.element?.[0],'CreateBoundingBoxes');p.bindings.boundingBoxes=box?[{node:box[0],input:''}]:[];}
 }









 if(kind(p)!=='moss')return;
 normalizeMossResolution(p);
 // Regions are compiled from the editor rather than the generic scalar mapper.
 delete p.bindings.scene;delete p.bindings.regions;
}
const refModes=['Character & Style','Character','Style','Mix'];
function refSettings(p){
 const base=node(p,'SnapRefSimple')?.[1].inputs||{}, saved=p.run?.refAdapter||{};
 const {mode='Character',strength=1,strength_2=1,fidelity=1,two_characters=false,mix_roles='char,style'}={...base,...saved};
 const roles=String(mix_roles).split(',');
 const canonical=refModes.find(item=>item.toLowerCase()===String(mode).toLowerCase())||(/character.*style/i.test(mode)?refModes[0]:mode);
 return {mode:canonical,strength,strength_2,fidelity,two_characters,mix_roles:Array.from({length:8},(_,i)=>roles[i]==='char'?'char':'style').join(',')};
}
function regionContent(r){
 let text=String(r.text||''),tags=[];
 for(const line of String(r.tags||'').split(/\r?\n/)){const m=line.match(/^\s*text\s*:\s?(.*)$/i);if(m)text=m[1];else if(line.trim())tags.push(line.trim());}
 return {text,description:tags.join(', '),type:text?'text':'obj'};
}
function preview(input){return (input?.regions||[]).map((r,i)=>{const c=regionContent(r);return '['+(i+1)+'] '+[c.description,c.text?'text: '+c.text:''].filter(Boolean).join(', ');}).join('\n');}
function validate(p,execution=true){const type=kind(p);if(execution)for(const role of requiredRoles(p).filter(role=>specialRoles[role]))if(!validSpecialBinding(p,role))throw Error('고급 설정의 노드 연결에서 '+specialRoles[role][1]+'를 지정하세요.');

 if(execution&&type==='ref'){const sampler=p.graph[p.bindings.sampler?.[0]?.node],adapter=p.bindings.refAdapter[0].node;if(sampler&&!depends(p,sampler.inputs.model?.[0],adapter))throw Error('선택한 REF adapter가 KSampler의 모델 경로에 연결되어 있지 않습니다.');}
if(type==='ref'){const r=refSettings(p);if(!refModes.includes(r.mode)||![r.strength,r.strength_2,r.fidelity].every(v=>Number.isFinite(v)&&v>=0))throw Error('SnapRef 설정값을 확인하세요.');}
 if(execution&&type==='moss'){const positive=p.bindings.positive?.[0],layout=positive?.node,sampler=p.graph[p.bindings.sampler?.[0]?.node];if(p.graph[layout]?.class_type!=='MOSSImageLayoutPrompt'||positive.input!=='prompt')throw Error('고급 설정의 MOSS 레이아웃에서 MOSSImageLayoutPrompt의 prompt를 지정하세요.');if(sampler&&!depends(p,sampler.inputs.positive?.[0],layout))throw Error('선택한 MOSS 레이아웃이 KSampler의 포지티브 경로에 연결되어 있지 않습니다.');}
 if(type==='moss'){for(const r of p.specialInput?.regions||[]){if(![r.x,r.y,r.width,r.height].every(Number.isFinite)||r.x<0||r.y<0||r.width<=0||r.height<=0||r.x+r.width>1.000001||r.y+r.height>1.000001)throw Error('영역 좌표가 캔버스를 벗어났습니다.');}}
}
function apply(p,graph,positive,size){
 const type=kind(p),input=p.specialInput||{};validate(p);
 if(type==='ref'){
  const target=graph[node(p,'SnapRefSimple')[0]].inputs, settings=refSettings(p);
  if(!input.reference?.token)throw Error('1번 레퍼런스를 선택하세요.');
  if(settings.two_characters&&!input.reference2?.token)throw Error('투 캐릭터 모드에는 2번 레퍼런스가 필요합니다.');
  Object.assign(target,settings,{reference:'tagger_reference/'+input.reference.token+'.png',reference_2:input.reference2?.token?'tagger_reference/'+input.reference2.token+'.png':'none'});
  for(let i=3;i<=8;i++)target['reference_'+i]='none';
 }
 if(type==='moss'){
  const [layoutId]=node(p,'MOSSImageLayoutPrompt'),[boxId]=node(p,'CreateBoundingBoxes');
  const {width,height}=syncMossDimensions(p,graph,size);
  const boxes=(input.regions||[]).map(r=>{const c=regionContent(r);const x=Math.min(width-1,Math.max(0,Math.round(r.x*width))),y=Math.min(height-1,Math.max(0,Math.round(r.y*height)));return {x,y,width:Math.max(1,Math.min(width-x,Math.round(r.width*width))),height:Math.max(1,Math.min(height-y,Math.round(r.height*height))),metadata:{type:c.type,text:c.text,desc:c.description,palette:[]}};});
  graph[boxId].inputs.editor_state={__value__:boxes};graph[boxId].inputs.last_incoming={__value__:[]};delete graph[boxId].inputs.bboxes;
  graph[layoutId].inputs.prompt=String(positive||'').split(marker)[0];graph[layoutId].inputs.element=[boxId,2];
  graph[layoutId].inputs.character_boxes=(input.regions||[]).flatMap((r,i)=>r.character&&regionContent(r).type!=='text'?[String(i+1)]:[]).join(', ');
 }
 return graph;
}
window.TaggerWorkflowInputs={syncMossDimensions,specialRoles,requiredRoles,validSpecialBinding,detectKind,cleanupBuiltin,kind,node,normalize,refSettings,regionContent,preview,marker,validate,apply,clone};
})();