/* Pure batch result composition; matching never changes the stored tag spelling. */
(()=>{'use strict';
function create({parse,decode,normalize}){
 const key=raw=>normalize(decode(String(raw)).tag.replace(/_/g,' '));
 function unique(values){const seen=new Set();return values.filter(raw=>{const k=key(raw);if(!k||seen.has(k))return false;seen.add(k);return true;});}
 function compose(result,{prefix='',exclude='',threshold=.22}={}){
  const blocked=new Set(parse(exclude).map(key)),limit=Math.max(.01,Math.min(1,Number(threshold)||.22));
  const analyzed=result?.scores?.length?result.scores.filter(row=>Number(row.score)>=limit).sort((a,b)=>b.score-a.score).flatMap(row=>parse(row.tag)):parse(result?.text||'');
  return unique([...parse(prefix),...analyzed]).filter(raw=>!blocked.has(key(raw)));
 }
 return {compose,key,unique};
}
window.TaggerWDBatchModel={create};
})();
