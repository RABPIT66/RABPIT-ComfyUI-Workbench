
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),codec=window.__workflowCodec,clone=codec.clone,storeKey='tagger.workflow';
// Keep the accepted count separate from the configured starting seed and imported graph.
const incrementStoreKey='tagger.workflow-increment';
const increments=new Map();
try{
 const saved=JSON.parse(TaggerStore.getItem(incrementStoreKey)||'{}');
 for(const [key,row]of Object.entries(saved))if(typeof row?.signature==='string'&&Number.isSafeInteger(row.count)&&row.count>=0)increments.set(key,row);
}catch{}
let workspace='pose',poseState=null;const workspaceKey=()=>workspace==='inpaint'?'tagger.inpaint.workflowInpaintState':storeKey;
const roles=[['positive','포지티브 프롬프트','선택한 태그 텍스트'],['negative','네거티브 프롬프트','템플릿 기본값 + 현재 네거티브'],['output','이미지 저장 경로','ComfyUI output 폴더 기준 경로 / 파일명 접두어'],['width','이미지 너비','생성 이미지의 가로 크기'],['height','이미지 높이','생성 이미지의 세로 크기'],['sampler','KSampler','노드를 고르면 cfg · step · seed를 조정할 수 있습니다']];
roles.push(['refAdapter','REF adapter','레퍼런스 어댑터 설정'],['boundingBoxes','바운딩 박스','영역별 태그와 텍스트']);
roles.push(['image','원본 이미지','LoadImage 입력'],['mask','마스크 이미지','별도 LoadImage 입력']);
const cropRoles=[['cropX','position_x','원본 기준 왼쪽 좌표'],['cropY','position_y','원본 기준 위쪽 좌표'],['cropWidth','width','크롭 영역의 가로 픽셀 수'],['cropHeight','height','크롭 영역의 세로 픽셀 수']];
roles.push(...cropRoles);
const isCropRole=role=>cropRoles.some(([key])=>key===role);
const showRole=role=>Object.hasOwn(window.TaggerWorkflowInputs.specialRoles,role)?workspace!=='inpaint'&&(window.TaggerWorkflowInputs.kind(current())==='ref'?['refAdapter'].includes(role):window.TaggerWorkflowInputs.kind(current())==='moss'?['boundingBoxes'].includes(role):false):workspace==='inpaint'?!['width','height'].includes(role):!['image','mask'].includes(role)&&!isCropRole(role);

