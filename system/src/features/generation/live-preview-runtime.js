
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
 const sessionId=globalThis.crypto?.randomUUID?.()||('preview_'+Date.now()+'_'+Math.random().toString(36).slice(2));
 let stream=null,streamBase='',current=null,lastSubmit=0,hadPending=false,capability=null,capabilityAt=0,connection='idle';
 const controls=document.createElement('div');controls.className='live-preview-controls';controls.innerHTML='<label class="ui-switch"><span class="ui-switch-label">실시간 미리보기</span><input type="checkbox" id="comfyLivePreviewToggle"><span class="ui-switch-track"><span class="ui-switch-knob"></span></span></label><span id="livePreviewState" class="live-preview-state" role="status"></span>';document.querySelector('.generation-preview-head').append(controls);
 controls.querySelector('label').title='빠른 저해상도 미리보기 · 최대 초당 4회 · 설정은 다음 생성부터 적용됩니다.';
 const toggle=$('comfyLivePreviewToggle'),state=$('livePreviewState');
 function pending(){return generationPreviewItems.filter(item=>item.status==='pending'&&!item.cancelled);}
 function setState(text){if(state.textContent!==text)state.textContent=text;}
 function stop(){stream?.close();stream=null;streamBase='';current=null;connection='idle';$('comfyRunBtn').classList.remove('live-generating');}
 function syncToggle(){toggle.checked=userSettings.comfyLivePreview!==false;}
 toggle.addEventListener('change',()=>{setUserSetting('comfyLivePreview',toggle.checked);if(!toggle.checked){stop();renderGenerationPreview();setState('다음 생성부터 끔');}else setState('다음 생성부터 적용');});
 const apply=applySettingsVisualState;applySettingsVisualState=function(){const result=apply.apply(this,arguments);syncToggle();return result;};syncToggle();
 function statusLabel(item){const frame=item?.livePreview||current;const step=Number(frame?.step)||0,total=Number(frame?.total)||0;return total>0?`디노이즈 ${step} / ${total} · 저해상도`:'디노이즈 중 · 저해상도';}
 function putImage(container,selector,src,className){let img=container.querySelector(selector);if(!img){img=document.createElement('img');img.className=className;img.alt='생성 중 저해상도 미리보기';container.append(img);}if(img.getAttribute('src')!==src)img.src=src;return img;}
 function paint(){
   syncToggle();const rows=pending(),live=current&&rows.find(row=>row.promptId===current.prompt_id);if(live&&current.src)live.livePreview={...current};
   for(const item of rows){const frame=item.livePreview;if(!frame?.src)continue;const label=statusLabel(item);
    if(selectedGenerationPreviewId===item.id){const main=$('generationPreviewMain');let canvas=main.querySelector('.live-denoise-canvas');if(!canvas){main.replaceChildren();canvas=document.createElement('div');canvas.className='live-denoise-canvas';const badge=document.createElement('span');badge.className='live-denoise-label';canvas.append(badge);main.append(canvas);}putImage(canvas,'.live-denoise-image',frame.src,'live-denoise-image');canvas.querySelector('.live-denoise-label').textContent=label;}
    for(const root of [$('generationPreviewThumbs'),$('generatedDialogThumbs')]){const thumb=[...root?.querySelectorAll('[data-preview-id]')||[]].find(button=>button.dataset.previewId===item.id);if(thumb){thumb.classList.add('has-live-preview');putImage(thumb,'.live-thumb-image',frame.src,'live-thumb-image');const text=thumb.querySelector('.thumb-state');if(text)text.textContent=Number(frame.total)>0?frame.step+'/'+frame.total:'생성 중';}}
   }
   if(live&&current.src){$('comfyRunBtn').classList.add('live-generating');if(connection==='connected')setState(statusLabel(live));}
 }
 function packet(data){
   if(!toggle.checked||typeof data!=='object'||!data)return;
   connection=data.connection||connection;
   if(data.prompt_id&&current?.prompt_id!==data.prompt_id)current={prompt_id:data.prompt_id,src:'',step:0,total:0};
   if(data.prompt_id&&current){current={...current,...data};if(data.image&&['image/jpeg','image/png','image/webp'].includes(data.mime)&&data.image.length<=6*1024*1024){current.src='data:'+data.mime+';base64,'+data.image;}delete current.image;}
   if(connection==='reconnecting')setState('미리보기 재연결 중 · 완료 결과는 계속 확인합니다');else if(!current?.src)setState(connection==='connected'?'중간 이미지 대기 중':'미리보기 연결 중');
   paint();
 }
 function connect(base){if(stream&&streamBase===base)return;stop();streamBase=base;connection='connecting';stream=new EventSource('/api/comfy/preview/events?'+new URLSearchParams({session_id:sessionId,comfyui_address:base}));stream.addEventListener('preview',event=>{try{packet(JSON.parse(event.data));}catch(error){console.warn('미리보기 메시지를 해석할 수 없습니다.',error);}});stream.onerror=()=>{connection='reconnecting';setState('미리보기 연결 대기 · 완료 결과는 계속 확인합니다');};setState('미리보기 연결 중');}
 function requestOptions(base){lastSubmit=Date.now();hadPending=false;if(!toggle.checked)return{live_preview:false};
  // Preview readiness is optional; never block prompt submission on a capability probe.
  connect(base);return{live_preview:true,preview_session_id:sessionId};
 }

 const render=renderGenerationPreview;renderGenerationPreview=function(){const result=render.apply(this,arguments);paint();return result;};
 setInterval(()=>{const rows=pending();if(rows.length)hadPending=true;else if(stream&&(hadPending||Date.now()-lastSubmit>10000)){stop();setState('');}},1000);
 window.addEventListener('pagehide',stop);
 window.__livePreview={requestOptions,get connected(){return connection},get current(){return current},paint,stop};
})();

