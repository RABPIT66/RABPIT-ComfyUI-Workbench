
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id),api=window.__workflow;
const quick=document.createElement('aside');quick.id='comfyQuick';quick.hidden=true;quick.setAttribute('aria-label','생성 설정');
quick.innerHTML='<div id="quickSettingsTabs" class="panel-tabs" role="tablist" aria-label="생성 설정 종류"><button type="button" id="quickComfyTab" role="tab" aria-selected="true" aria-controls="quickNormalPanel">ComfyUI 설정</button><button type="button" id="quickInpaintTab" role="tab" aria-selected="false" aria-controls="ipSettings" tabindex="-1">인페인트 설정</button></div>'+
 '<header><div><b id="quickSettingsTitle">ComfyUI 설정</b><small id="quickProfile"></small><small id="ipProfile" hidden></small></div><button id="quickClose" aria-label="생성 설정 닫기">×</button></header>'+
 '<div id="quickNormalPanel" class="quick-body" role="tabpanel" aria-labelledby="quickComfyTab"><div id="quickBindingState"><span id="quickPositive">포지티브</span><span id="quickNegative">네거티브</span><span id="quickSampler">KSampler</span></div><div id="quickRun"></div><div id="quickSamplerControls"></div><button id="quickAdvanced">고급 설정 · 노드 설정</button></div>';