function example(){return window.TaggerWorkflowCatalog.profile('example-anima-int8-turbo');}
const defaultNegative="worst quality, low quality, score_1, score_2, score_3, artist name, watermark, signature, username, lowres, jpeg artifacts, bad anatomy, bad proportions, extra heads, extra arms, extra legs, malformed limbs, disconnected limbs, bad hands, extra fingers, missing fingers, fused fingers, poorly drawn face";
let builtinSeedMigration=false;
function ensureBuiltins(){
 const allowedBuiltins=new Set(['example-anima-int8-turbo','anima-ref','moss-layout']);
 const profileCount=state.profiles.length;state.profiles=state.profiles.filter(p=>!(p.builtin&&!allowedBuiltins.has(p.id)));if(state.profiles.length!==profileCount)builtinSeedMigration=true;if(!state.profiles.some(p=>p.id===state.active))state.active='example-anima-int8-turbo';
 for(const p of window.TaggerWorkflowCatalog.profiles()){
  p.builtin=true;if(!Object.keys(p.bindings||{}).length)p.bindings=suggest(p.graph);
  const index=state.profiles.findIndex(row=>row.id===p.id);
  if(index<0){state.profiles.push(p);continue;}
  const saved=state.profiles[index];
  if(saved.builtin&&saved.name!==p.name){saved.name=p.name;builtinSeedMigration=true;}
  if(p.id==='anima-ref'&&saved.builtin&&!Object.values(saved.graph||{}).some(n=>n.class_type==='SnapRefSimple')){
   saved.builtinGraphRevision=2;builtinSeedMigration=true;
  }
  if(window.TaggerWorkflowInputs?.cleanupBuiltin(saved))builtinSeedMigration=true;
  if(p.id==='moss-layout'&&saved.builtin){const before=JSON.stringify(saved);window.TaggerWorkflowInputs.normalize(saved);if(before!==JSON.stringify(saved))builtinSeedMigration=true;}
  if(p.id==='moss-layout'&&saved.builtin&&(saved.negativePolicyRevision||0)<(p.negativePolicyRevision||0)){if(saved.graph['18:5']?.inputs)saved.graph['18:5'].inputs.text=p.graph['18:5'].inputs.text;saved.negativePolicyRevision=p.negativePolicyRevision;builtinSeedMigration=true;}
  if(p.id==='moss-layout'&&saved.builtin&&(saved.seedPolicyRevision||0)<(p.seedPolicyRevision||0)){saved.seedModes={...saved.seedModes,'18:7:seed':'randomize'};saved.run={...saved.run,samplerSeedMode:'random'};saved.seedPolicyRevision=p.seedPolicyRevision;saved.revision=(Number(saved.revision)||0)+1;builtinSeedMigration=true;}
  // First package migration retains existing edited builtins. Future explicit
  // graph revisions update their defaults while keeping run/seed overrides.
  if(saved.builtin&&saved.builtinGraphRevision==null){saved.builtinGraphRevision=p.builtinGraphRevision||p.revision||1;continue;}
  if(!p.builtinGraphRevision||!saved.builtin||saved.builtinGraphRevision>=p.builtinGraphRevision)continue;
  const run={...saved.run,...p.run};if(p.id==="anima-ref")delete run.refAdapter;
  if(saved.run?.sizeOverride)Object.assign(run,{sizeOverride:true,width:saved.run.width,height:saved.run.height,scale:saved.run.scale});
  if(saved.run?.pathOverride)Object.assign(run,{pathOverride:true,savePath:saved.run.savePath});
  state.profiles[index]={...p,run,seedModes:{...p.seedModes,...saved.seedModes},revision:Math.max(p.revision,(Number(saved.revision)||0)+1)};
 }
}
let state={version:1,updated:0,active:'example-anima-int8-turbo',profiles:[example()]};
try{const saved=JSON.parse(TaggerStore.getItem(storeKey)||'null');if(saved?.profiles?.length)state=saved;}catch{}
state.profiles=state.profiles.filter(p=>p?.graph&&p?.id);if(!state.profiles.some(p=>p.id==='example-anima-int8-turbo'))state.profiles.unshift(example());if(!state.profiles.some(p=>p.id===state.active))state.active=state.profiles[0].id;
ensureBuiltins();if(builtinSeedMigration)save();
const current=()=>state.profiles.find(p=>p.id===state.active)||state.profiles[0];
function save(){state.updated=Date.now();userSettings[workspace==='inpaint'?'inpaintProfiles':'workflowProfiles']=clone(state);try{TaggerStore.setItem(workspaceKey(),JSON.stringify(state));}catch{message('브라우저 저장 공간이 부족합니다. 프로필 내보내기로 보관하세요.',true);}persistUserSettings();}
let definitions={},definitionAddress='';
async function loadDefinitions(){const base=sanitizeComfyBaseUrl(userSettings.comfyuiAddress);if(definitionAddress===base&&Object.keys(definitions).length)return definitions;const response=await TaggerIO.fetch('/api/comfy/object-info?comfyui_address='+encodeURIComponent(base),{cache:'no-store'});const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'노드 정의를 가져오지 못했습니다. 브리지를 업데이트하고 ComfyUI 연결을 확인하세요.');definitions=data.nodes||{};definitionAddress=base;return definitions;}
function message(text,error=false){const el=$('wfMessage');if(el){el.textContent=text;el.classList.toggle('is-error',error);}}
function title(id,p=current()){const node=p.graph[id];return `#${id} · ${node?._meta?.title||node?.class_type||'없음'} (${node?.class_type||''})`;}
function clipNode(node){return /^CLIPTextEncode/.test(node?.class_type||'');}
function promptFields(node){if(!node)return[];if(clipNode(node)&&Object.hasOwn(node.inputs,'text_g')&&Object.hasOwn(node.inputs,'text_l'))return ['__sdxl_text__'];return Object.keys(node.inputs).filter(key=>(typeof node.inputs[key]==='string'||codec.isRef(node.inputs[key]))&&/text|string|prompt/i.test(key)&&!/regex/i.test(key));}
function samplerNode(node){return !!node&&(Object.hasOwn(node.inputs,'cfg')&&Object.hasOwn(node.inputs,'steps')&&(Object.hasOwn(node.inputs,'seed')||Object.hasOwn(node.inputs,'noise_seed')));}
function boundInputs(binding){return binding.input==='__sdxl_text__'?['text_g','text_l']:[binding.input];}
function fieldLabel(key,role){if(role==='positive'&&window.TaggerWorkflowInputs.kind(current())==='moss')return key+' (MOSS 레이아웃)';const names={text:'텍스트',text_g:'전역 텍스트',text_l:'세부 텍스트',filename_prefix:'파일 저장 경로',width:'이미지 너비',height:'이미지 높이',cfg:'CFG',steps:'스텝 수',seed:'시드',noise_seed:'시드'};if(key==='__sdxl_text__')return 'text_g + text_l ('+(role==='negative'?'네거티브':'포지티브')+' 프롬프트)';if(['positive','negative'].includes(role))return key+' ('+(role==='positive'?'포지티브':'네거티브')+' 프롬프트)';return key+(names[key]?' ('+names[key]+')':'');}
function fields(id,role,p=current()){
 const node=p.graph[id];if(!node)return[];if(window.TaggerWorkflowInputs.specialRoles[role])return node.class_type===window.TaggerWorkflowInputs.specialRoles[role][0]?['']:[];if(role==='positive'&&window.TaggerWorkflowInputs.kind(p)==='moss')return node.class_type==='MOSSImageLayoutPrompt'?['prompt']:[];if(['positive','negative'].includes(role))return promptFields(node);
 if(['image','mask'].includes(role))return node.class_type==='LoadImage'?['image']:[];
 if(isCropRole(role))return node.class_type==='PrimitiveInt'&&Number.isInteger(node.inputs.value)?['value']:[];
 if(role==='sampler')return samplerNode(node)?['']:[];
 return Object.keys(node.inputs).filter(key=>role==='output'?typeof node.inputs[key]==='string'&&/filename|prefix|path|output|folder/i.test(key):typeof node.inputs[key]==='number'||codec.isRef(node.inputs[key])&&/width|height/i.test(key));
}
function suggest(graph){
 const bindings=Object.fromEntries(roles.map(([key])=>[key,[]])),entries=Object.entries(graph),set=(role,id,input)=>{if(id!=null)bindings[role]=[{node:String(id),input}];};
 function upstreamClip(reference,visited=new Set()){
  if(!codec.isRef(reference))return null;const id=String(reference[0]),node=graph[id];if(!node||visited.has(id))return null;visited.add(id);if(clipNode(node)&&promptFields(node).length)return id;
  for(const input of Object.values(node.inputs)){const found=upstreamClip(input,visited);if(found)return found;}return null;
 }
 const samplers=entries.filter(([,node])=>samplerNode(node));
 const clips=entries.filter(([,node])=>clipNode(node)&&promptFields(node).length);
 let positive=samplers.map(([,node])=>upstreamClip(node.inputs.positive)).find(Boolean)||clips.find(([,node])=>/positive|포지티브/i.test(node._meta?.title||''))?.[0]||clips.find(([,node])=>!/negative|네거티브/i.test(node._meta?.title||''))?.[0];
 const textNodes=entries.filter(([,node])=>promptFields(node).length);
 if(!positive)positive=textNodes.find(([,node])=>/positive|포지티브|메인 프롬프트|main prompt/i.test(node._meta?.title||''))?.[0]||textNodes.find(([,node])=>!/negative|네거티브/i.test(node._meta?.title||''))?.[0];
 let negative=samplers.map(([,node])=>upstreamClip(node.inputs.negative)).find(id=>id&&id!==positive)||clips.find(([id,node])=>id!==positive&&/negative|네거티브/i.test(node._meta?.title||''))?.[0]||textNodes.find(([id,node])=>id!==positive&&/negative|네거티브/i.test(node._meta?.title||''))?.[0];
 if(positive)set('positive',positive,promptFields(graph[positive])[0]);if(negative)set('negative',negative,promptFields(graph[negative])[0]);
 for(const role of ['width','height']){const found=entries.find(([,node])=>/Empty.*Latent/.test(node.class_type)&&typeof node.inputs[role]==='number');if(found)set(role,found[0],role);}
 const output=entries.find(([,node])=>node.class_type==='SaveImage');if(output)set('output',output[0],'filename_prefix');if(samplers[0])set('sampler',samplers[0][0],'');
 const result={graph,bindings:{...bindings,scale:[],image:[],mask:[],...(workspace==='inpaint'?window.TaggerInpaintModel?.cropConnections(graph).bindings:{})}};for(const role of ['refAdapter','referenceImage','mossLayout','boundingBoxes'])delete result.bindings[role];window.TaggerWorkflowInputs?.normalize(result);return result.bindings;
}
function initializeSampler(p,reset=false){
 const id=p.bindings.sampler?.[0]?.node,node=p.graph[id],r=p.run;if(!node)return;
 const number=key=>typeof node.inputs[key]==='number'?node.inputs[key]:'';
 if(reset||r.samplerCfg===undefined)r.samplerCfg=number('cfg');if(reset||r.samplerSteps===undefined)r.samplerSteps=number('steps');
 const seedKey=Object.hasOwn(node.inputs,'seed')?'seed':'noise_seed';if(reset||r.samplerSeed===undefined)r.samplerSeed=number(seedKey);
 if(reset||r.samplerSeedMode===undefined)r.samplerSeedMode='template';if(reset||r.samplerOverride===undefined)r.samplerOverride=false;
}
function repairSavedInpaintModelNames(profiles){
 const broken='anima-lllite-inpainting-.safetensors',correct='anima-lllite-inpainting-v2.safetensors';let changed=false;
 for(const p of profiles||[]){
  for(const node of Object.values(p.graph||{}))if(node?.class_type==='ModelPatchLoader'&&node.inputs?.name===broken){node.inputs.name=correct;changed=true;}
  for(const node of p.ui?.nodes||[])if(node?.type==='ModelPatchLoader'&&Array.isArray(node.widgets_values))node.widgets_values=node.widgets_values.map(value=>{if(value!==broken)return value;changed=true;return correct;});
 }
 return changed;
}
function restoreSavedInpaintModelNames(){if(repairSavedInpaintModelNames(state.profiles))save();}
function restoreWorkflowCompatibility(p){
 for(const [old,key]of [['uiVersion365','uiVersion'],['defaultNegative414','defaultNegative'],['loras366','lorasLora']])if(!Object.hasOwn(p,key)&&Object.hasOwn(p,old))p[key]=clone(p[old]);
}
function initializeRun(p){
 restoreWorkflowCompatibility(p);
 window.TaggerWorkflowInputs?.normalize(p);
 const oldScale=p.bindings?.scale?.some(b=>b.node);p.bindings={image:[],mask:[],...(workspace==='inpaint'?window.TaggerInpaintModel?.cropConnections(p.graph).bindings:{}),...p.bindings};for(const [role]of roles)p.bindings[role]=(p.bindings[role]||[]).filter(b=>b?.node).slice(0,1);
 if(!p.bindings.sampler.length&&!p.uiVersion)p.bindings.sampler=suggest(p.graph).sampler;
 if(p.builtin&&p.id==='inpaint-default'&&p.graph['8']?.class_type==='CLIPTextEncode'&&window.TaggerInpaintWorkflow?.['8']?.inputs?.text)p.graph['8'].inputs.text=window.TaggerInpaintWorkflow['8'].inputs.text;
 if(p.builtin&&['example-anima-int8-turbo','builtin-anima-int8-turbo-x2'].includes(p.id)){p.name=p.id==='builtin-anima-int8-turbo-x2'?'turbo':'ANIMA';if(!p.defaultNegative){if(p.graph['5']?.inputs)p.graph['5'].inputs.text=defaultNegative;const uiNode=p.ui?.nodes?.find(n=>String(n.id)==='5');if(uiNode?.widgets_values)uiNode.widgets_values[0]=defaultNegative;p.defaultNegative=true;}if(!p.uiVersion)p.bindings.positive=[{node:'4',input:'text'}];}
 for(const role of ['positive','negative']){const b=p.bindings[role][0];if(b&&promptFields(p.graph[b.node])[0]==='__sdxl_text__')b.input='__sdxl_text__';}
 p.bindings.scale=[];if(p.run)p.run.scale=100;
 const get=role=>{const b=p.bindings[role]?.[0];return b?p.graph[b.node]?.inputs[b.input]:undefined;};
 p.run={width:Number(get('width'))||1024,height:Number(get('height'))||1024,scale:100,savePath:typeof get('output')==='string'?get('output'):'',sizeOverride:false,pathOverride:false,...p.run};
 if(!p.run.outputDefaultsVersion){if(!p.run.pathOverride){p.run.pathOverride=true;p.run.savePath='RABPIT ComfyUI Workbench/0';p.run.appendTemplate=true;}else if(p.run.appendTemplate==null)p.run.appendTemplate=true;p.run.outputDefaultsVersion=1;}
 if((p.run.outputDefaultsVersion||0)<2){if(p.run.savePath==='RABPIT ComfyUI Workbench/image')p.run.savePath='RABPIT ComfyUI Workbench/0';p.run.outputDefaultsVersion=2;}
 if(p.run.upscaleMode==null){p.run.upscaleMode=workspace==='inpaint'||!p.builtin?'off':'turbo';p.run.upscaleRatio=Number(p.graph['16']?.class_type==='ImageScaleBy'?p.graph['16'].inputs.scale_by:2)||2;}
 if(oldScale)p.run.sizeOverride=false;p.run.seedPolicy='template';initializeSampler(p);p.uiVersion=1;
}
state.profiles.forEach(initializeRun);restoreSavedInpaintModelNames();
const modal=document.querySelector('.comfy-settings-modal'),scroll=modal.querySelector('.settings-scroll');modal.classList.add('workflow-modalWorkflow');
const connection=document.querySelector('[data-setting-key="comfyuiAddress"]').closest('label'),batch=document.querySelector('[data-setting-key="comfyBatchCount"]').closest('label'),autoOpen=document.querySelector('[data-setting-key="comfyAutoOpenOnResult"]')?.closest('label');
scroll.replaceChildren();scroll.classList.add('workflow-scroll');
scroll.innerHTML='<div class="wf-profile-toolbar"><div><span class="wf-kicker">워크플로 프로필</span><select id="wfProfile" aria-label="워크플로 프로필"></select></div><div class="wf-toolbar-actions"><button id="wfImport" class="wf-blue">JSON 불러오기</button><button id="wfExport">내보내기</button><button id="wfDelete">삭제</button><input id="wfFile" type="file" accept=".json,application/json" hidden></div></div><p class="wf-start"><b>포지티브 · 네거티브 · KSampler를 연결하세요.</b><span>나머지 설정은 선택 사항이며, 연결하지 않으면 JSON 값을 그대로 사용합니다.</span></p><div id="wfMessage" class="wf-message" role="status"></div><section class="wf-connection"><div id="wfConnectionControls"></div><button id="wfRefresh">노드 정의 확인</button></section><div class="wf-view-tabs" role="tablist"><button id="wfRunTab" role="tab" aria-selected="true">실행 설정</button><button id="wfConnectTab" role="tab" aria-selected="false">JSON 노드 연결</button></div><section id="wfRunPanel"><div class="wf-profile-name"><label>프로필 이름<input id="wfName" type="text"></label><span id="wfProfileInfo"></span></div><div class="wf-run-grid" id="wfRunControls"></div><div class="wf-linked-summary" id="wfSummary"></div><p class="wf-note">모델 · CLIP · VAE · LoRA와 수정하지 않은 설정은 JSON 값을 사용합니다.</p></section><section id="wfConnectPanel" hidden><p class="wf-note">CLIP 텍스트 인코더를 우선 연결합니다. 필요하면 노드를 직접 바꿀 수 있습니다.</p><div id="wfBindings"></div><div class="wf-future">이미지 / 인페인트 마스크 연결은 추후 추가됩니다.</div><div class="wf-node-head"><b>워크플로 노드</b><input id="wfNodeSearch" placeholder="ID · 노드 이름 검색" aria-label="워크플로 노드 검색"></div><div id="wfNodes"></div></section>';
$('wfConnectionControls').append(connection);
$('wfRunControls').innerHTML='<label class="wf-toggle"><input id="wfSizeOverride" type="checkbox">이미지 크기 변경</label><div class="wf-size-fields"><label>너비<input id="wfWidth" type="number" min="64" max="16384" step="8"></label><span>×</span><label>높이<input id="wfHeight" type="number" min="64" max="16384" step="8"></label></div><label class="wf-toggle"><input id="wfPathOverride" type="checkbox">파일 저장 경로 변경</label><label class="wf-path-field"><input id="wfPath" placeholder="ComfyUI output 기준 경로/접두어" aria-label="저장 경로 또는 접두어"></label>';
const TURBO_LORA_NAME='anima-turbo-lora-v0.2.safetensors',TURBO_DEFAULT_CFG=1,TURBO_DEFAULT_STEPS=12;
const samplerBox=document.createElement('section');samplerBox.className='wf-sampler';samplerBox.innerHTML='<div class="wf-sampler-head"><b>KSampler</b><span id="wfSamplerInfo"></span><label class="ui-switch wf-turbo-switch" title="Turbo 모드 (CFG 1 · Step 12)"><span class="ui-switch-label">Turbo</span><input id="wfTurboToggle" type="checkbox" role="switch" aria-label="Turbo 모드"><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label></div><div class="wf-sampler-fields"><label id="wfTurboLoraRow" class="wf-turbo-lora-row"><span>turbo lora</span><span class="ui-switch wf-turbo-lora-switch" title="anima-turbo-lora-v0.2.safetensors 자동 적용"><input id="wfTurboLoraToggle" type="checkbox" role="switch" aria-label="Turbo LoRA 적용"><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></span></label><label>cfg<input id="wfCfg" type="number" min="0" max="100" step="0.1"></label><label>step<input id="wfSteps" type="number" min="1" max="10000" step="1"></label><label>seed 방식<select id="wfSeedMode"><option value="template">Default</option><option value="random">Randomize</option><option value="increment">Increment</option><option value="fixed">Fixed</option></select></label><label>seed<input id="wfSeedValue" type="number" min="0" step="1"></label></div><button id="wfSamplerReset">JSON 값으로 초기화</button>';$('wfRunControls').after(samplerBox);
$('wfRunControls').append(batch);if(autoOpen)$('wfRunControls').append(autoOpen);batch.querySelector('b').textContent='이미지 생성 장수 (최대 12장)';batch.querySelector('small').textContent='1회 최대 12장';
function tab(connect){$('wfRunPanel').hidden=connect;$('wfConnectPanel').hidden=!connect;$('wfRunTab').setAttribute('aria-selected',String(!connect));$('wfConnectTab').setAttribute('aria-selected',String(connect));}
$('wfRunTab').onclick=()=>tab(false);$('wfConnectTab').onclick=()=>tab(true);

