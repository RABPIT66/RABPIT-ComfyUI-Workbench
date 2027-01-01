/* No references to editor state: wildcard records are independent value objects. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
function validate(rows){
 if(!Array.isArray(rows)||rows.length>5000)throw Error('최대 5,000개의 템플릿으로 구성된 JSON 배열을 선택하세요.');
 const ids=new Set();
 return rows.map((r,i)=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.id!=='string'||!r.id.trim()||r.id.length>180||ids.has(r.id))throw Error(`${i+1}번: 고유한 id가 필요합니다.`);
  ids.add(r.id);
  if(!['builtin','user'].includes(r.source)||typeof r.name!=='string'||!r.name.trim()||r.name.length>120||(r.source==='builtin'&&(!Number.isInteger(r.safety)||r.safety<1||r.safety>4))||typeof r.enabled!=='boolean'||!Array.isArray(r.tags)||!r.tags.length||r.tags.length>5000||r.tags.some(t=>typeof t!=='string'||!t.trim()||t.length>2000)||typeof r.negativePrompt!=='string'||r.negativePrompt.length>100000)throw Error(`${i+1}번: 이름·종류·세이프티(1~4)·enabled·태그 배열·네거티브를 확인하세요.`);
  return {id:r.id,source:'user',name:r.name.trim(),...(typeof r.folder==='string'?{folder:r.folder}:r.source==='builtin'?{folder:'base-'+r.safety}:{}),...(Array.isArray(r.hashtags)?{hashtags:[...new Set(r.hashtags.filter(t=>typeof t==='string').map(t=>t.replace(/^#+/,'').trim().slice(0,120)).filter(Boolean))].slice(0,50)}:{}),enabled:r.enabled,tags:r.tags.map(t=>t.trim()),negativePrompt:r.negativePrompt};
 });
}
function eligible(rows,mask){return rows.filter(r=>r.enabled&&(r.source==='user'||mask[r.safety-1]===true));}
function bag(rows,count,random=Math.random){const out=[];while(out.length<count){const group=clone(rows);for(let i=group.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[group[i],group[j]]=[group[j],group[i]];}if(!group.length)break;out.push(...group.slice(0,count-out.length));}return out;}
const api={clone,validate,eligible,bag};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TaggerWildcardModel=api;
})(typeof window!=='undefined'?window:globalThis);