document.body.append(quick);$('quickClose').hidden=true;$('quickRun').append($('wfRunControls'));$('quickSamplerControls').append(document.querySelector('.wf-sampler'));
const modal=document.querySelector('.workflow-modalLora');modal.classList.add('workflow-modalQuick');modal.querySelector('h2').textContent='ComfyUI 고급 설정';modal.querySelector('.wf-main-title h3').textContent='노드 연결';modal.querySelector('.wf-view-tabs').hidden=true;$('wfRunPanel').hidden=true;$('wfConnectPanel').hidden=false;modal.querySelector('.wf-side-title p').textContent='JSON 프로필과 연결할 노드를 설정합니다.';modal.querySelector('.wf-start span').textContent='빨간색 필수 항목을 연결하면 생성할 수 있습니다.';
modal.querySelector('.wf-main-title').append($('wfModelType'));
const originalTab=$('wfRunTab').onclick;$('wfRunTab').onclick=()=>{$('wfRunPanel').hidden=true;$('wfConnectPanel').hidden=false;};
const advancedOpen=setComfySettingsOpen;
function closeQuick(){quick.hidden=true;$('comfySettingsOpenBtn').classList.remove('active');}
const settingsTabs=[['generate',$('quickComfyTab')],['inpaint',$('quickInpaintTab')]];
function selectSettingsTab(mode){
 const inpaint=mode==='inpaint';
 const panel=$('ipSettings');if(!panel)return;
 $('quickNormalPanel').hidden=inpaint;panel.hidden=!inpaint;
 $('quickProfile').hidden=inpaint;$('ipProfile').hidden=!inpaint;
 if($('quickConnection'))$('quickConnection').hidden=inpaint;
 $('quickSettingsTitle').textContent=inpaint?'인페인트 설정':'ComfyUI 설정';
 for(const [key,tab]of settingsTabs){const selected=key===mode;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
 if(userSettings.generationSettingsTab!==mode){userSettings.generationSettingsTab=mode;persistUserSettings();}
}
for(const [mode,tab]of settingsTabs)tab.onclick=()=>selectSettingsTab(mode);
$('quickSettingsTabs').addEventListener('keydown',event=>{
 const index=settingsTabs.findIndex(([,tab])=>tab===event.target);
 if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();
 const [mode,tab]=settingsTabs[event.key==='Home'?0:event.key==='End'?1:1-index];
 selectSettingsTab(mode);tab.focus();
});
setComfySettingsOpen=function(open,mode){
 if(!open){if(!$('comfySettingsBackdrop').hidden)advancedOpen(false);else closeQuick();return;}
 if(!$('comfySettingsBackdrop').hidden)advancedOpen(false);
 window.__lora.open(false);setSidebarOpen('custom',false);window.__inpaint?.activateWorkflow(false);
 selectSettingsTab(mode||(userSettings.generationSettingsTab==='inpaint'?'inpaint':'generate'));
 quick.hidden=false;$('comfySettingsOpenBtn').classList.add('active');sync();
};
function openAdvanced(){advancedOpen(true);$('wfConnectPanel').hidden=false;$('wfRunPanel').hidden=true;table();sync();closeQuick();}
$('quickClose').onclick=closeQuick;$('quickAdvanced').onclick=()=>{window.__inpaint?.activateWorkflow(false);openAdvanced();};$('loraOpen').addEventListener('click',closeQuick);document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('comfySettingsBackdrop').hidden&&!quick.hidden)closeQuick();});
function valid(role){const p=api.current(),binding=p.bindings[role]?.[0],node=p.graph[binding?.node];if(!node)return false;if(window.TaggerWorkflowInputs.specialRoles[role])return window.TaggerWorkflowInputs.validSpecialBinding(p,role);if(role==='positive'&&window.TaggerWorkflowInputs.kind(p)==='moss')return node.class_type==='MOSSImageLayoutPrompt'&&binding.input==='prompt';if(role==='sampler')return Object.hasOwn(node.inputs,'cfg')&&Object.hasOwn(node.inputs,'steps');if(!binding.input)return role==='output';return binding.input==='__sdxl_text__'?Object.hasOwn(node.inputs,'text_g')&&Object.hasOwn(node.inputs,'text_l'):Object.hasOwn(node.inputs,binding.input);}
function table(){const host=$('wfBindings'),groups=[...host.querySelectorAll('.wf-binding-group')];if(!groups.length)return;const map=new Map(groups.map(g=>[g.dataset.roleInpaintSettings,g]));const grid=document.createElement('table');grid.className='wf-table';grid.innerHTML='<caption>노드 연결</caption><thead><tr><th>항목</th><th>연결할 노드</th><th>입력</th></tr></thead>';const body=document.createElement('tbody');grid.append(body);
 for(const [key,label,roles,required]of [['image','원본 이미지',['image'],false],['mask','마스크 이미지',['mask'],false],['positive','포지티브 프롬프트',['positive'],true],['negative','네거티브 프롬프트',['negative'],true],['sampler','KSampler',['sampler'],true],['refAdapter','REF adapter',['refAdapter'],true],['boundingBoxes','바운딩 박스',['boundingBoxes'],true],['output','저장 경로',['output'],false],['size','이미지 크기',['width','height'],false]]){if(!roles.some(r=>map.has(r)))continue;const tr=document.createElement('tr');tr.dataset.bindingRole=key;tr.dataset.required=String(required);const name=document.createElement('th');name.scope='row';name.textContent=key==='positive'&&window.TaggerWorkflowInputs.kind(api.current())==='moss'?'MOSS 레이아웃':label;const badge=document.createElement('small');badge.textContent=required?'필수':'선택';name.append(badge);const nodes=document.createElement('td'),inputs=document.createElement('td');for(const role of roles){const row=map.get(role)?.querySelector('.wf-binding-row');if(!row)continue;const selects=row.querySelectorAll('select');const nodeWrap=document.createElement('div'),inputWrap=document.createElement('div');if(roles.length===2){const label1=document.createElement('small'),label2=document.createElement('small');label1.textContent=label2.textContent=role==='width'?'너비':'높이';nodeWrap.append(label1);inputWrap.append(label2);}if(selects[0])nodeWrap.append(selects[0]);if(['sampler','refAdapter','boundingBoxes'].includes(role))inputWrap.textContent={sampler:'cfg · step · seed',refAdapter:'SnapRef v3 · 모드 · 강도 · Fidelity',boundingBoxes:'영역 · 태그 · 표시할 텍스트'}[role];else if(selects[1])inputWrap.append(selects[1]);nodes.append(nodeWrap);inputs.append(inputWrap);}tr.append(name,nodes,inputs);body.append(tr);}host.replaceChildren(grid);sync();
}
function sync(){const p=api.current(),missing=window.TaggerWorkflowInputs.requiredRoles(p).filter(role=>!valid(role));$('quickProfile').textContent=p.name;for(const [role,id]of [['positive','quickPositive'],['negative','quickNegative'],['sampler','quickSampler']]){$(id).classList.toggle('missingQuick',!valid(role));$(id).title=valid(role)?'연결됨':'필수 노드 연결이 없습니다';}
 const dimensions=valid('width')&&valid('height'),output=valid('output')&&!!p.bindings.output?.[0]?.input,sampler=valid('sampler');
 for(const[id,ok]of [['wfWidth',valid('width')],['wfHeight',valid('height')],['wfPath',output]])$(id).disabled=!ok;
 $('quickAdvanced').classList.toggle('missingQuick',!!missing.length||!dimensions||!output);$('quickAdvanced').title=missing.length?'필수 노드 연결을 완료하세요':'노드 연결 및 JSON 프로필 관리';
 for(const row of document.querySelectorAll('.wf-table tbody tr')){const role=row.dataset.bindingRole,ok=role==='size'?dimensions:valid(role);row.classList.toggle('missingQuick',!ok);row.querySelector('small').textContent=row.dataset.required==='true'?(ok?'필수':'필수 · 미연결'):(ok?'선택':'선택 · 미연결');}
}
for(const [id,toggle]of [['wfWidth','wfSizeOverride'],['wfHeight','wfSizeOverride'],['wfPath','wfPathOverride']])$(id).addEventListener('change',()=>{const el=$(toggle);if(!el.disabled&&!el.checked){el.checked=true;el.dispatchEvent(new Event('change'));}sync();});
const observer=new MutationObserver(()=>{table();sync();});observer.observe($('wfBindings'),{childList:true});$('wfBindings').addEventListener('change',()=>{sync();});window.addEventListener('workflow-profile-updated',()=>{sync();});
window.__quick={open:mode=>setComfySettingsOpen(true,mode),openAdvanced,sync,valid};table();sync();
})();