const DIFFUSION_MODEL_PRESETS=[
 'anima-base-v1.0.safetensors',
 'anima-turbo-v1.2.safetensors',
 'anima-turbo-v1.2b.safetensors',
 'WAI-ANIMAInt8Mxfp8.safetensors'
];
const MOSS_DIFFUSION_MODEL_PRESETS=[
 'moss_image_base_int8_convrot.safetensors',
 'moss_image_base_bf16.safetensors',
 'MossYume_v02.safetensors',
 'MossYume_v02_int8_convrot.safetensors'
];
function diffusionModelNodes(p=current()){
 return Object.entries(p?.graph||{}).filter(([,n])=>n?.class_type==='UNETLoader'&&Object.hasOwn(n.inputs||{},'unet_name'));
}
function diffusionModelChoices(currentValue='',p=current()){
 const seen=new Set(),out=[];
 const add=v=>{const s=String(v||'').trim();if(!s||seen.has(s))return;seen.add(s);out.push(s);};
 if(currentValue)add(currentValue);
 const presets=window.TaggerWorkflowInputs?.kind?.(p)==='moss'?MOSS_DIFFUSION_MODEL_PRESETS:DIFFUSION_MODEL_PRESETS;
 for(const preset of presets)add(preset);
 return out;
}
function liveDiffusionModels(){
 const live=definitions?.UNETLoader?.input?.required?.unet_name;
 const list=Array.isArray(live?.[0])?live[0]:Array.isArray(live?.value)?live.value:[];
 return [...new Set(list.map(v=>String(v||'').trim()).filter(Boolean))];
}
function isTurboModelActive(p){
 if(p?.run?.turboLora)return true;
 if(diffusionModelNodes(p).some(([,n])=>/turbo/i.test(String(n.inputs?.unet_name||''))))return true;
 if(Object.values(p?.graph||{}).some(n=>/LoraLoader/i.test(String(n?.class_type||''))&&/turbo/i.test(String(n.inputs?.lora_name||''))))return true;
 if((window.__lora?.active?.()||[]).some(row=>/turbo/i.test(String(row.path||''))))return true;
 return false;
}
function checkSamplerCompatibility(p=current()){
 if(workspace==='inpaint'||!p){window.__topNotice?.setSamplerWarning?.('');return true;}
 const samplerId=p.bindings?.sampler?.[0]?.node,samplerNode=samplerId?p.graph?.[samplerId]:null;
 if(!samplerNode){window.__topNotice?.setSamplerWarning?.('');return true;}
 const r=p.run||{};
 const cfg=Number(r.samplerOverride&&r.samplerCfg!==''&&r.samplerCfg!==undefined?r.samplerCfg:samplerNode.inputs?.cfg);
 const steps=Number(r.samplerOverride&&r.samplerSteps!==''&&r.samplerSteps!==undefined?r.samplerSteps:samplerNode.inputs?.steps);
 if(!Number.isFinite(cfg)||!Number.isFinite(steps)){window.__topNotice?.setSamplerWarning?.('');return true;}
 let compatible=true;
 if(window.TaggerWorkflowInputs?.kind?.(p)==='moss'){
  compatible=cfg>=1.5&&cfg<=4.5&&steps>=18&&steps<=35;
 }else if(isTurboModelActive(p)){
  compatible=cfg>0&&cfg<2&&steps>=8&&steps<=12;
 }else{
  compatible=cfg>=4&&cfg<=6&&steps>=28&&steps<=32;
 }
 const i2iState=window.__i2i?.active?.(p)?window.__i2i.current():null;
 const lowStepDenoise=!!i2iState&&Number(i2iState.denoise)<0.8&&steps<28;
 let warning='';
 if(!compatible)warning='현재 cfg와 step이 모델과 호환되지 않습니다';
 else if(lowStepDenoise)warning='i2i 원본 유사도 40% 초과(denoise 0.8 미만)에서는 28~30 step 이상이 권장됩니다';
 window.__topNotice?.setSamplerWarning?.(warning);
 return compatible&&!lowStepDenoise;
}
function setDiffusionModel(p,nodeId,value){
 const node=p?.graph?.[nodeId];
 if(!node?.inputs||node.inputs.unet_name===value)return;
 node.inputs.unet_name=value;
 const uiNode=p.ui?.nodes?.find(n=>String(n.id)===String(nodeId));
 if(uiNode){
  if(Array.isArray(uiNode.widgets_values)&&uiNode.widgets_values.length)uiNode.widgets_values[0]=value;
  if(uiNode.widgets_values_named&&typeof uiNode.widgets_values_named==='object')uiNode.widgets_values_named.unet_name=value;
 }
 p.revision=(Number(p.revision)||0)+1;
 save();
 renderDiffusionModel();
 renderNodes();
 checkSamplerCompatibility(p);
 message('확산 모델을 변경했습니다: '+value);
}

