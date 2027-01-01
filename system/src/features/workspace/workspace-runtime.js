(()=>{
'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
// Plain new tags start at 1.0; imported state and explicit weights stay intact.
const add=addCustomPromptTag;
addCustomPromptTag=function(raw,options){const decoded=window.__tagWeights.decode(raw),before=!!findAutoPromptItemByTag(decoded.tag);if(!before&&!decoded.explicit&&!tagLoadPending&&!window.__tagWeights.restoring)window.__tagWeights.clear(decoded.tag);return add.apply(this,arguments);};
const visible=getVisibleLabelForTag;getVisibleLabelForTag=function(raw){const base=window.__tagWeights.decode(raw).tag,translated=userSettings.customTagTranslations?.[normalizeTag(base)];return useTranslatedLabels()&&translated&&window.__customForms.isUnknown(base)?translated:visible.apply(this,arguments);};
const nav=$('referenceNavigation'),name=document.createElement('span');name.id='currentImageName';name.setAttribute('aria-label','작업 중인 이미지');nav.before(name);
function filename(){const value=currentFilename||'';name.textContent=value?(window.__unsaved?.markedName(value)||value):'-';name.title=value;}
new MutationObserver(filename).observe($('filenameTag'),{childList:true,characterData:true,subtree:true});filename();
window.__workspaceWorkspace={filename};
})();
