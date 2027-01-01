
function setTagScore(element, info) {
  const value = info?.combinedLift;
  const valid = !!info && !info.zeroFallback && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  const score = valid ? Number(value) : null;
  element.textContent = valid ? `×${score.toFixed(2)}` : "";
  element.classList.add("score");
  element.classList.toggle("score-missing", !valid);
  element.classList.toggle("score-high", valid && score >= 10);
  element.classList.toggle("score-low", valid && score < 0.75);
}

window.TaggerFavoriteIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L3 9.6l6.2-.9z"/></svg>';

function getTagDisplayScore(tag){const info=getTagEstimateForDisplay(tag),value=info?.combinedLift;return info&&!info.zeroFallback&&value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?Number(value):null;}
function formatTagDisplayScore(tag){if(window.__cardManager?.isCustom(tag))return '-';const score=getTagDisplayScore(tag);return score===null?'—':'×'+score.toFixed(2);}