const diffusionDialog=document.createElement('dialog');
diffusionDialog.id='wfDiffusionDialog';diffusionDialog.className='wf-diffusion-dialog';diffusionDialog.setAttribute('aria-label','models\\diffusion_models 파일 선택');
diffusionDialog.innerHTML='<header class="wf-diffusion-dialog-head"><div><b>확산 모델 선택</b><small>ComfyUI models\\diffusion_models</small></div><button type="button" id="wfDiffusionClose" aria-label="닫기">×</button></header>'+
 '<div class="wf-diffusion-toolbar"><input type="search" id="wfDiffusionSearch" placeholder="모델 파일 검색" aria-label="확산 모델 파일 검색"><button type="button" id="wfDiffusionReload" title="ComfyUI models\\diffusion_models 다시 불러오기">↻ 새로고침</button><button type="button" id="wfDiffusionPickDir" title="로컬 diffusion_models 폴더 직접 열기">폴더 열기</button><input type="file" id="wfDiffusionDirInput" webkitdirectory directory multiple hidden></div>'+
 '<p id="wfDiffusionBrowserStatus" class="wf-diffusion-browser-status" role="status"></p>'+
 '<div id="wfDiffusionTree" class="wf-diffusion-tree"></div>';
document.body.append(diffusionDialog);
let diffusionTarget={profile:null,nodeId:''},diffusionCatalog=[],diffusionCatalogSource='';
function renderDiffusionTree(){
 const host=$('wfDiffusionTree'),query=$('wfDiffusionSearch').value.trim().toLowerCase();
 const currentVal=String(diffusionTarget.profile?.graph?.[diffusionTarget.nodeId]?.inputs?.unet_name||'');
 host.replaceChildren();
 const tree={dirs:new Map(),files:[]};
 for(const file of diffusionCatalog){
  if(query&&!file.toLowerCase().includes(query))continue;
  const parts=file.split(/[\\/]/).filter(Boolean);
  let node=tree;
  for(const part of parts.slice(0,-1)){
   if(!node.dirs.has(part))node.dirs.set(part,{dirs:new Map(),files:[]});
   node=node.dirs.get(part);
  }
  node.files.push({full:file,name:parts[parts.length-1]||file});
 }
 function draw(node,parent){
  for(const [name,child] of [...node.dirs].sort(([a],[b])=>a.localeCompare(b))){
   const details=document.createElement('details');details.className='wf-diffusion-dir';details.open=!!query;
   const summary=document.createElement('summary');summary.textContent=name;details.append(summary);
   const body=document.createElement('div');body.className='wf-diffusion-dir-body';
   draw(child,body);details.append(body);parent.append(details);
  }
  for(const item of node.files.sort((a,b)=>a.name.localeCompare(b.name))){
   const btn=document.createElement('button');btn.type='button';btn.className='wf-diffusion-file'+(item.full===currentVal?' is-active':'');
   btn.textContent=item.name;btn.title=item.full;
   btn.onclick=()=>{setDiffusionModel(diffusionTarget.profile,diffusionTarget.nodeId,item.full);diffusionDialog.close();};
   parent.append(btn);
  }
 }
 draw(tree,host);
 if(!diffusionCatalog.length){const p=document.createElement('p');p.className='wf-diffusion-empty';p.textContent='표시할 모델 파일이 없습니다. ComfyUI 연결을 확인하거나 [폴더 열기]로 diffusion_models 폴더를 지정하세요.';host.append(p);}
 else if(!host.children.length){const p=document.createElement('p');p.className='wf-diffusion-empty';p.textContent='검색 결과가 없습니다.';host.append(p);}
}
async function refreshDiffusionCatalog(force=false){
 $('wfDiffusionBrowserStatus').textContent='ComfyUI models\\diffusion_models 목록을 불러오는 중…';
 try{
  if(force)definitionAddress='';
  await loadDefinitions();
  diffusionCatalog=liveDiffusionModels();
  diffusionCatalogSource='ComfyUI models\\diffusion_models';
  $('wfDiffusionBrowserStatus').textContent=diffusionCatalogSource+' · '+diffusionCatalog.length+'개 파일';
 }catch(error){
  diffusionCatalog=[];
  $('wfDiffusionBrowserStatus').textContent='ComfyUI 연결 실패: '+(error?.message||String(error))+' · [폴더 열기]로 직접 선택할 수 있습니다.';
 }
 renderDiffusionTree();
}
function openDiffusionBrowser(p,nodeId){
 diffusionTarget={profile:p,nodeId};
 $('wfDiffusionSearch').value='';
 if(!diffusionDialog.open)diffusionDialog.showModal();
 if(diffusionCatalog.length&&diffusionCatalogSource){
  $('wfDiffusionBrowserStatus').textContent=diffusionCatalogSource+' · '+diffusionCatalog.length+'개 파일';
  renderDiffusionTree();
 }else void refreshDiffusionCatalog(false);
}
$('wfDiffusionClose').onclick=()=>diffusionDialog.close();
$('wfDiffusionSearch').oninput=renderDiffusionTree;
$('wfDiffusionReload').onclick=()=>void refreshDiffusionCatalog(true);
$('wfDiffusionPickDir').onclick=()=>$('wfDiffusionDirInput').click();
$('wfDiffusionDirInput').onchange=event=>{
 const files=[...(event.target.files||[])];event.target.value='';
 if(!files.length)return;
 const picked=[];
 for(const f of files){
  if(!/\.(safetensors|ckpt|pt|pth|bin|gguf)$/i.test(f.name))continue;
  const rel=String(f.webkitRelativePath||f.name).replace(/\\/g,'/');
  const parts=rel.split('/').filter(Boolean);
  const sub=parts.length>1?parts.slice(1).join('\\'):parts[0];
  if(sub)picked.push(sub);
 }
 diffusionCatalog=[...new Set(picked)];
 const rootName=String(files[0]?.webkitRelativePath||'').split('/')[0]||'로컬 폴더';
 diffusionCatalogSource='로컬 폴더 ('+rootName+')';
 $('wfDiffusionBrowserStatus').textContent=diffusionCatalogSource+' · '+diffusionCatalog.length+'개 파일';
 renderDiffusionTree();
};

