
(()=>{
 'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
 const tabs=document.querySelector('.workspace-main-tabs');$('workAssemblyTab').textContent='프롬프트';$('workDictionaryTab').textContent='태그 사전';tabs.append($('workDictionaryTab'),$('workAssemblyTab'));
 // Keep the original preference control and its listeners, next to selected tags.
 const translation=$('tagTranslateToggle').closest('label');translation.classList.add('deck-translation-toggle');translation.title='태그 이름을 한국어로 표시';$('selectedDeckCount').hidden=true;document.querySelector('.selected-deck-head').append(translation);$('selectedDeckCount').setAttribute('aria-hidden','true');
 const hudButton=[...document.querySelectorAll('.example-head-actions .hud-toggle')].find(button=>button!==$('sourcePopupToggle'));
 const hudLabel=document.createElement('label');hudLabel.className='ui-switch hud-switch';hudLabel.innerHTML='<span class="ui-switch-label">HUD</span><input id="partHudToggle" type="checkbox" checked><span class="ui-switch-track"><span class="ui-switch-knob"></span></span>';hudButton.before(hudLabel);hudButton.hidden=true;const hudInput=$('partHudToggle');hudInput.checked=hudButton.getAttribute('aria-pressed')==='true';hudInput.addEventListener('change',()=>{if(hudInput.checked!==(hudButton.getAttribute('aria-pressed')==='true'))hudButton.click();});new MutationObserver(()=>{hudInput.checked=hudButton.getAttribute('aria-pressed')==='true';}).observe(hudButton,{attributes:true,attributeFilter:['aria-pressed']});
 document.querySelector('.reference-navigation-label')?.remove();
 $('allCardsOpenBtn')?.remove();$('allCardsSidebar')?.remove();const sidebar=setSidebarOpen;setSidebarOpen=function(name,open){if(name==='allcards')return;return sidebar.apply(this,arguments);};
 // Prompt editing shares the same restrained surfaces as the dictionary and selected rail.
 $('assemblyViewBtn').setAttribute('role','tab');$('autoPromptViewBtn').setAttribute('role','tab');$('assemblyViewBtn').setAttribute('aria-controls','assemblyViewPanel');$('autoPromptViewBtn').setAttribute('aria-controls','autoPromptViewPanel');
 function syncPromptTabs(){['assemblyViewBtn','autoPromptViewBtn'].forEach(id=>{const button=$(id);button.setAttribute('aria-selected',String(button.classList.contains('active')));});}
 new MutationObserver(syncPromptTabs).observe($('assemblyViewBtn'),{attributes:true,attributeFilter:['class']});syncPromptTabs();

})();

