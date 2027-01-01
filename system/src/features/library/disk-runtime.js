(()=>{'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
const host=$('comfyQuick'),section=document.createElement('section');section.className='local-output';section.innerHTML='<label for="localOutputPath">ComfyUI output 폴더</label><div><input id="localOutputPath" placeholder="예: D:\\ComfyUI\\output" spellcheck="false"><button id="localOutputChoose" type="button">폴더 선택</button><button id="localOutputSave" type="button">적용</button></div><small>기록된 이미지는 이 폴더 하위에서 불러옵니다. ComfyUI가 꺼져 있어도 볼 수 있습니다.</small><p id="localOutputStatus" role="status"></p><label for="localLoraPath" style="margin-top:12px">ComfyUI LoRA 폴더</label><div><input id="localLoraPath" spellcheck="false"><button id="localLoraChoose" type="button">폴더 선택</button><button id="localLoraSave" type="button">적용</button></div><small>비워 두면 output의 상위 폴더에서 models/loras를 사용합니다.</small><p id="localLoraStatus" role="status"></p>';host.append(section);
const css=document.createElement('style');css.textContent='#comfyQuick .batch-count small{display:block!important;font-size:10px!important;line-height:1.4!important;margin-top:4px!important;color:#8eacbf!important}#comfyQuick .batch-count{min-height:55px!important}.local-output{margin:10px 12px;padding:10px 0 0;border-top:1px solid #355269;font-size:11px;color:#bad4e5}.local-output>label{display:block;margin-bottom:6px}.local-output>div{display:flex;gap:4px}.local-output input{min-width:0;flex:1;background:#102335;border:1px solid #446780;color:#d3e8f4;border-radius:4px;padding:6px;font-size:11px}.local-output button{border:1px solid #456e8c;border-radius:4px;background:#23445d;color:#d2e8f4;font-size:10px;padding:4px 6px}.local-output small{display:block;margin-top:6px;color:#8eacbf;font-size:10px;line-height:1.5}.local-output p{margin:5px 0 0;color:#7cd2b0;font-size:10px}.template-nav{display:none!important}#generationMeta dl{grid-template-columns:57px minmax(0,1fr)}#generationMeta [data-meta=date]{white-space:normal}';document.head.append(css);
function prune(){const cutoff=window.__logReset||0;if(!cutoff)return;for(let i=generationPreviewItems.length-1;i>=0;i--){const item=generationPreviewItems[i];if(item.status!=='pending'&&(item.finishedAt||item.startedAt||0)<=cutoff)generationPreviewItems.splice(i,1);}userSettings.generationFavorites=(userSettings.generationFavorites||[]).filter(item=>(item.finishedAt||item.startedAt||0)>cutoff);}
const renderDisk=renderGenerationPreview;renderGenerationPreview=function(){prune();return renderDisk.apply(this,arguments);};
const batchDisk=document.querySelector('[data-setting-key="comfyBatchCount"]')?.closest('label');if(batchDisk){batchDisk.classList.add('batch-count');const small=batchDisk.querySelector('small');if(small)small.style.setProperty('display','block','important');}
let busy=false;
function syncLora(info){
  if(!info)return;
  const input=$('localLoraPath');if(document.activeElement!==input)input.value=info.override||'';input.placeholder=info.effective||'output 기준 자동 설정';
  userSettings.loraRoot=info.effective||'';persistUserSettings();
  document.dispatchEvent(new CustomEvent('tagger:lora-root',{detail:info}));
}
window.__syncLoraRoot=syncLora;
async function roots(){try{const r=await TaggerIO.fetch('/api/comfy/local-roots'),data=await r.json();if(!r.ok||!data.ok)return;$('localOutputPath').value=data.roots?.output||'';userSettings.comfyImageRoots={...data.roots};syncLora(data.loras);window.__logReset=data.reset_at||0;
if(data.reset_at){await window.__history?.ready;prune();window.__templates.histories.clear();renderGenerationPreview();persistUserSettings();}
}catch{ $('localOutputStatus').textContent='로컬 이미지 설정에는 브릿지가 필요합니다.';}}
let saveQueue=Promise.resolve();
function save(choose,type='output'){const input=$(type==='loras'?'localLoraPath':'localOutputPath'),value=input.value;saveQueue=saveQueue.catch(()=>{}).then(()=>saveNow(choose,type,value));return saveQueue;}
async function saveNow(choose,type='output',value){
 busy=true;const lora=type==='loras',message=$(lora?'localLoraStatus':'localOutputStatus');
 try{const r=await TaggerIO.fetch('/api/comfy/local-root',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({root:value,type,choose})}),data=await r.json();
 if(!r.ok||!data.ok)throw Error(data.error||'폴더를 설정하지 못했습니다.');if(data.cancelled)return;
 syncLora(data.loras);
 if(lora){message.textContent=data.loras.override?'LoRA 경로를 저장했습니다.':'output 기준 자동 경로를 사용합니다.';return;}
 if(choose||$('localOutputPath').value===value)$('localOutputPath').value=data.root;userSettings.comfyImageRoots={...data.roots};persistUserSettings();message.textContent='output 및 관련 경로를 저장했습니다.';document.dispatchEvent(new Event('tagger:output-ready'));void window.TaggerOutput?.refresh();void window.__upscaleModels?.refresh(true);
 for(const img of document.querySelectorAll('img')){const src=img.getAttribute('src');if(src&&/\/api\/comfy\/(?:local-image|image)\?/.test(src)){const u=new URL(src,location.href);u.searchParams.set('_refresh',Date.now());img.src=u.pathname+u.search;}}
 }catch(e){message.textContent=e.message;}finally{busy=false;}
}
$('localOutputChoose').onclick=()=>save(true);$('localOutputSave').onclick=()=>save(false);
$('localLoraChoose').onclick=()=>save(true,'loras');$('localLoraSave').onclick=()=>save(false,'loras');var pathTimers=new Map();for(const type of ['output','loras']){const input=$(type==='loras'?'localLoraPath':'localOutputPath');const apply=()=>{clearTimeout(pathTimers.get(type));pathTimers.delete(type);return save(false,type);};input.addEventListener('input',()=>{clearTimeout(pathTimers.get(type));pathTimers.set(type,setTimeout(apply,600));});input.addEventListener('change',apply);input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void apply();}});$(type==='loras'?'localLoraSave':'localOutputSave').hidden=true;}
window.__localRoots={flush:async()=>{for(const [type,timer]of pathTimers){clearTimeout(timer);pathTimers.delete(type);save(false,type);}await saveQueue;}};
window.__localOutputReady=roots();
})();