const typeSelector=document.createElement('fieldset');typeSelector.id='wfModelType';typeSelector.setAttribute('aria-label','모델 유형');typeSelector.innerHTML='<legend>모델 유형</legend>'+[['normal','일반 모델'],['ref','REF모델'],['moss','MOSS']].map(([value,label])=>'<label><input type="radio" name="wf-model-type" value="'+value+'"><span>'+label+'</span></label>').join('');$('wfBindings').before(typeSelector);
typeSelector.onchange=event=>{if(!event.target.matches('input'))return;const p=current();p.modelType=event.target.value;for(const role of p.modelType==='ref'?['refAdapter']:p.modelType==='moss'?['boundingBoxes']:[])if(!p.bindings[role]?.length)delete p.bindings[role];window.TaggerWorkflowInputs.normalize(p);p.revision++;save();render();};

const diffusionBox=document.createElement('section');diffusionBox.id='wfDiffusionModel';diffusionBox.className='wf-diffusion-model';diffusionBox.hidden=true;diffusionBox.setAttribute('aria-label','확산 모델 설정');
diffusionBox.innerHTML='<div class="wf-diffusion-head"><b>확산 모델 (UNETLoader)</b><span id="wfDiffusionInfo">프리셋 선택 또는 더보기에서 models\\diffusion_models 탐색</span></div><div id="wfDiffusionList" class="wf-diffusion-list"></div>';
$('wfBindings').before(diffusionBox);

