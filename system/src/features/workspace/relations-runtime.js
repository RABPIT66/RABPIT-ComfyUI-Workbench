(()=>{
 'use strict';if(!window.__taggerCoreReady)return;
 const activate=activateTagEverywhere;activateTagEverywhere=function(tag){const canonical=canonicalPromptTag(tag);return canonical?activate.call(this,canonical):false;};
 const add=addCustomPromptTag;addCustomPromptTag=function(tag,options){const canonical=canonicalPromptTag(tag);return canonical?add.call(this,canonical,options):false;};
 const derive=stateFromTags;stateFromTags=function(tags){return derive.call(this,(tags||[]).map(canonicalPromptTag).filter(Boolean));};
 const apply=applyState;applyState=function(state){return apply.call(this,migrateTagData(state));};
 let cleaning=false;
 function cleanSelection(){
  if(cleaning)return;cleaning=true;
  try{
   for(const row of customRows){const value=canonicalPromptTag(row.tagInputEl.value);if(value!==row.tagInputEl.value){row.tagInputEl.value=value;if(!value)row.checkboxEl.checked=false;}}
   for(const id of ['customPromptTop','customPromptCharacter','customPromptBottom','customPromptNegative']){
    const field=document.getElementById(id);if(!field)continue;
    const tokens=parseTagText(field.value),mapped=tokens.map(canonicalPromptTag).filter(Boolean);
    if(JSON.stringify(tokens)!==JSON.stringify(mapped)){field.value=mapped.join(', ');userSettings[id]=field.value;}
   }
   if(window.__tagWeights?.weights){const map=window.__tagWeights.weights;for(const [key,value]of [...map]){const next=canonicalTag(key);if(next!==key){map.delete(key);if(next&&!map.has(normalizeTag(next)))map.set(normalizeTag(next),value);}}}
  }finally{cleaning=false;}
 }
 document.addEventListener('input',event=>{if(event.target.matches?.('.custom-tag,#customPromptTop,#customPromptCharacter,#customPromptBottom,#customPromptNegative'))cleanSelection();},true);
 const render=renderPrompt;renderPrompt=function(){cleanSelection();return render.apply(this,arguments);};
 renderPrompt();window.__promptDocument?.refresh();
})();
