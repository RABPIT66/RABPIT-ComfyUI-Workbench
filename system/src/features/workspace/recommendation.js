/* Shared presentation: prompt boundaries and score treatment follow existing groups. */
(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const $=id=>document.getElementById(id);
function band(raw){const root=window.__taggerBundle?.members?.(raw)?.[0]||window.__tagWeights?.decode?.(raw)?.tag||raw;return window.__selectionGuidance.category(root).band;}
function groupText(text){
 if(!userSettings.promptCategoryLineBreaks||userSettings.promptOutputStyle==='structured')return text;
 const keyOf=raw=>promptOrderKey(window.__taggerBundle?.members?.(raw)?.[0]||raw),owners=new Map((currentAutoPromptItems||[]).map(item=>[keyOf(item.raw),band(item.raw)]));
 // Dependency phrases belong to their logical row, even if their words look like another category.
 for(const item of currentAutoPromptItems||[])for(const piece of parseTagText(getPromptItemOutputText(item)))if(!owners.has(keyOf(piece)))owners.set(keyOf(piece),band(item.raw));
 const parts=parseTagText(text),lines=[];let previous=null;
 for(const part of parts){const key=owners.get(keyOf(part))||band(part);if(key!==previous)lines.push([]);lines.at(-1).push(part);previous=key;}
 return lines.map(tags=>tags.join(', ')).join(',\n');
}
const output=getPromptOutputText;getPromptOutputText=function(){return groupText(output.apply(this,arguments));};
const workflow=getWorkflowPromptText;getWorkflowPromptText=function(){return groupText(workflow.apply(this,arguments));};
const stateFrom=stateFromTags;stateFromTags=function(tags){const state=stateFrom.apply(this,arguments);state.selectionOrder=(tags||[]).flatMap(raw=>window.__taggerBundle?.members?.(raw)||[raw]).map(raw=>promptOrderKey(resolvePromptAliasToUiTag(raw))).filter(Boolean);return state;};
const save=formatPromptTextForSave;formatPromptTextForSave=function(){const text=save.apply(this,arguments);if(!userSettings.promptCategoryLineBreaks||userSettings.txtSaveFormat==='newline')return text;const grouped=groupText(text);return grouped?grouped+', ':'';};
// Direct custom fields can change without rebuilding the checkbox items.
const compose=composePromptWithCustomBoxes;composePromptWithCustomBoxes=function(){syncTagSelectionOrder(currentAutoPromptItems);return compose.apply(this,arguments);};
let discardQueued=false;
new MutationObserver(()=>{if(discardQueued)return;discardQueued=true;requestAnimationFrame(()=>{discardQueued=false;window.__autoRecommend.renderDiscards();});}).observe($('selectedDeckList'),{childList:true});
let scoreQueued=false;
function scores(){scoreQueued=false;for(const el of document.querySelectorAll('.tag-game-card-score')){const raw=el.textContent.replace(/,/g,''),match=raw.match(/[-+]?\d+(?:\.\d+)?/),value=match?Number(match[0]):NaN,tone=Number.isFinite(value)?value>=10?'high':value<.75?'low':'neutral':'neutral';if(el.dataset.scoreTone!==tone)el.dataset.scoreTone=tone;}}
function queue(){if(!scoreQueued){scoreQueued=true;requestAnimationFrame(scores);}}
new MutationObserver(records=>{if(records.some(r=>r.target.parentElement?.closest('.tag-game-card-score')||r.target.closest?.('.tag-game-card-score')||[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches('.tag-game-card,.tag-game-card-score')||n.querySelector('.tag-game-card-score')))))queue();}).observe(document.body,{childList:true,subtree:true,characterData:true});
const preview=renderGenerationPreview;renderGenerationPreview=function(){const result=preview.apply(this,arguments);window.__example.syncDisplayed();return result;};
const promptRender=renderPrompt;renderPrompt=function(){const result=promptRender.apply(this,arguments);window.__workspaceLayout.queueDeck();return result;};
window.__recommendation={groupText,band,scores};scores();renderPromptOutputText();window.__promptDocument?.refresh();
})();