const option=(value,text)=>{const el=document.createElement('option');el.value=value;el.textContent=text;return el;};
function renderDiffusionModel(){
 const p=current(),nodes=diffusionModelNodes(p),host=$('wfDiffusionList');
 diffusionBox.hidden=!nodes.length;
 if(!nodes.length){host.replaceChildren();return;}
 host.replaceChildren();
 for(const [id,node] of nodes){
  const row=document.createElement('div');row.className='wf-diffusion-row';
  const label=document.createElement('span');label.textContent=title(id,p);
  const controls=document.createElement('div');controls.className='wf-diffusion-controls';
  const select=document.createElement('select');select.className='wf-diffusion-select';select.dataset.unetNode=id;select.setAttribute('aria-label',title(id,p)+' 확산 모델 선택');
  const val=String(node.inputs.unet_name||'');
  for(const choice of diffusionModelChoices(val,p))select.append(option(choice,choice));
  select.value=val;
  select.onchange=()=>setDiffusionModel(p,id,select.value);
  const more=document.createElement('button');more.type='button';more.className='wf-diffusion-more';more.textContent='더보기';more.title='ComfyUI models\\diffusion_models 폴더에서 선택';
  more.onclick=()=>openDiffusionBrowser(p,id);
  controls.append(select,more);
  row.append(label,controls);host.append(row);
 }
}
function renderProfiles(){const select=$('wfProfile');select.replaceChildren(...state.profiles.map(p=>option(p.id,p.name)));select.value=current().id;}
function renderBindings(){const p=current(),host=$('wfBindings');for(const radio of typeSelector.querySelectorAll('input'))radio.checked=radio.value===p.modelType;typeSelector.hidden=workspace==='inpaint';host.replaceChildren();for(const [role,baseLabel,hint]of roles){if(!showRole(role))continue;const label=role==='positive'&&window.TaggerWorkflowInputs.kind(p)==='moss'?'MOSS 레이아웃':baseLabel;
 const section=document.createElement('div');section.dataset.roleInpaintSettings=role;section.className='wf-binding-group'+(window.TaggerWorkflowInputs.requiredRoles(p).includes(role)?' wf-required':'');const head=document.createElement('div');head.className='wf-binding-head';const name=document.createElement('b');name.textContent=label;const badge=document.createElement('span');badge.className='wf-badge';badge.textContent=window.TaggerWorkflowInputs.requiredRoles(p).includes(role)?'필수':'선택';const note=document.createElement('small');note.textContent=hint;head.append(name,badge,note);section.append(head);
 let binding=p.bindings[role]?.[0];const row=document.createElement('div');row.className='wf-binding-row';const nodes=document.createElement('select'),input=document.createElement('select');nodes.setAttribute('aria-label',label+' 노드');input.setAttribute('aria-label',label+' 입력');nodes.append(option('',role==='positive'?label+' 노드 선택':'연결 안 함 · JSON 유지'));
 const ids=Object.keys(p.graph).filter(id=>fields(id,role,p).length||role==='output'&&/Save|Preview/.test(p.graph[id].class_type));if(['positive','negative'].includes(role))ids.sort((a,b)=>Number(clipNode(p.graph[b]))-Number(clipNode(p.graph[a])));for(const id of ids)nodes.append(option(id,title(id,p)));nodes.value=binding?.node||'';
 const fill=()=>{input.replaceChildren(...fields(nodes.value,role,p).map(key=>option(key,fieldLabel(key,role))));if(role==='output'&&!input.options.length&&nodes.value)input.append(option('','이미지 결과 수신'));if(binding?.node===nodes.value)input.value=binding.input;input.disabled=!nodes.value;input.hidden=['sampler','refAdapter','boundingBoxes'].includes(role);};fill();
 const commit=()=>{const b=nodes.value?{node:nodes.value,input:['sampler','refAdapter','boundingBoxes'].includes(role)?'':input.value}:null;p.bindings[role]=b?[b]:[];if(role==='sampler')initializeSampler(p,true);if(!p.run.sizeOverride&&['width','height'].includes(role)&&b&&typeof p.graph[b.node].inputs[b.input]==='number')p.run[role]=p.graph[b.node].inputs[b.input];if(!p.run.pathOverride&&role==='output'&&b&&typeof p.graph[b.node].inputs[b.input]==='string')p.run.savePath=p.graph[b.node].inputs[b.input];p.revision++;save();renderSummary();renderRun();};nodes.onchange=()=>{binding=null;fill();commit();};input.onchange=commit;row.append(nodes,input);section.append(row);host.append(section);
}}
function renderNodes(){const q=$('wfNodeSearch').value.toLowerCase(),p=current(),host=$('wfNodes');host.replaceChildren();for(const [id,node]of Object.entries(p.graph)){if(q&&!title(id,p).toLowerCase().includes(q))continue;const details=document.createElement('details');details.className='wf-node';const summary=document.createElement('summary');summary.textContent=title(id,p);const body=document.createElement('div');body.className='wf-node-inputs';for(const [field,value]of Object.entries(node.inputs)){const line=document.createElement('div'),key=document.createElement('b');key.textContent=fieldLabel(field);if(node.class_type==='UNETLoader'&&field==='unet_name'&&typeof value==='string'){const controls=document.createElement('div');controls.className='wf-diffusion-controls';const select=document.createElement('select');select.className='wf-node-select';select.setAttribute('aria-label',title(id,p)+' unet_name');for(const choice of diffusionModelChoices(value,p))select.append(option(choice,choice));select.value=value;select.onchange=()=>setDiffusionModel(p,id,select.value);const more=document.createElement('button');more.type='button';more.className='wf-diffusion-more';more.textContent='더보기';more.onclick=()=>openDiffusionBrowser(p,id);controls.append(select,more);line.append(key,controls);}else{const text=document.createElement('span');text.textContent=codec.isRef(value)?`← #${value[0]} · 출력 ${value[1]}`:typeof value==='string'?value:JSON.stringify(value);line.append(key,text);}body.append(line);}details.append(summary,body);host.append(details);}}
function renderSummary(){const p=current(),box=$('wfSummary');box.replaceChildren();for(const [role,label]of roles){if(!showRole(role))continue;const line=document.createElement('div'),a=document.createElement('span'),b=document.createElement('span');a.textContent=label;b.textContent=(p.bindings[role]||[]).filter(v=>v.node).map(v=>'#'+v.node+(v.input?' · '+v.input:'')).join(' / ')||(role==='output'?'JSON 유지 · 결과 자동 수신':'JSON 유지');line.append(a,b);box.append(line);}}
function renderRun(){const p=current(),r=p.run,dimensions=p.bindings.width?.some(v=>v.node)||p.bindings.height?.some(v=>v.node);$('wfName').value=p.name;$('wfName').readOnly=!!p.builtin;$('wfDelete').disabled=!!p.builtin;$('wfProfileInfo').textContent=Object.keys(p.graph).length+'개 노드 · 연결 설정 자동 저장';
 for(const [id,key]of [['wfWidth','width'],['wfHeight','height'],['wfPath','savePath']])$(id).value=r[key];$('wfSizeOverride').checked=!!r.sizeOverride;$('wfSizeOverride').disabled=!dimensions;$('wfPathOverride').checked=!!r.pathOverride;$('wfPathOverride').disabled=!p.bindings.output?.some(v=>v.node&&v.input);
 for(const id of ['wfWidth','wfHeight'])$(id).disabled=!r.sizeOverride||!dimensions;$('wfWidth').disabled||=!p.bindings.width?.some(v=>v.node);$('wfHeight').disabled||=!p.bindings.height?.some(v=>v.node);$('wfPath').disabled=!r.pathOverride||$('wfPathOverride').disabled;
 const sampler=p.bindings.sampler?.[0]?.node;$('wfSamplerInfo').textContent=sampler?'#'+sampler+(r.samplerOverride?' · 사용자 설정 적용':' · Default'):'JSON 노드 연결에서 KSampler를 선택하세요';
 const turboToggle=$('wfTurboToggle'),turboLoraToggle=$('wfTurboLoraToggle'),turboLoraRow=$('wfTurboLoraRow');
 if(turboToggle){turboToggle.checked=!!r.turboMode;turboToggle.disabled=!sampler;}
 if(turboLoraRow){turboLoraRow.hidden=window.TaggerWorkflowInputs?.kind?.(p)==='moss';}
 if(turboLoraToggle){turboLoraToggle.checked=!!r.turboLora;turboLoraToggle.disabled=!sampler;}
 for(const [id,key]of [['wfCfg','samplerCfg'],['wfSteps','samplerSteps'],['wfSeedValue','samplerSeed'],['wfSeedMode','samplerSeedMode']]){$(id).value=r[key]??'';$(id).disabled=!sampler;} $('wfSeedValue').disabled=!sampler||!usesSeedValue(r.samplerSeedMode);$('wfSamplerReset').disabled=!sampler;checkSamplerCompatibility(p);window.dispatchEvent(new Event('workflow-profile-updated'));

}
function render(){renderProfiles();renderDiffusionModel();renderBindings();renderNodes();renderSummary();renderRun();}
$('wfProfile').onchange=event=>{state.active=event.target.value;save();render();message('선택한 프로필의 JSON 설정을 사용합니다.');};$('wfNodeSearch').oninput=renderNodes;
const nameKey=value=>String(value||'').trim().normalize('NFKC').toLowerCase();
function collision(name,except){return state.profiles.find(p=>p.id!==except&&nameKey(p.name)===nameKey(name));}
function uniqueName(name){let candidate=name,index=2;while(collision(candidate))candidate=name+' ('+index+++')';return candidate;}
function dedupe(){const used=new Set();for(const p of [...state.profiles].sort((a,b)=>Number(b.builtin)-Number(a.builtin))){const base=p.name||'사용자 워크플로';let name=base,i=2;while(used.has(nameKey(name)))name=base+' ('+i+++')';p.name=name;used.add(nameKey(name));}}dedupe();
$('wfName').onchange=event=>{const p=current();if(p.builtin)return;const name=event.target.value.trim();if(!name||collision(name,p.id)){event.target.value=p.name;message('다른 프로필과 겹치지 않는 이름을 입력하세요.',true);return;}p.name=name;p.revision++;save();renderProfiles();message('프로필 이름을 변경했습니다.');};
for(const [id,key,numeric]of [['wfCfg','samplerCfg',true],['wfSteps','samplerSteps',true],['wfSeedValue','samplerSeed',true],['wfSeedMode','samplerSeedMode',false]])$(id).onchange=e=>{const p=current();if(key==='samplerSeed'||key==='samplerSeedMode')resetIncrement(workspace,p.id);p.run[key]=numeric?(e.target.value===''?'':Number(e.target.value)):e.target.value;p.run.samplerOverride=true;p.revision++;save();renderRun();};
$('wfTurboToggle').onchange=event=>{
 const p=current(),r=p.run,on=event.target.checked;
 const samplerNode=p.graph[p.bindings.sampler?.[0]?.node];
 if(on){
  if(!r.turboMode){r.nonTurboCfg=r.samplerCfg;r.nonTurboSteps=r.samplerSteps;}
  r.turboMode=true;
  r.samplerCfg=TURBO_DEFAULT_CFG;
  r.samplerSteps=TURBO_DEFAULT_STEPS;
  r.samplerOverride=true;
 }else{
  r.turboMode=false;
  const fallbackCfg=typeof samplerNode?.inputs?.cfg==='number'?samplerNode.inputs.cfg:4.5;
  const fallbackSteps=typeof samplerNode?.inputs?.steps==='number'?samplerNode.inputs.steps:28;
  r.samplerCfg=r.nonTurboCfg!==undefined&&r.nonTurboCfg!==''?r.nonTurboCfg:fallbackCfg;
  r.samplerSteps=r.nonTurboSteps!==undefined&&r.nonTurboSteps!==''?r.nonTurboSteps:fallbackSteps;
  r.samplerOverride=true;
 }
 p.revision++;save();renderRun();
};
$('wfTurboLoraToggle').onchange=event=>{
 const p=current();
 p.run.turboLora=event.target.checked;
 p.revision++;save();renderRun();
};
$('wfSamplerReset').onclick=()=>{const p=current();resetIncrement(workspace,p.id);p.run.turboMode=false;p.run.turboLora=false;delete p.run.nonTurboCfg;delete p.run.nonTurboSteps;initializeSampler(p,true);p.revision++;save();renderRun();};
for(const [id,key,numeric]of [['wfWidth','width',true],['wfHeight','height',true],['wfPath','savePath',false]])$(id).onchange=event=>{current().run[key]=numeric?Number(event.target.value):event.target.value;save();};
for(const [id,key]of [['wfSizeOverride','sizeOverride'],['wfPathOverride','pathOverride']])$(id).onchange=event=>{current().run[key]=event.target.checked;save();renderRun();};
async function resolveConflict(existing,name){return new Promise(resolve=>{
 const dialog=document.createElement('dialog');dialog.className='wf-conflict';const heading=document.createElement('h3');heading.textContent='이 json명이 동일합니다. 덮어씌우겠습니까?';const description=document.createElement('p');description.textContent='기존 프로필: '+existing.name+' · 덮어쓰면 새 JSON으로 교체됩니다.';const input=document.createElement('input');input.value=uniqueName(name);input.setAttribute('aria-label','다른 프로필 이름');const error=document.createElement('p');error.className='wf-conflict-error';const actions=document.createElement('div');const finish=value=>{dialog.close();dialog.remove();resolve(value);};for(const [text,action]of [['취소',()=>finish(null)],['다른이름으로 저장',()=>{const next=input.value.trim();if(!next||collision(next)){error.textContent='겹치지 않는 이름을 입력하세요.';input.focus();return;}finish({name:next});}],['덮어쓰기',()=>finish({replace:existing.id,name:existing.name})]]){const button=document.createElement('button');button.textContent=text;button.onclick=action;if(text==='덮어쓰기'&&existing.builtin){button.disabled=true;description.textContent+=' 기본 프로필은 다른 이름으로 저장하세요.';}actions.append(button);}dialog.append(heading,description,input,error,actions);dialog.oncancel=e=>{e.preventDefault();finish(null);};document.body.append(dialog);dialog.showModal();});}
