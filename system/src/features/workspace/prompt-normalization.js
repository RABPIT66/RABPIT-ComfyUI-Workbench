(()=>{
if(!window.__taggerCoreReady)return;
const workflow=getWorkflowPromptText;getWorkflowPromptText=function(){return workflow.apply(this,arguments).replace(/_/g,' ');};
const negative=window.__negative.negativePrompt;window.__negative.negativePrompt=function(){return negative.apply(this,arguments).replace(/\bscore_[123]\b|_/g,token=>token==='_'?' ':token);};
window.__automaticTags={tags:automaticPromptTags,isEligible:eligibleUncensored};
})();