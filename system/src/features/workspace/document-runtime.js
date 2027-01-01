(()=>{
 'use strict';if(!window.__taggerCoreReady)return;
 const $=id=>document.getElementById(id),panel=$('workspaceAssembly'),legacy=panel.querySelector('.assembly-work-card');
 // Selection, saved tags and generation share the existing serializer. Only the obsolete views are retired.
 const storage=document.createElement('div');storage.id='promptCompatibility';storage.hidden=true;storage.setAttribute('aria-hidden','true');storage.inert=true;storage.append(legacy);document.body.append(storage);
 $('workspaceEditTags').textContent='프롬프트 보기';
 document.querySelector('[data-setting-key="promptOutputStyle"]')?.closest('label')?.remove();
 userSettings.promptOutputStyle='single';
 const settings=applySettingsVisualState;applySettingsVisualState=function(){userSettings.promptOutputStyle='single';const result=settings.apply(this,arguments);refresh();return result;};
 panel.innerHTML='<section class="prompt-document"><header class="prompt-document-head"><div><h2>프롬프트</h2><p>선택한 태그를 입력 순서대로 확인하세요.</p></div><button type="button" id="promptTextCopy"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="6" width="10" height="12" rx="2"/><path d="M13 6V3H3v11h4"/></svg><span>복사</span></button></header><div class="prompt-document-body"><textarea id="promptTextDocument" readonly spellcheck="false" aria-label="현재 프롬프트 텍스트" placeholder="자세나 태그를 선택하면 여기에 표시됩니다."></textarea></div><footer class="prompt-document-footer"><span>쉼표로 구분된 태그 · 가중치 반영</span><span id="promptTextStatus" role="status" aria-live="polite"></span></footer></section>';
 const field=$('promptTextDocument'),copy=$('promptTextCopy'),status=$('promptTextStatus');
 function refresh(){if(!field)return;const value=String(getWorkflowPromptText()||'').trim();if(field.value!==value){const start=field.selectionStart,end=field.selectionEnd,top=field.scrollTop;field.value=value;if(document.activeElement===field)field.setSelectionRange(Math.min(start,value.length),Math.min(end,value.length));field.scrollTop=top;}copy.disabled=!value;}
 let queued=false;function queue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;refresh();});}
 const output=renderPromptOutputText;renderPromptOutputText=function(){const result=output.apply(this,arguments);queue();return result;};
 const observer=new MutationObserver(queue);observer.observe($('promptOutputText'),{childList:true,subtree:true,characterData:true});observer.observe($('promptPreview'),{attributes:true,attributeFilter:['data-value']});
 copy.addEventListener('click',async()=>{refresh();const value=field.value;if(!value)return;let copied=false;try{await navigator.clipboard.writeText(value);copied=true;}catch{field.focus();field.select();try{copied=document.execCommand('copy');}catch{}}
 status.textContent=copied?'복사했습니다.':'텍스트를 선택한 뒤 Ctrl+C로 복사하세요.';clearTimeout(copy._statusTimer);copy._statusTimer=setTimeout(()=>{status.textContent='';},2000);
 });
 window.__promptDocument={refresh};renderPromptOutputText();refresh();
})();