let importing=false;
async function importJSON(data,name='사용자 워크플로'){
 const importWorkspace=workspace;if(importing)throw Error('진행 중인 JSON 가져오기를 먼저 완료하세요.');importing=true;$('wfImport').disabled=true;
 try{let info={};try{info=await loadDefinitions();}catch(error){if(Array.isArray(data?.nodes))message(error.message+' 기본 지원 노드로 변환합니다.');}
 if(workspace!==importWorkspace)throw Error('설정 화면이 변경되어 JSON 가져오기를 취소했습니다.');const converted=codec.convert(data,info);const p=converted.profile||{name:name.replace(/\.json$/i,''),graph:converted.graph,ui:converted.ui,seedModes:converted.seedModes,bindings:suggest(converted.graph),revision:1};p.name=p.name?.trim()||'사용자 워크플로';p.builtin=false;initializeRun(p);validateProfile(p,false);
 const existing=collision(p.name)||state.profiles.find(v=>nameKey(v.sourceName)===nameKey(name)&&v.sourceName);let choice;if(existing){choice=await resolveConflict(existing,p.name);if(!choice){message('JSON 가져오기를 취소했습니다.');return null;}p.name=choice.name;}
 p.id=choice?.replace||crypto.randomUUID?.()||'workflow-'+Date.now();p.sourceName=name;p.revision=choice?.replace?(existing.revision||0)+1:1;
 if(choice?.replace){resetIncrement(workspace,p.id);state.profiles[state.profiles.findIndex(v=>v.id===p.id)]=p;}else state.profiles.push(p);state.active=p.id;save();render();tab(true);message('모델 유형과 필수 노드 연결을 확인하세요.');return p;
 }finally{importing=false;$('wfImport').disabled=false;}
}
$('wfImport').onclick=()=>$('wfFile').click();$('wfFile').onchange=async event=>{const file=event.target.files?.[0];if(!file)return;try{message('JSON을 확인하고 있습니다…');await importJSON(JSON.parse(await file.text()),file.name);}catch(error){message(error.message,true);}finally{event.target.value='';}};

function applyTurboLora(p,graph){
 if(!p?.run?.turboLora||window.TaggerWorkflowInputs?.kind?.(p)==='moss')return;
 const samplerId=p.bindings.sampler?.[0]?.node,sampler=samplerId?graph[samplerId]:null;
 if(!sampler||!Array.isArray(sampler.inputs?.model))return;
 const hasAlready=Object.values(graph).some(n=>n?.class_type==='LoraLoaderModelOnly'&&String(n.inputs?.lora_name||'').toLowerCase()===TURBO_LORA_NAME.toLowerCase());
 if(hasAlready)return;
 let id='tagger_turbo_lora',n=1;
 while(graph[id])id='tagger_turbo_lora_'+(++n);
 graph[id]={class_type:'LoraLoaderModelOnly',inputs:{lora_name:TURBO_LORA_NAME,strength_model:1,model:clone(sampler.inputs.model)},_meta:{title:'Turbo LoRA (anima-turbo-lora-v0.2)'}};
 sampler.inputs.model=[id,0];
}
function exportGraph(){
 const p=clone(current());validateProfile(p,false);const graph=clone(p.graph),set=(role,value)=>{for(const b of p.bindings[role]||[])if(graph[b.node])for(const key of boundInputs(b).filter(Boolean))graph[b.node].inputs[key]=value;};
 if(p.run.pathOverride)set('output',p.run.savePath);
 if(p.run.sizeOverride){const size=sizes(p);set('width',size.width);set('height',size.height);}
 const sampler=graph[p.bindings.sampler?.[0]?.node];if(p.run.samplerOverride&&sampler){sampler.inputs.cfg=p.run.samplerCfg;sampler.inputs.steps=p.run.samplerSteps;if(usesSeedValue(p.run.samplerSeedMode)){const key=Object.hasOwn(sampler.inputs,'seed')?'seed':'noise_seed';sampler.inputs[key]=p.run.samplerSeed;}}
 applyTurboLora(p,graph);
 if(window.TaggerWorkflowInputs.kind(p)==='ref'){const adapter=window.TaggerWorkflowInputs.node(p,'SnapRefSimple');if(adapter)Object.assign(graph[adapter[0]].inputs,window.TaggerWorkflowInputs.refSettings(p));}
 if(window.TaggerWorkflowInputs.kind(p)==='moss')window.TaggerWorkflowInputs.syncMossDimensions(p,graph,sizes(p));
 return codec.checkGraph(graph);
}
$('wfExport').onclick=()=>{try{triggerDownload(current().name.replace(/[^\p{L}\p{N}._-]+/gu,'_')+'.json',JSON.stringify(exportGraph(),null,2));}catch(error){message(error.message,true);}};

$('wfDelete').onclick=()=>{if(current().builtin||!confirm('이 워크플로 프로필을 삭제할까요?'))return;resetIncrement(workspace,state.active);state.profiles=state.profiles.filter(p=>p.id!==state.active);state.active=state.profiles[0].id;save();render();};
$('wfRefresh').onclick=async()=>{try{definitionAddress='';await loadDefinitions();renderDiffusionModel();renderNodes();const missing=Object.values(current().graph).filter(node=>!definitions[node.class_type]).map(node=>node.class_type);message(missing.length?'ComfyUI에 없는 노드: '+[...new Set(missing)].join(', '):'모든 노드 정의를 확인했습니다.',!!missing.length);}catch(error){message(error.message,true);}};
$('wfConnectTab').addEventListener('click',()=>{if(!Object.keys(definitions).length)void loadDefinitions().then(()=>{renderDiffusionModel();renderNodes();}).catch(()=>{});});
function usesSeedValue(mode){return mode==='fixed'||mode==='increment';}
function seedOverride(p,id){
 if(!id||!p?.run?.samplerOverride||p.bindings.sampler?.[0]?.node!==id)return null;
 const mode=p.run.samplerSeedMode;
 return mode==='random'?'randomize':usesSeedValue(mode)?mode:null;
}
const seedKeys=['seed','noise_seed'];
function saveIncrements(){
 try{TaggerStore.setItem(incrementStoreKey,JSON.stringify(Object.fromEntries(increments)));}catch{}
}
function resetIncrement(scope,id){
 if(id){if(increments.delete(scope+':'+id))saveIncrements();return;}
 for(const key of increments.keys())if(key.startsWith(scope+':'))increments.delete(key);
 saveIncrements();
}
function incrementSequence(p,inpaint){
 if(!p)return null;
 const fields=[];
 for(const [id,node]of Object.entries(p.graph)){
  const override=seedOverride(p,id);
  for(const key of seedKeys){
   if((override||p.seedModes?.[id+':'+key])!=='increment')continue;
   if(override?Object.hasOwn(node.inputs,key):typeof node.inputs[key]==='number')fields.push([id,key,override?p.run.samplerSeed:node.inputs[key]]);
  }
 }
 if(!fields.length)return null;
 const key=(inpaint?'inpaint:':'pose:')+p.id,signature=JSON.stringify(fields);
 let row=increments.get(key);
 if(row?.signature!==signature){row={signature,count:0};increments.set(key,row);}
 return {offset:row.count,commit(){
  if(increments.get(key)!==row)return;
  row.count++;
  saveIncrements();
 }};
}
function validateProfile(p,execution=true){codec.checkGraph(p.graph);window.TaggerWorkflowInputs?.validate(p,execution);if(execution)for(const [role,label]of [['positive','포지티브 프롬프트'],['negative','네거티브 프롬프트'],['sampler','KSampler']])if(!(p.bindings[role]||[]).some(b=>b.node))throw Error('고급 설정의 노드 연결에서 '+label+'를 지정하세요.');const occupied=new Set();for(const [role,list]of Object.entries(p.bindings))for(const b of list||[]){if(!b.node)continue;const node=p.graph[b.node];if(!node)throw Error(role+': 연결 대상 노드가 없습니다.');for(const input of boundInputs(b).filter(Boolean)){if(!Object.hasOwn(node.inputs,input))throw Error(`#${b.node}: ${input} 입력이 없습니다.`);const k=b.node+':'+input;if(occupied.has(k))throw Error(`#${b.node} · ${input}에 여러 역할이 중복 연결돼 있습니다.`);occupied.add(k);}}
 if(p.run.sizeOverride){for(const value of [p.run.width,p.run.height])if(!Number.isFinite(Number(value))||value<64||value>16384)throw Error('너비와 높이는 64~16384 범위로 입력하세요.');if(!Number.isFinite(Number(p.run.scale))||p.run.scale<1||p.run.scale>400)throw Error('배율을 확인하세요.');}if(p.run.samplerOverride&&p.bindings.sampler?.length){const r=p.run;if(r.samplerCfg===''||!Number.isFinite(Number(r.samplerCfg))||r.samplerCfg<0||r.samplerCfg>100)throw Error('CFG는 0~100 범위로 입력하세요.');if(!Number.isInteger(r.samplerSteps)||r.samplerSteps<1||r.samplerSteps>10000)throw Error('스텝은 1~10000 정수로 입력하세요.');if(usesSeedValue(r.samplerSeedMode)&&(!Number.isSafeInteger(r.samplerSeed)||r.samplerSeed<0))throw Error('시드는 0 이상의 안전한 정수로 입력하세요.');}return p;}
