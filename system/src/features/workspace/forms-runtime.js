(()=>{
'use strict';if(!window.__taggerCoreReady)return;
const oldLabel=getVisibleLabelForTag,common=window.__dictionaryForms.commonExpressions;
getVisibleLabelForTag=function(raw){const tag=window.__tagWeights.decode(raw).tag,entry=common.find(row=>normalizeTag(row.tag)===normalizeTag(tag));return entry&&useTranslatedLabels()?entry.korLabel:oldLabel.apply(this,arguments);};
})();
