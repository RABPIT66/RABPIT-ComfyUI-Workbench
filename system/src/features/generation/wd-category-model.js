/* Project taxonomy first, Mexes/Danbooru slots as a documented fallback. */
(()=>{'use strict';
const normalize=value=>String(value||'').replace(/\\([()])/g,'$1').replace(/_/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
const forcedUnknown=new Set(['pointy ears','flat chest','collarbone','breasts','long pointy ears']);
const buckets=[['character','캐릭터'],['people','인물·인원'],['appearance','외형·머리·눈'],['pose','자세·동작'],['expression','표정·시선'],['body','신체부위·관련 표현'],['clothing','복장·장신구'],['equipment','소품·도구'],['scene','배경·구도'],['creature','생물·특징'],['bondage','구속'],['tentacles','촉수'],['style','스타일·메타'],['source','출처·작가'],['unknown','미분류']];
const projectBuckets={people:'people',basic:'pose',limbs:'pose',expression_view:'expression',interaction:'pose',genitals:'body',torso:'body',clothing:'clothing',animal:'creature',bondage:'bondage',tentacles:'tentacles',special:'scene'};
const slotLabels={hair:'머리 모양·색',eyes:'눈 특징',anatomy:'신체 부위·특징',demographics:'인원·인물 특성',outfit:'전체 복장',top:'상의',bottom:'하의',underwear:'속옷',headwear:'머리 장식·모자',eyewear:'안경·눈 장식',legwear:'양말·다리 복장',footwear:'신발',accents:'장신구·복장 세부',weapon:'무기',handheld:'손에 드는 소품',camera:'카메라·앵글',posture:'전신 자세',gesture:'제스처',expression:'표정',kinetic:'움직임',combat:'전투 동작',interaction:'상호작용',physiological:'생리·신체 반응',setting:'장소·배경',props:'환경 소품',atmosphere:'날씨·분위기',animal:'동물·생물',character:'캐릭터',copyright:'작품·출처',artist:'작가',style:'스타일',layout:'레이아웃',meta:'이미지 메타',unclassified:'분류 검토 필요'};
function slotBucket(category,slot){
 if(category==='appearance')return slot==='demographics'?'people':slot==='anatomy'?'body':'appearance';
 if(category==='clothing')return 'clothing';if(category==='equipment')return 'equipment';
 if(category==='pose')return slot==='expression'?'expression':slot==='camera'?'scene':'pose';
 if(category==='scenery')return 'scene';if(category==='creature')return 'creature';
 if(category==='other')return slot==='character'?'character':['copyright','artist'].includes(slot)?'source':slot==='unclassified'?'unknown':'style';
 return 'unknown';
}
function create({taxonomy=null,projectRows=[]}={}){
 const project=new Map();for(const row of projectRows){const key=normalize(row.tag);if(key&&!project.has(key))project.set(key,row);}
 function classify(tag){
  const key=normalize(tag);
  if(forcedUnknown.has(key))return {bucket:'unknown',categoryLabel:'미분류',subcategory:'신체부위 제외',source:'unknown',sourceLabel:'미분류',sourceDetail:'신체부위 분류에서 제외되어 미분류로 이동되었습니다.'};
  const known=project.get(key);
  if(known){const bucket=projectBuckets[known.category]||'project:'+known.category;return {bucket,categoryLabel:buckets.find(([id])=>id===bucket)?.[1]||known.categoryLabel||'프로젝트 분류',subcategory:[known.categoryLabel,known.subcategory].filter(Boolean).join(' · '),translation:known.translation||'',source:'project',sourceLabel:'프로젝트',sourceDetail:'프로젝트 사전: '+[known.categoryLabel,known.subcategory].filter(Boolean).join(' > ')};}
  const canonical=taxonomy?.tags&&Object.hasOwn(taxonomy.tags,key)?key:taxonomy?.aliases?.[key];
  const index=canonical!=null?taxonomy?.tags?.[canonical]:undefined;
  if(Number.isInteger(index)&&index>=0){const raw=taxonomy.slots[index],parts=String(raw||'').split(':'),bucket=slotBucket(parts[0],parts[1]);return {bucket,categoryLabel:buckets.find(([id])=>id===bucket)?.[1]||'미분류',subcategory:slotLabels[parts[1]]||parts[1]||'미분류',source:'mexes',sourceLabel:'Mexes',slot:raw,sourceDetail:'Mexes/Danbooru: '+raw+(canonical!==key?' (별칭: '+canonical+')':'')};}
  return {bucket:'unknown',categoryLabel:'미분류',subcategory:index===-1?'분류 검토 필요':taxonomy?'분류표에 없음':'분류표 미준비',source:index===-1?'review':'unknown',sourceLabel:index===-1?'검토 필요':'미분류',sourceDetail:index===-1?'Mexes needs_review — 확정 분류 없이 보존':'일치하는 분류가 없어 원문을 보존했습니다.'};
 }
 function group(entries){
  const groups=new Map();
  for(const [key,tag]of entries){const info=classify(tag);if(!groups.has(info.bucket))groups.set(info.bucket,{id:info.bucket,label:info.categoryLabel,rows:[]});groups.get(info.bucket).rows.push({key,tag,...info});}
  const rank=new Map(buckets.map(([id],i)=>[id,i]));
  return [...groups.values()].sort((a,b)=>(rank.get(a.id)??buckets.length-1)-(rank.get(b.id)??buckets.length-1)||a.label.localeCompare(b.label,'ko'));
 }
 return {classify,group};
}
window.TaggerWDCategoryModel={normalize,create};
})();