function sizes(p){window.__size?.apply(p);const b=p.bindings,r=p.run,get=role=>{const field=b[role]?.find(v=>v.node);const v=field?p.graph[field.node].inputs[field.input]:null;return typeof v==='number'?v:0;};const scale=Number(r.sizeMultiplier)||1;if(workspace!=='inpaint'){const locked=window.__i2i?.outputSize?.(p);if(locked)return {width:locked.width,height:locked.height,scale:scale*100};}return {width:r.sizeOverride&&b.width?.some(v=>v.node)?Math.max(64,Math.round(r.width*scale/8)*8):get('width'),height:r.sizeOverride&&b.height?.some(v=>v.node)?Math.max(64,Math.round(r.height*scale/8)*8):get('height'),scale:scale*100};}
function capture(){const p=clone(current());window.__size?.apply(p,true);validateProfile(p);if(window.__specialWorkflow)p.specialInput=window.__specialWorkflow.capture(p);if(workspace!=='inpaint'&&window.__i2i)p.i2iInput=window.__i2i.capture(p);return clone(validateProfile(p));}
function negativeBase(p=current()){const b=p.bindings.negative?.find(v=>v.node);const value=b?p.graph[b.node]?.inputs[boundInputs(b)[0]]:'';return typeof value==='string'?value:'';}
function applyUpscale(p,graph){
 const mode=p.run.upscaleMode,enabled=mode==='turbo'||mode==='model',ratio=Number(p.run.upscaleRatio??2);
 if(enabled&&(!Number.isFinite(ratio)||ratio<1||ratio>8))throw Error('업스케일링 비율은 1~8 사이로 지정하세요.');
 if(mode==='model'&&(!p.run.upscaleModel||typeof p.run.upscaleModel!=='string'))throw Error('업스케일 모델을 선택하세요.');
 const outputs=(p.bindings.output||[]).map(b=>graph[b.node]).filter(n=>n&&Array.isArray(n.inputs.images));
 const applied=new Map();let index=0,loader;
 function add(node){let id;do{id='tagger_upscale_'+(++index);}while(graph[id]);graph[id]=node;return [id,0];}
 for(const output of outputs){
  let link=output.inputs.images;
  const existing=p.id==='builtin-anima-int8-turbo-x2'&&graph[link[0]]?.class_type==='ImageScaleBy'?graph[link[0]]:null;
  if(existing){if(mode==='turbo'){existing.inputs.scale_by=ratio;continue;}link=clone(existing.inputs.image);output.inputs.images=link;}
  if(!enabled)continue;
  const signature=JSON.stringify(link);if(applied.has(signature)){output.inputs.images=clone(applied.get(signature));continue;}
  let result;
  if(mode==='model'){
   loader=loader||add({class_type:'UpscaleModelLoader',inputs:{model_name:p.run.upscaleModel}});
   const upscaled=add({class_type:'ImageUpscaleWithModel',inputs:{upscale_model:clone(loader),image:clone(link)}});
   const s=sizes(p);
   result=add({class_type:'ImageScale',inputs:{image:upscaled,upscale_method:'lanczos',width:Math.max(1,Math.round(s.width*ratio)),height:Math.max(1,Math.round(s.height*ratio)),crop:'disabled'}});
  }else{
   const node={class_type:'ImageScaleBy',inputs:{upscale_method:'lanczos'}};
   node.inputs.image=clone(link);node.inputs.scale_by=ratio;result=add(node);
  }
  output.inputs.images=result;applied.set(signature,result);
 }
}
function build(p,positive,negative,iteration=0,incrementIteration=iteration){validateProfile(p);const graph=clone(p.graph),set=(role,value)=>{for(const b of p.bindings[role]||[])if(b.node)for(const input of boundInputs(b))graph[b.node].inputs[input]=value;};set('positive',positive);set('negative',negative);for(const node of Object.values(graph))if(node.inputs?.regex_pattern==='(.+)')node.inputs.regex_pattern='([\\s\\S]+)';if(p.run.pathOverride)for(const b of p.bindings.output||[])if(b.node&&b.input)graph[b.node].inputs[b.input]=p.run.savePath;
 if(p.run.sizeOverride){const s=sizes(p);if(p.bindings.width?.some(b=>b.node))set('width',s.width);if(p.bindings.height?.some(b=>b.node))set('height',s.height);}
 const selected=p.bindings.sampler?.[0]?.node,r=p.run;if(r.samplerOverride&&selected){graph[selected].inputs.cfg=r.samplerCfg;graph[selected].inputs.steps=r.samplerSteps;}
 applyTurboLora(p,graph);
 for(const [id,node]of Object.entries(graph)){
  const override=seedOverride(p,id);
  for(const key of seedKeys){
   const seed=node.inputs[key];
   if(typeof seed!=='number'&&!(override&&Object.hasOwn(node.inputs,key)))continue;
   const mode=override||p.seedModes?.[id+':'+key];
   if(override==='fixed')node.inputs[key]=r.samplerSeed;
   else if(mode==='randomize')node.inputs[key]=Math.floor(Math.random()*281474976710656);
   else if(mode==='increment'){
    const next=(override?r.samplerSeed:seed)+incrementIteration;
    if(!Number.isSafeInteger(next))throw Error('Increment 시드가 안전한 정수 범위를 벗어났습니다.');
    node.inputs[key]=next;
   }else if(mode==='decrement')node.inputs[key]=Math.max(0,seed-iteration);
  }
 }
 window.TaggerWorkflowInputs?.apply(p,graph,positive,sizes(p));
 if(p.i2iInput?.token)window.__i2i?.apply(p,graph);
 applyUpscale(p,graph);
 return codec.checkGraph(graph);
}
window.__workflow={get workspace(){return workspace;},switchWorkspace(name,profile){if(name===workspace)return;if(name==='inpaint'){poseState=state;workspace=name;let saved=userSettings.inpaintProfiles;try{saved=saved||JSON.parse(TaggerStore.getItem(workspaceKey())||'null');}catch{}state=saved?.profiles?.length?clone(saved):{version:1,updated:0,active:profile.id,profiles:[profile]};state.profiles=state.profiles.map(p=>p.id==='inpaint-default'&&p.builtin!==false&&!p.cropWorkflow?clone(profile):p);state.profiles.forEach(initializeRun);restoreSavedInpaintModelNames();}else{save();workspace='pose';state=poseState;}render();},save,capture,build,exportGraph,sizes,negativeBase,importJSON,validateProfile,current,render,seedOverride,usesSeedValue,incrementSequence,resetIncrement,checkSamplerCompatibility,definitions:()=>definitions};
buildComfyApiWorkflow=function(){const p=capture();return build(p,getWorkflowPromptText(),window.__negative.negativePrompt());};
getComfySizeConfig=function(){return sizes(current());};
// API JSON is the exact runnable export for any imported profile.
buildComfyUiWorkflow=function(){return buildComfyApiWorkflow();};
const applySettings=applySettingsVisualState;applySettingsVisualState=function(){const result=applySettings.apply(this,arguments);const incoming=userSettings[workspace==='inpaint'?'inpaintProfiles':'workflowProfiles'];if(incoming?.updated>state.updated&&incoming.profiles?.length){state=clone(incoming);if(workspace==='pose')ensureBuiltins();state.profiles.forEach(initializeRun);restoreSavedInpaintModelNames();dedupe();render();try{TaggerStore.setItem(workspaceKey(),JSON.stringify(state));}catch{}}return result;};
render();
})();

