(()=>{
'use strict';if(!window.__taggerCoreReady)return;const $=id=>document.getElementById(id);
const draw=$('autoRecommendRunBtn'),head=draw.closest('.auto-recommend-card').querySelector('.auto-recommend-card-head');head.classList.add('recommend-draw-head');head.append(draw);
const wd=document.querySelector('[data-setting-key="wdTagRecognition"]');wd.addEventListener('change',()=>setTimeout(async()=>{if(window.__inpaint?.active||window.__unsaved?.dirty()||currentIndex<0)return;const index=currentIndex;Object.keys(stateByFilename).forEach(key=>delete stateByFilename[key]);tagLoadPending=true;try{await loadIndex(index);}finally{tagLoadPending=false;}},0));
})();
