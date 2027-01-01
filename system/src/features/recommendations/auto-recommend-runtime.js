
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;

  const AUTO_RECOMMEND_MIN_SCORE=0.75;
  const AUTO_RECOMMEND_TOP_K=5;
  const AUTO_RECOMMEND_EMPTY_BONUS=2;
  const AUTO_RECOMMEND_SEMEN_PENALTY=0.25;
  const CARD_HAND_SIZE=4;
  const temporaryRecommendationTagsRecommendations=new Set();
  const selectedCardMeta=new Map();
  const tagCardGameRecommendations=new window.TagCardGameEngine(CARD_HAND_SIZE);
  window.__temporaryRecommendationTags=temporaryRecommendationTagsRecommendations;

  let restoringState=false;
  const recommendSidebar=document.getElementById("autoRecommendSidebar");
  const recommendOpenBtn=document.getElementById("autoRecommendOpenBtn");
  const recommendCloseBtn=document.getElementById("autoRecommendCloseBtn");
  const recommendRunBtn=document.getElementById("autoRecommendRunBtn");
  const recommendClearBtn=document.getElementById("autoRecommendClearBtn");
  const recommendApplyBtn=document.getElementById("autoRecommendApplyBtn");
  const recommendStatus=document.getElementById("autoRecommendStatus");
  const recommendTagList=document.getElementById("autoRecommendTagList");
  const recommendTempCount=document.getElementById("autoRecommendTempCount");
  const recommendHand=document.getElementById("autoRecommendHand");
  const recommendHandCount=document.getElementById("autoRecommendHandCount");

  const COUNT_TAGS=["solo","1girl","2girls","3girls","4girls","5girls","1boy","2boys","3boys","4boys","5boys"];
  const RULE_MATCHERS={
    poseOrSolo:[{groupId:"pose_simple",sectionTitle:"체위"},{groupId:"pose_simple",sectionTitle:"일반 자세"}],
    characterCount:[{tags:COUNT_TAGS}],
    basicAngle:[{groupId:"angle_meta",bundleLabelIncludes:"좌우 앵글"}],
    verticalAngle:[{groupId:"angle_meta",bundleLabelIncludes:"상하 앵글"}],
    gaze:[{groupId:"angle_meta",sectionKey:"gaze_angle"}],
    expressionMood:[{groupId:"expression_meta",sectionTitle:"표정 분위기"}],
    faceDirection:[{groupId:"face_visibility",bundleKey:"face_direction"}],
    semenEffects:[TAG_DICTIONARY.assembly.blocks.genitals.rows.find(row=>row.key==="semen")?.matcher||{groupId:"detail_effects",subgroupName:"정액"}],
  };
  const INTERACTION_SUBGROUPS=[
    {key:"penetration_actions",label:"삽입 행위",matchers:[{groupId:"interaction",bundleKey:"penetration_actions"}]},
    {key:"fellatio_actions",label:"펠라치오",matchers:[{groupId:"interaction",bundleKey:"fellatio_actions"}]},
    {key:"cunnilingus_actions",label:"커널링구스",matchers:[{groupId:"interaction",bundleKey:"cunnilingus_actions"}]},
    {key:"hand_foot_actions",label:"핸드잡/풋잡",matchers:[{groupId:"interaction",bundleKey:"hand_foot_actions"}]},
    {key:"paizuri_actions",label:"파이즈리",matchers:[{groupId:"interaction",bundleKey:"paizuri_actions"}]},
    {key:"fingering_actions",label:"핑거링",matchers:[{groupId:"interaction",bundleKey:"fingering_actions"}]},
    {key:"frottage_actions",label:"비비기",matchers:[{groupId:"interaction",bundleKey:"frottage_actions"}]},
  ];
  const GENITAL_SUBGROUPS=[
    {key:"female_genital",label:"여성기",matchers:[{groupId:"genital_parts",bundleKey:"female_genital"}]},
    {key:"male_genital",label:"남성기",matchers:[{groupId:"genital_parts",bundleKey:"male_genital"}]},
    {key:"anal",label:"애널",matchers:[{groupId:"genital_parts",bundleKey:"anal"}]},
    {key:"clitoris",label:"음핵",matchers:[{groupId:"genital_parts",bundleKey:"clitoris"}]},
    {key:"urethra",label:"요도",matchers:[{groupId:"genital_parts",bundleKey:"urethra"}]},
  ];
  const CARD_ICON_KEY={
    basic:"basic",expression_view:"expression_view",interaction:"interaction",limbs:"limbs",torso:"torso",
    genitals:"genitals",clothing:"clothing",internal_view:"internal_view",special:"special",effects:"effects",
    creatures:"creatures",tentacles:"tentacles",bondage:"bondage",toys:"toys",animal:"animal"
  };

  let tagTextMetaIndex=null;
  function BuildTagTextMetaIndex(){
    if(tagTextMetaIndex) return tagTextMetaIndex;
    const index=new Map();
    (TAG_GROUPS||[]).forEach((group)=>{
      forEachGroupTagItem(group,(item)=>{
        const values=[];
        if(item?.tag) values.push(item.tag);
        if(item?.variant&&item?.base) values.push("arms "+item.base,"arm "+item.base);
        values.forEach((value)=>{
          const norm=normalizeTag(value);
          if(!norm||index.has(norm)) return;
          index.set(norm,{item,tag:value});
        });
      });
    });
    tagTextMetaIndex=index;
    return index;
  }
  function CardTextMeta(tag){
    const managed=window.__cardManager?.get(tag);if(managed)return {kor:managed.translation||tag,description:managed.description||managed.translation||""};
    const hit=BuildTagTextMetaIndex().get(normalizeTag(tag));
    const item=hit?.item || TAG_META_BY_NORM.get(normalizeTag(tag));
    const kor=item?String(getItemKoreanLabel(item,tag)||"").trim():String(getTranslatedTagLabel(tag,"")||"").trim();
    const desc=String(item?.desc||"").trim().split(/\n+/)[0]||"";
    return {kor,description:desc||kor||"한국어 설명 없음"};
  }
  function DisplayTagName(tag){ return String(formatTagToken(tag)||tag||"").replace(/_/g," "); }
  function TagArtFilenameSafe(name){
    return String(name||"")
      .replace(/:/g,"：")
      .replace(/</g,"gt+")
      .replace(/>/g,"gt-");
  }
  function TagArtCandidates(tag){
    const managed=window.__cardManager?.imageCandidates(tag);if(managed!==null&&managed!==undefined)return managed;
    const raw=String(tag||"").trim();
    // Only the bundled dictionary has tag art; imported/composed tags are text cards.
    const norm=normalizeTag(raw.replace(/_/g,' '));
    if(!BuildTagTextMetaIndex().has(norm)&&!TAG_META_BY_NORM.has(norm))return [];
    const token=String(formatTagToken(tag)||"").trim();
    const underscored=raw.replace(/\s+/g,"_");

    // Windows-safe aliases:
    //   :  -> ：
    //   <  -> gt+
    //   >  -> gt-
    const safeRaw=TagArtFilenameSafe(raw);
    const safeToken=TagArtFilenameSafe(token);
    const safeUnderscored=TagArtFilenameSafe(underscored);
    const hasWindowsUnsafe=/[:<>]/.test(raw);

    // For special-character tags, do not request legacy filenames that
    // cannot exist on Windows. This also avoids needless 404 console noise.
    const names=hasWindowsUnsafe
      ? [safeRaw,safeToken,safeUnderscored]
      : [safeRaw,safeToken,safeUnderscored,raw,token,underscored];

    return [...new Set(names.filter(Boolean))]
      .map((name)=>resolveProjectAssetUrl("tag_img/"+encodeURIComponent(name)+".png"));
  }

  function SelectedNorms(){
    const out=new Set();
    (getSelectedAssemblyItems?.()||[]).forEach((item)=>{const norm=normalizeTag(item?.raw||"");if(norm)out.add(norm);});
    parseTagText(getAutoPromptText?.()||"").forEach((tag)=>{const norm=normalizeTag(tag);if(norm)out.add(norm);});
    return out;
  }
  function CurrentSelectedRawTags(){
    const out=[];const seen=new Set();
    (getSelectedAssemblyItems?.()||[]).forEach((item)=>{const raw=String(item?.raw||"").trim();const norm=normalizeTag(raw);if(!norm||seen.has(norm))return;seen.add(norm);out.push(raw);});
    parseTagText(getAutoPromptText?.()||"").forEach((tag)=>{const raw=String(tag||"").trim();const norm=normalizeTag(raw);if(!norm||seen.has(norm))return;seen.add(norm);out.push(raw);});
    return out;
  }
  function GroupHasSelectedTag(group,selectedRawTags){ return (selectedRawTags||[]).some((tag)=>tagMatchesAnyBlockMatcher(tag,group.matchers||[])); }
  function ActiveBlocks(){
    const schemaBlocks=TAG_DICTIONARY?.assembly?.blocks||{};
    const activeKeys=Object.keys(schemaBlocks).filter((key)=>key&&key!=="misc"&&key!=="people");
    const blocks=[];
    [...new Set(activeKeys)].forEach((blockKey)=>{
      const schema=schemaBlocks[blockKey];
      if(!schema)return;
      const groups=(schema.rows||[]).map((row)=>({
        blockKey,
        blockLabel:String(schema.label||blockKey),
        key:String(row?.key||row?.label||"group"),
        label:String(row?.label||row?.key||"태그군"),
        matchers:row?.matcher?[row.matcher]:[],
      })).filter((group)=>group.matchers.length>0);
      if(groups.length) blocks.push({blockKey,blockLabel:String(schema.label||blockKey),accent:String(schema.accent||"114,161,255"),groups});
    });
    return blocks;
  }
  function HasMatch(selectedRawTags,matchers){ return (selectedRawTags||[]).some((tag)=>tagMatchesAnyBlockMatcher(tag,matchers||[])); }
  function FirstMatchedKey(tag,defs){ const hit=(defs||[]).find((def)=>tagMatchesAnyBlockMatcher(tag,def.matchers||[]));return hit?hit.key:""; }
  function OccupiedKeys(selectedRawTags,defs){ const out=new Set();(selectedRawTags||[]).forEach((tag)=>{const key=FirstMatchedKey(tag,defs);if(key)out.add(key);});return out; }
  function FilterReasonForCandidate(tag,selectedRawTags){
    if(!advancedAllowed(tag))return "고급 태그 설정이 꺼져 있습니다.";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.poseOrSolo)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.poseOrSolo))return"체위/단독자세는 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.characterCount)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.characterCount))return"인물 수는 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.basicAngle)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.basicAngle))return"기본 앵글은 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.verticalAngle)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.verticalAngle))return"상하 앵글은 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.gaze)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.gaze))return"시선은 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.expressionMood)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.expressionMood))return"표정 분위기는 하나만 사용";
    if(HasMatch(selectedRawTags,RULE_MATCHERS.faceDirection)&&tagMatchesAnyBlockMatcher(tag,RULE_MATCHERS.faceDirection))return"얼굴 방향은 하나만 사용";
    const limbGroups=getRecommendationBlockConfig("limbs")?.groups||[];
    const armMatchers=limbGroups.filter((group)=>["arms","one_arm"].includes(group.key)).flatMap((group)=>group.matchers||[]);
    const legMatchers=limbGroups.find((group)=>group.key==="legs")?.matchers||[];
    const expressionGroups=getRecommendationBlockConfig("expression")?.groups||[];
    const limits=[
      {label:"팔 형태",matchers:armMatchers,max:1},{label:"다리 형태",matchers:legMatchers,max:1},
      ...["eyes","mouth"].map((key)=>{const group=expressionGroups.find((item)=>item.key===key);return{label:group?.label||key,matchers:group?.matchers||[],max:2};}),
    ];
    for(const limit of limits){
      if(!tagMatchesAnyBlockMatcher(tag,limit.matchers))continue;
      const selectedInGroup=new Set((selectedRawTags||[]).filter((raw)=>tagMatchesAnyBlockMatcher(raw,limit.matchers)).map(normalizeTag));
      if(selectedInGroup.size>=limit.max)return`${limit.label}은 ${limit.max}개까지만 사용`;
    }
    const bondageGroups=getRecommendationBlockConfig("bondage")?.groups||[];
    const occupiedBondageGroup=bondageGroups.find((group)=>tagMatchesAnyBlockMatcher(tag,group.matchers||[])&&GroupHasSelectedTag(group,selectedRawTags));
    if(occupiedBondageGroup)return`구속 / ${occupiedBondageGroup.label}: 항목별로 하나만 사용`;
    const occupiedInteraction=OccupiedKeys(selectedRawTags,INTERACTION_SUBGROUPS);
    if(occupiedInteraction.size>0){const key=FirstMatchedKey(tag,INTERACTION_SUBGROUPS);if(key&&!occupiedInteraction.has(key))return"성행위는 이미 선택된 블록 내부에서만 추천";}
    const occupiedGenitals=OccupiedKeys(selectedRawTags,GENITAL_SUBGROUPS);
    if(occupiedGenitals.size>0){const key=FirstMatchedKey(tag,GENITAL_SUBGROUPS);if(key&&!occupiedGenitals.has(key))return"성기 태그는 이미 선택된 하위 블록 내부에서만 추천";}
    return"";
  }
  function CandidateBaseScore(tag){
    const info=getTagEstimateForDisplay(tag);
    let score=Number(info?.combinedLift||0);

    return Number.isFinite(score)?score:0;
  }
  let blockIndexSource=null,blockIndexSize=-1;
  const blockCandidateIndex=new Map();
  function BlockCandidates(block){
    if(blockIndexSource!==recommendationCandidateMap||blockIndexSize!==recommendationCandidateMap.size){
      blockIndexSource=recommendationCandidateMap;blockIndexSize=recommendationCandidateMap.size;blockCandidateIndex.clear();
    }
    if(!blockCandidateIndex.has(block.blockKey)){
      const rows=[];
      for(const [norm,entry] of recommendationCandidateMap){
        if(!entry?.tag||entry.groupId==='scene_background'||norm.startsWith('background-'))continue;
        const matchedGroups=block.groups.filter(group=>tagMatchesAnyBlockMatcher(entry.tag,group.matchers));
        if(matchedGroups.length)rows.push({norm,entry,matchedGroups});
      }
      blockCandidateIndex.set(block.blockKey,rows);
    }
    return blockCandidateIndex.get(block.blockKey);
  }
  function CandidatePoolForBlock(block,selectedNorms,selectedRawTags,excluded,isBlocked,eligibility){
    const occupancy=new Map();block.groups.forEach((group)=>occupancy.set(group.key,GroupHasSelectedTag(group,selectedRawTags)));
    const rows=[];
    for(const {norm,entry,matchedGroups} of BlockCandidates(block)){
      if(selectedNorms.has(norm)||excluded.has(norm)||isBlocked(norm))continue;
      if(!eligibility.has(norm))eligibility.set(norm,!FilterReasonForCandidate(entry.tag,selectedRawTags));
      if(!eligibility.get(norm))continue;
      const rawScore=CandidateBaseScore(entry.tag);
      const selectionScore=rawScore*(tagMatchesAnyBlockMatcher(entry.tag,RULE_MATCHERS.semenEffects)?AUTO_RECOMMEND_SEMEN_PENALTY:1);
      if(!Number.isFinite(selectionScore)||selectionScore<AUTO_RECOMMEND_MIN_SCORE)continue;
      const emptyGroups=matchedGroups.filter((group)=>!occupancy.get(group.key));
      const preferredGroup=emptyGroups[0]||matchedGroups[0];
      const emptyBonus=emptyGroups.length>0;
      rows.push({tag:entry.tag,norm,rawScore,adjustedScore:selectionScore*(block.blockKey==="effects"||emptyBonus?AUTO_RECOMMEND_EMPTY_BONUS:1),emptyBonus,rowLabel:preferredGroup?.label||"",block});
    }
    rows.sort((a,b)=>{const diff=b.rawScore-a.rawScore;if(Math.abs(diff)>1e-12)return diff;return String(a.tag).localeCompare(String(b.tag),undefined,{numeric:true});});
    const top=rows.slice(0,AUTO_RECOMMEND_TOP_K);
    return{block,top,totalScore:top.reduce((sum,item)=>sum+Math.max(0,Number(item.adjustedScore)||0),0)};
  }
  function ChooseWeighted(items){
    const total=(items||[]).reduce((sum,item)=>sum+Math.max(0,Number(item.adjustedScore)||0),0);if(!(total>0))return null;
    let cursor=Math.random()*total;for(const item of items){cursor-=Math.max(0,Number(item.adjustedScore)||0);if(cursor<=0)return item;}return items[items.length-1]||null;
  }
  function PickOne(excluded,isBlocked,virtualRawTags,usedBlockCounts){
    if(!recommendationData||!recommendationCandidateMap?.size)return{error:"추천 데이터가 없습니다."};
    const blocks=ActiveBlocks();if(!blocks.length)return{error:"추천 가능한 활성 태그 블록이 없습니다."};
    const selectedRawTags=[...CurrentSelectedRawTags(),...(virtualRawTags||[])];
    const selectedNorms=new Set(selectedRawTags.map(normalizeTag).filter(Boolean));
    const eligibility=new Map();
    const ranked=blocks.map((block)=>CandidatePoolForBlock(block,selectedNorms,selectedRawTags,excluded,isBlocked,eligibility)).filter((entry)=>entry.top.length&&entry.totalScore>0).sort((a,b)=>{
      const ca=usedBlockCounts?.get?.(a.block.blockKey)||0;
      const cb=usedBlockCounts?.get?.(b.block.blockKey)||0;
      const sa=a.totalScore/(1+ca*0.85);
      const sb=b.totalScore/(1+cb*0.85);
      const diff=sb-sa;
      if(Math.abs(diff)>1e-12)return diff;
      return String(a.block.blockLabel).localeCompare(String(b.block.blockLabel),undefined,{numeric:true});
    });
    const winner=ranked[0];if(!winner)return{error:`×${AUTO_RECOMMEND_MIN_SCORE.toFixed(2)} 이상 후보가 없습니다.`};
    const picked=ChooseWeighted(winner.top);if(!picked)return{error:"후보 확률 계산에 실패했습니다."};
    if(usedBlockCounts)usedBlockCounts.set(winner.block.blockKey,(usedBlockCounts.get(winner.block.blockKey)||0)+1);
    return{picked,winnerBlock:winner};
  }

  function CardCategory(picked){
    const managed=window.__cardManager?.get(picked?.tag);
    const blockKey=String(managed?.category||(managed?.custom?"custom_cards":"")||picked?.block?.blockKey||"basic");
    const schema=TAG_DICTIONARY?.assembly?.blocks?.[blockKey]||{};
    const iconKey=CARD_ICON_KEY[blockKey]||blockKey||"basic";
    const iconSrc=(typeof ASSEMBLY_CATEGORY_ICONS==="object"&&ASSEMBLY_CATEGORY_ICONS)?(ASSEMBLY_CATEGORY_ICONS[iconKey]||ASSEMBLY_CATEGORY_ICONS.basic):"";
    if(managed?.custom){const a=window.__cardManager.appearance(managed);return {blockKey:a.blockKey,label:a.categoryLabel,accent:a.accent,iconSrc:a.iconSrc};}
    return{
      blockKey,
      label:String(schema.label||picked?.block?.blockLabel||blockKey),
      accent:getPeopleTagTheme(picked?.tag)?.accent || String(schema.accent||picked?.block?.accent||"114,161,255"),
      iconSrc
    };
  }
  function CardRarityMeta(tag){
    if(window.__cardManager?.isCustom(tag))return{baselineProbability:null,rarity:"common"};
    const entry=recommendationCandidateMap?.get?.(normalizeTag(tag));
    if(!entry?.record)return{baselineProbability:null,rarity:"common"};
    const raw=getRecommendationCandidateBaseline(entry.record);
    const baseline=Number(raw);
    // Missing compact/dense baseline data used to fall back to 0, which could
    // falsely paint a card as Unique. Only a real positive probability may
    // participate in rarity classification.
    if(!Number.isFinite(baseline)||baseline<=0)return{baselineProbability:null,rarity:"common"};
    // Probabilities are fractions: 1%=0.01, 0.05%=0.0005, 0.01%=0.0001.
    if(baseline<0.0001)return{baselineProbability:baseline,rarity:"unique"};
    if(baseline<0.0005)return{baselineProbability:baseline,rarity:"epic"};
    if(baseline<0.01)return{baselineProbability:baseline,rarity:"rare"};
    return{baselineProbability:baseline,rarity:"common"};
  }
  function RelatedCardsForTag(tag){
    if(window.__cardManager?.isCustom(tag)||window.__cardManager?.isEnabled(tag)===false)return [];
    const norm=normalizeTag(tag);
    const seedEntry=recommendationSeedMap.get(norm);
    if(!seedEntry)return[];

    let allowed=null;
    try{
      const allCards=allCardsCache || BuildAllCardMeta();
      allowed=new Set((allCards||[]).map((card)=>card.norm));
    }catch{
      allowed=null;
    }

    const rows=[];
    for(const [candidateNorm,candidateEntry] of recommendationCandidateMap.entries()){
      if(candidateNorm===norm||!advancedAllowed(candidateEntry.tag))continue;
      if(allowed && !allowed.has(candidateNorm))continue;
      const relation=getCandidateRelation(seedEntry.record,candidateNorm,candidateEntry.record);
      if(!relation)continue;
      const lift=getRecommendationPairNumber(relation,"lift",0);
      if(!Number.isFinite(lift)||lift<=0)continue;
      const conditional=getRecommendationPairNumber(relation,"conditional_probability",0);
      const baseline=getRecommendationCandidateBaseline(candidateEntry.record);
      const meta=CardTextMeta(candidateEntry.tag);
      rows.push({
        tag:candidateEntry.tag,
        norm:candidateNorm,
        kor:meta.kor||"",
        lift,
        conditional:Number(conditional)||0,
        baseline:Number(baseline)||0
      });
    }
    rows.sort((a,b)=>{
      const d=b.lift-a.lift;
      if(Math.abs(d)>1e-12)return d;
      return String(a.tag).localeCompare(String(b.tag),undefined,{numeric:true});
    });
    return rows.slice(0,10);
  }

  function FormatProbability(value){
    const n=Number(value);
    if(!Number.isFinite(n)||n<0)return"-";
    const pct=n*100;
    if(pct===0)return"0%";
    if(pct<0.01)return`${pct.toFixed(4)}%`;
    if(pct<1)return`${pct.toFixed(2)}%`;
    return`${pct.toFixed(1)}%`;
  }

  function EscapeHtml(value){
    return String(value??"")
      .replace(/&/g,"&amp;")
      .replace(/</g,"&lt;")
      .replace(/>/g,"&gt;")
      .replace(/"/g,"&quot;")
      .replace(/'/g,"&#39;");
  }

  function MakeCardMeta(picked){
    const category=CardCategory(picked);
    const text=CardTextMeta(picked.tag);
    const rarity=CardRarityMeta(picked.tag);
    return{
      tag:picked.tag,norm:picked.norm,rawScore:Number(picked.rawScore)||0,adjustedScore:Number(picked.adjustedScore)||0,
      rowLabel:window.__cardManager?.get(picked.tag)?.category?category.label:picked.rowLabel||category.label,detailLabel:window.__cardManager?.get(picked.tag)?.category?category.label:picked.rowLabel||category.label,
      blockKey:category.blockKey,categoryLabel:category.label,accent:category.accent,iconSrc:category.iconSrc,
      kor:text.kor,description:text.description,baselineProbability:rarity.baselineProbability,rarity:rarity.rarity
    };
  }

  function PruneTempSet(){
    const selected=SelectedNorms();
    [...temporaryRecommendationTagsRecommendations].forEach((norm)=>{if(!selected.has(norm)){temporaryRecommendationTagsRecommendations.delete(norm);selectedCardMeta.delete(norm);}});
  }
  function SelectedScore(norm){return CandidateBaseScore(recommendationCandidateMap.get(norm)?.tag||norm);}
  function SelectedCardMeta(norm,raw){
    const saved=selectedCardMeta.get(norm);
    if(saved)return {...saved};
    const score=SelectedScore(norm);
    return MakeCardMeta({
      tag:raw,
      norm,
      rawScore:score,
      adjustedScore:score,
      rowLabel:""
    });
  }

  function IsCardSelected(tagOrNorm){
    const norm=normalizeTag(tagOrNorm||"");
    if(!norm)return false;
    return SelectedNorms().has(norm);
  }
  function ApplyCardSelectionState(cardEl,tagOrNorm){
    if(!cardEl)return false;
    const selected=IsCardSelected(tagOrNorm);
    cardEl.classList.toggle("selected",selected);
    cardEl.setAttribute("aria-pressed",String(selected));
    return selected;
  }

  function SelectCard(card,sourceCard=null){
    if(window.__specialWorkflow?.addSelectedTag(card?.tag))return true;
    const dictionary=window.__dictionary?.meta(card?.tag);if(dictionary)window.__dictionary.remember(dictionary);
    const normalizedCard=card
      ? {...card,norm:card.norm||normalizeTag(card.tag||"")}
      : null;
    if(!normalizedCard?.tag||!normalizedCard?.norm)return false;

    if(IsCardSelected(normalizedCard.norm)){
      ApplyCardSelectionState(sourceCard,normalizedCard.norm);
      return true;
    }

    temporaryRecommendationTagsRecommendations.add(normalizedCard.norm);
    selectedCardMeta.set(normalizedCard.norm,{...normalizedCard});

    // First use the real UI registry. If this tag is dictionary/search-only,
    // add it through the existing custom-tag path instead of silently failing.
    let ok=activateTagEverywhere(normalizedCard.tag);
    if(!ok){
      ok=addCustomPromptTag(normalizedCard.tag,{desc:normalizedCard.description||""});
    }

    if(!ok){
      temporaryRecommendationTagsRecommendations.delete(normalizedCard.norm);
      selectedCardMeta.delete(normalizedCard.norm);
      ApplyCardSelectionState(sourceCard,normalizedCard.norm);
      if(recommendStatus)recommendStatus.textContent=`${DisplayTagName(normalizedCard.tag)} 태그를 추가하지 못했습니다.`;
      return false;
    }

    RefreshTemporaryVisuals();
    ApplyCardSelectionState(sourceCard,normalizedCard.norm);
    if(recommendStatus)recommendStatus.textContent=`${DisplayTagName(normalizedCard.tag)} 카드를 선택했습니다.`;
    return true;
  }

  function DeselectCard(cardOrTag,sourceCard=null){
    if(window.__specialWorkflow?.removeSelectedTag(typeof cardOrTag==='string'?cardOrTag:cardOrTag?.tag))return true;
    const raw=String(
      typeof cardOrTag==="string" ? cardOrTag : (cardOrTag?.tag||cardOrTag?.norm||"")
    ).trim();
    const norm=normalizeTag(raw);
    if(!norm)return false;

    if(!IsCardSelected(norm)){
      ApplyCardSelectionState(sourceCard,norm);
      return true;
    }

    HideCardHoverPreview();

    // Custom/search-only tags are not owned by a normal checkbox registry.
    // Remove whichever prompt item actually owns the tag.
    const item=findAutoPromptItemByTag(raw);
    if(item)removeAutoPromptItem(item);
    else deactivateTagEverywhere(raw);

    temporaryRecommendationTagsRecommendations.delete(norm);
    selectedCardMeta.delete(norm);
    RefreshTemporaryVisuals();

    const deselected=!IsCardSelected(norm);
    ApplyCardSelectionState(sourceCard,norm);
    if(deselected && recommendStatus){
      recommendStatus.textContent=`${DisplayTagName(raw)} 카드 선택을 취소했습니다.`;
    }
    return deselected;
  }

  function ManagedCardMeta(card){
    const row=window.__cardManager?.get(card?.tag);if(!row)return card;
    return {...card,kor:row.translation,description:row.description,...window.__cardManager.appearance(row)};
  }
  function BuildStandaloneCardVisual(card){
    card=ManagedCardMeta(card);
    const dictionary=window.__dictionary?.meta(card?.tag);if(dictionary)return window.__dictionary.buildCard(dictionary,card);
    const palette=Object.values(TAG_DICTIONARY.assembly.blocks).find(schema=>schema.rows.some(row=>tagMatchesAnyBlockMatcher(card?.tag,[row.matcher])));
    if(palette&&!window.__cardManager?.get(card?.tag))card={...card,accent:palette.accent};
    const rarityMeta=card?.rarity?CardRarityMeta(card.tag):CardRarityMeta(card?.tag);
    const rarity=card?.rarity||rarityMeta.rarity||"common";
    const baseline=(card?.baselineProbability??rarityMeta.baselineProbability);

    const btn=document.createElement("button");
    btn.type="button";
    btn.className="tag-game-card tag-card-standalone-visual";
    btn.style.setProperty("--card-rgb",card?.accent||"114,161,255");
    btn.dataset.tag=card?.tag||"";
    const peopleTheme=getPeopleTagTheme(card?.tag);
    if(peopleTheme){btn.dataset.peopleTheme=peopleTheme.kind;btn.style.setProperty("--card-rgb",peopleTheme.accent);}
    btn.dataset.rarity=rarity;
    if(Number.isFinite(Number(baseline)))btn.dataset.baselineProbability=String(Number(baseline));
    btn.classList.add(`rarity-${rarity}`);
    btn._tagCardMeta=card;

    const cat=document.createElement("div");
    cat.className="tag-game-card-category";
    const iconWrap=document.createElement("span");
    iconWrap.className="tag-game-card-category-icon";
    if(card?.iconSrc){
      const icon=document.createElement("img");
      icon.src=card.iconSrc;
      icon.alt="";
      icon.setAttribute("aria-hidden","true");
      icon.addEventListener("error",()=>icon.remove(),{once:true});
      iconWrap.appendChild(icon);
    }
    const catText=document.createElement("span");
    catText.className="tag-game-card-category-label";
    catText.textContent=card?.detailLabel||card?.rowLabel||card?.categoryLabel||card?.blockKey||"태그군";
    cat.append(iconWrap,catText);

    const artShell=document.createElement("div");
    artShell.className="tag-game-card-art-shell";
    const art=document.createElement("img");
    art.className="tag-game-card-art";
    art.alt="";
    art.decoding="async";
    const artPlaceholder=document.createElement("div");
    artPlaceholder.className="tag-game-card-art-placeholder";
    if(card?.iconSrc){
      const watermark=document.createElement("img");
      watermark.src=card.iconSrc;
      watermark.alt="";
      watermark.setAttribute("aria-hidden","true");
      watermark.addEventListener("error",()=>watermark.remove(),{once:true});
      artPlaceholder.appendChild(watermark);
    }
    const artCandidates=TagArtCandidates(card?.tag||"");
    let artIndex=0;
    const tryArt=()=>{
      if(artIndex>=artCandidates.length){art.removeAttribute("src");return;}
      art.src=artCandidates[artIndex++];
    };
    art.addEventListener("load",()=>{art.classList.add("loaded");btn.classList.add("has-art");},{once:true});
    art.addEventListener("error",()=>{art.classList.remove("loaded");btn.classList.remove("has-art");tryArt();});
    tryArt();
    artShell.append(art,artPlaceholder);

    const name=document.createElement("div");
    name.className="tag-game-card-name";
    name.textContent=DisplayTagName(card?.tag||"");

    const body=document.createElement("div");
    body.className="tag-game-card-body";
    const kor=document.createElement("div");
    kor.className="tag-game-card-kor";
    kor.textContent=card?.kor||"";
    const desc=document.createElement("div");
    desc.className="tag-game-card-desc";
    renderTagDescriptionText(desc,card?.description||card?.kor||"상세 설명 없음");

    if(card?.kor&&(!card?.description||card.kor===card.description))desc.hidden=true;
    const copy=document.createElement("div");copy.className="tag-game-card-copy";copy.append(kor,desc);body.append(copy);

    const score=document.createElement("div");
    score.className="tag-game-card-score";
    score.textContent=formatTagDisplayScore(card.tag);

    btn.append(cat,artShell,name,body,score);
    addCardFrameLayer(btn);
    ApplyCardSelectionState(btn,card?.norm||card?.tag||"");
    window.__advanced?.decorateCard(btn,card?.tag);window.__cardManager?.decorateCard(btn,card?.tag);
    return btn;
  }

  function RenderSelectedSidebar(){
    PruneTempSet();
    const count=temporaryRecommendationTagsRecommendations.size;
    if(recommendTempCount)recommendTempCount.textContent=`선택 ${count}`;
    if(recommendClearBtn)recommendClearBtn.disabled=count===0;
    if(recommendApplyBtn)recommendApplyBtn.disabled=count===0;
    if(!recommendTagList)return;
    recommendTagList.innerHTML="";
    if(!count){const empty=document.createElement("span");empty.className="auto-recommend-empty";empty.textContent="선택한 카드가 없습니다.";recommendTagList.appendChild(empty);return;}
    [...temporaryRecommendationTagsRecommendations].sort((a,b)=>SelectedScore(b)-SelectedScore(a)).forEach((norm)=>{
      const entry=recommendationCandidateMap.get(norm);const raw=entry?.tag||selectedCardMeta.get(norm)?.tag||norm;
      const chip=document.createElement("span");
      chip.className="auto-recommend-temp-chip";
      chip.title=`${DisplayTagName(raw)} · 설정한 태그 삭제 방식로 선택 취소`;

      const label=document.createElement("span");
      label.className="auto-recommend-temp-label";
      label.textContent=DisplayTagName(raw);

      const score=document.createElement("span");
      score.className="score";
      score.textContent=`×${SelectedScore(norm).toFixed(2)}`;

      const remove=document.createElement("button");
      remove.type="button";
      remove.className="auto-recommend-temp-remove";
      remove.textContent="×";
      remove.title=`${DisplayTagName(raw)} 선택 취소`;
      remove.setAttribute("aria-label",remove.title);
      remove.addEventListener("pointerdown",(event)=>event.stopPropagation());
      remove.addEventListener("click",(event)=>{
        event.preventDefault();
        event.stopPropagation();
        deactivateTagEverywhere(raw);
        if(recommendStatus)recommendStatus.textContent=`${DisplayTagName(raw)} 선택을 취소했습니다.`;
      });

      chip.append(label,score,remove);
      recommendTagList.appendChild(chip);
    });
  }
  let CardHoverPreview=null;
  let CardHoverSource=null;
  let CardHoverRect=null;
  let HoverPointerTrackerInstalled=false;
  let CardHoverDetailButton=null;

  function HideCardHoverPreview(){
    if(CardHoverPreview){
      const doomed=CardHoverPreview;
      CardHoverPreview=null;
      CardHoverSource=null;
      CardHoverRect=null;
      if(CardHoverDetailButton){
        CardHoverDetailButton.remove();
        CardHoverDetailButton=null;
      }
      doomed.classList.remove("visible");
      window.setTimeout(()=>doomed.remove(),130);
    }else{
      CardHoverSource=null;
      CardHoverRect=null;
      if(CardHoverDetailButton){
        CardHoverDetailButton.remove();
        CardHoverDetailButton=null;
      }
    }
  }

  function PositionCardHoverPreview(source,preview){
    const rect=source.getBoundingClientRect();
    const width=160;
    const height=240;
    const margin=10;
    let left=rect.left + rect.width/2 - width/2;
    let top=rect.top + rect.height/2 - height/2 - 4;
    left=Math.max(margin,Math.min(window.innerWidth-width-margin,left));
    top=Math.max(margin,Math.min(window.innerHeight-height-margin,top));
    preview.style.left=`${Math.round(left)}px`;
    preview.style.top=`${Math.round(top)}px`;
    CardHoverRect={left,top,right:left+width,bottom:top+height};

    if(CardHoverDetailButton){
      const buttonSize=22;
      CardHoverDetailButton.style.left=`${Math.round(left+width/2-buttonSize/2)}px`;
      CardHoverDetailButton.style.top=`${Math.round(top+height/2-buttonSize/2)}px`;
    }
  }

  function TrackCardHoverPointer(event){
    if(!CardHoverPreview)return;
    if(!CardHoverSource?.isConnected){HideCardHoverPreview();return;}
    const r=CardHoverRect;
    if(!r)return;
    const pad=4;
    if(event.clientX<r.left-pad||event.clientX>r.right+pad||event.clientY<r.top-pad||event.clientY>r.bottom+pad){
      HideCardHoverPreview();
    }
  }

  function ShowCardHoverPreview(source, pointerHover=false){
    if(!source||source.disabled||!source.isConnected)return;
    if (source.closest("#tagCardDetailDialog,#autoRecommendHand") || source.dataset.hoverExpand === "false") return;
    if(CardHoverSource===source&&CardHoverPreview){CardHoverPreview.dataset.pointerHover=String(pointerHover);return;}
    HideCardHoverPreview();

    const clone=source.cloneNode(true);
    clone.classList.remove("draw-card-flash-out","draw-card-flash-in");
    clone.classList.add("tag-card-hover-preview");
    clone.dataset.pointerHover=String(pointerHover);
    if(source.closest("#autoRecommendHand,#allCardsGrid,#tagCardDetailDialog"))clone.dataset.imageContext="always";
    clone.removeAttribute("disabled");
    clone.removeAttribute("tabindex");
    clone.setAttribute("aria-hidden","true");
    clone.querySelector(".tag-game-card-flash")?.remove();
    clone.querySelector(".browser-card-detail-button")?.remove();

    document.body.appendChild(clone);
    CardHoverPreview=clone;
    CardHoverSource=source;

    const detailBtn=document.createElement("button");
    detailBtn.type="button";
    detailBtn.className="tag-card-hover-detail-button";
    detailBtn.textContent="+";
    detailBtn.title="카드 상세 보기";
    detailBtn.setAttribute("aria-label","카드 상세 보기");
    detailBtn.addEventListener("pointerdown",(event)=>event.stopPropagation());
    detailBtn.addEventListener("click",(event)=>{
      event.preventDefault();
      event.stopPropagation();
      const card=source._tagCardMeta || SelectedCardMeta(normalizeTag(source.dataset.tag||""),source.dataset.tag||"");
      OpenCardDetail(card,source);
    });
    document.body.appendChild(detailBtn);
    CardHoverDetailButton=detailBtn;

    PositionCardHoverPreview(source,clone);

    requestAnimationFrame(()=>{
      clone.classList.add("visible");
      detailBtn.classList.add("visible");
    });

    if(!HoverPointerTrackerInstalled){
      window.addEventListener("pointermove",TrackCardHoverPointer,true);
      window.addEventListener("scroll",HideCardHoverPreview,true);
      window.addEventListener("resize",HideCardHoverPreview);
      HoverPointerTrackerInstalled=true;
    }
  }

  let CardDetailDialog=null;
  function EnsureCardDetailDialog(){
    if(CardDetailDialog?.isConnected)return CardDetailDialog;
    const dialog=document.createElement("dialog");
    dialog.id="tagCardDetailDialog";
    dialog.className="tag-card-detail-dialog";
    dialog.setAttribute("aria-label","추천 태그 상세 보기");
    dialog.innerHTML=`
      <div class="tag-card-detail-shell">
        <button type="button" class="tag-card-detail-close" aria-label="상세 카드 닫기">×</button>
        <nav class="tag-card-click-history" aria-label="최근 클릭한 카드"></nav>
        <nav class="tag-card-category-nav" aria-label="태그 카테고리 이동"></nav>
        <div class="tag-card-detail-main">
          <section class="tag-card-detail-card-pane">
            <div class="tag-card-detail-stage"></div>
            <div class="tag-card-detail-nav" aria-label="상세 카드 순서 이동">
              <button type="button" class="tag-card-detail-nav-btn" data-card-detail-prev aria-label="이전 카드">◀</button>
              <span class="tag-card-detail-index">0/0</span>
              <button type="button" class="tag-card-detail-nav-btn" data-card-detail-next aria-label="다음 카드">▶</button>
            </div>
          </section>
          <section class="tag-card-detail-info" aria-label="추천 근거">
            <div class="tag-card-detail-info-head"></div>
            <div class="tag-card-detail-section">
              <div class="tag-card-detail-section-title">연관 카드 TOP 10 <span>P(B|A) / P(B)</span></div>
              <div class="tag-card-related-list"></div>
            </div>
          </section>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    dialog.querySelector(".tag-card-detail-close")?.addEventListener("click",()=>dialog.close());
    const fitDetail=()=>{
      if(!dialog.open)return;
      const list=dialog.querySelector(".tag-card-related-list");
      const style=getComputedStyle(list);
      const padX=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
      const padY=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
      const gapX=parseFloat(style.columnGap)||10,gapY=parseFloat(style.rowGap)||10;
      const width=list.clientWidth-padX,height=Math.max(260,list.clientHeight-padY);
      if(width>0 && height>0){
        const tileWidth=Math.max(1,Math.min(138,(width-gapX*4)/5,((height-gapY)/2-14)/1.5));
        dialog.style.setProperty("--detail-tile-width",tileWidth+"px");
        dialog.style.setProperty("--detail-tile-scale",String(tileWidth/123));
      }
      const stage=dialog.querySelector(".tag-card-detail-stage");
      const pane=dialog.querySelector(".tag-card-detail-card-pane");
      if(getComputedStyle(pane).display==="flex" && pane.clientHeight){
        const nav=dialog.querySelector(".tag-card-detail-nav");
        const paneStyle=getComputedStyle(pane);
        const gap=parseFloat(paneStyle.rowGap)||10;
        const remaining=pane.clientHeight-nav.offsetHeight-gap;
        stage.style.setProperty("height",Math.max(1,Math.min(440,remaining))+"px","important");
      } else stage.style.removeProperty("height");
      if(stage.clientWidth && stage.clientHeight){
        dialog.style.setProperty("--detail-main-scale",String(Math.min(2.05,stage.clientWidth/123,stage.clientHeight/184.5)));
      }
    };
    new ResizeObserver(()=>requestAnimationFrame(fitDetail)).observe(dialog);
    window.addEventListener("resize",()=>requestAnimationFrame(fitDetail));
    dialog.__fitDetail=fitDetail;

    dialog.querySelector("[data-card-detail-prev]")?.addEventListener("click",()=>NavigateDetail(-1));
    dialog.querySelector("[data-card-detail-next]")?.addEventListener("click",()=>NavigateDetail(1));
    let wheelTotal=0,wheelTime=0;
    dialog.querySelector('.tag-card-detail-card-pane').addEventListener('wheel',event=>{if(event.ctrlKey||!event.deltaY)return;event.preventDefault();const now=performance.now();if(now-wheelTime>220)wheelTotal=0;wheelTotal+=event.deltaY;wheelTime=now;if(Math.abs(wheelTotal)>=45){NavigateDetail(Math.sign(wheelTotal));wheelTotal=0;}},{passive:false});
    dialog.addEventListener('keydown',event=>{if(/INPUT|TEXTAREA|SELECT/.test(event.target.tagName))return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();NavigateDetail(event.key==='ArrowRight'?1:-1);}});

    dialog.addEventListener("click",(event)=>{if(event.target===dialog)dialog.close();});
    CardDetailDialog=dialog;
    return dialog;
  }
  let DetailCatalogCache=null;
  let DetailCurrentIndex=-1;

  function DetailCatalog(){
    if(!DetailCatalogCache?.length){
      const source=allCardsCache?.length?allCardsCache:BuildAllCardMeta();
      const order=Object.keys(TAG_DICTIONARY?.assembly?.blocks||{}),rank=new Map(order.map((key,i)=>[key,i]));
      DetailCatalogCache=(source||[]).map((card,index)=>({...card,__catalogOrder:index})).sort((a,b)=>(rank.get(a.blockKey)??order.length)-(rank.get(b.blockKey)??order.length)||a.__catalogOrder-b.__catalogOrder);
    }
    return DetailCatalogCache||[];
  }

  function DetailIndexForCard(card){
    const norm=normalizeTag(card?.norm||card?.tag||"");
    if(!norm)return -1;
    return DetailCatalog().findIndex((item)=>normalizeTag(item?.norm||item?.tag||"")===norm);
  }

  function UpdateDetailNav(card){
    const dialog=CardDetailDialog;
    if(!dialog)return;
    const catalog=DetailCatalog();
    const index=DetailIndexForCard(card);
    DetailCurrentIndex=index;
    const label=dialog.querySelector(".tag-card-detail-index");
    const prev=dialog.querySelector("[data-card-detail-prev]");
    const next=dialog.querySelector("[data-card-detail-next]");
    if(label)label.textContent=index>=0?`${index+1}/${catalog.length}`:`-/ ${catalog.length}`;
    if(prev)prev.disabled=index<=0;
    if(next)next.disabled=index<0||index>=catalog.length-1;
  }

  function RenderDetailCategories(card){
    const nav=CardDetailDialog.querySelector('.tag-card-category-nav'),catalog=DetailCatalog();
    const groups=new Map();catalog.forEach((entry,index)=>{const key=entry.blockKey||'misc';if(!groups.has(key))groups.set(key,{label:entry.categoryLabel||entry.rowLabel||'기타',index,accent:entry.accent||'126,142,162'});});
    const signature=[...groups].map(([key,g])=>key+':'+g.index).join('|');
    if(nav.dataset.catalog!==signature){nav.replaceChildren();nav.dataset.catalog=signature;for(const [key,g]of groups){const button=document.createElement('button');button.type='button';button.className='recommend-tab';button.dataset.category=key;button.style.setProperty('--category-accent',g.accent);button.textContent=g.label;button.onclick=()=>OpenCardDetail(catalog[g.index]);nav.append(button);}}
    for(const button of nav.children){const active=button.dataset.category===(card.blockKey||'misc');button.classList.toggle('active',active);button.setAttribute('aria-current',active?'true':'false');}
  }

  function NavigateDetail(delta){
    const catalog=DetailCatalog();
    const nextIndex=DetailCurrentIndex+Number(delta||0);
    if(nextIndex<0||nextIndex>=catalog.length)return;
    const card=catalog[nextIndex];
    OpenCardDetail(card,null);
  }

  const clickedDetailCards=[];
  function renderClickedDetails(dialog,active){
    const nav=dialog.querySelector('.tag-card-click-history');
    nav.replaceChildren();
    for(const card of clickedDetailCards){
      const button=document.createElement('button');button.type='button';button.textContent=DisplayTagName(card.tag);button.title=button.textContent;
      button.setAttribute('aria-current',String(normalizeTag(card.tag)===normalizeTag(active.tag)));
      button.onclick=()=>OpenCardDetail(card,null,true);nav.append(button);
    }
  }
  function AttachCardDetailButton(visual,card){
    const detail=document.createElement('span');
    detail.className='browser-card-detail-button';
    detail.textContent='+';
    detail.tabIndex=0;
    detail.setAttribute('role','button');
    detail.setAttribute('aria-label','카드 상세 보기');
    const open=event=>{event.preventDefault();event.stopPropagation();OpenCardDetail(card,visual);};
    detail.addEventListener('click',open);
    detail.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')open(event);});
    visual.append(detail);
  }
  function OpenCardDetail(card,sourceCard=null,clicked=!!sourceCard){
    card=window.__dictionary?.enrich(card)||card;
    if(!card)return;
    HideCardHoverPreview();
    const dialog=EnsureCardDetailDialog();
    if(clicked){
      const key=normalizeTag(card.tag),index=clickedDetailCards.findIndex(item=>normalizeTag(item.tag)===key);
      if(index>=0)clickedDetailCards.splice(index,1);
      clickedDetailCards.unshift(card);clickedDetailCards.length=Math.min(10,clickedDetailCards.length);
    }
    renderClickedDetails(dialog,card);
    const stage=dialog.querySelector(".tag-card-detail-stage");
    const infoHead=dialog.querySelector(".tag-card-detail-info-head");
    const relatedList=dialog.querySelector(".tag-card-related-list");

    stage.replaceChildren();

    const scaleWrap=document.createElement("div");
    scaleWrap.className="tag-card-detail-scale";
    const clone=sourceCard?sourceCard.cloneNode(true):BuildStandaloneCardVisual(card);
    clone.classList.remove("draw-card-flash-out","draw-card-flash-in","tag-card-hover-preview","tag-card-related-card","tag-card-standalone-visual");
    clone.classList.add("tag-card-detail-preview-card");
    const detailCopy=clone.querySelector('.tag-game-card-copy');if(detailCopy)detailCopy.replaceWith(...detailCopy.childNodes);
    for(const property of ["transform","zoom","filter"])clone.style.removeProperty(property);
    clone._tagCardMeta=card;
    clone.title="좌클릭 길게 누르기: 태그 추가 · 우클릭 길게 누르기: 태그 삭제";
    clone.querySelector(".browser-card-detail-button")?.remove();
    ApplyCardSelectionState(clone,card?.norm||card?.tag||"");
    clone.removeAttribute("disabled");
    clone.removeAttribute("tabindex");
    clone.setAttribute("aria-hidden","true");
    clone.querySelector(".tag-game-card-flash")?.remove();
    scaleWrap.appendChild(clone);
    stage.appendChild(scaleWrap);

    const related=RelatedCardsForTag(card.tag);
    UpdateDetailNav(card);
    RenderDetailCategories(card);

    infoHead.innerHTML="";
    const title=document.createElement("div");
    title.className="tag-card-detail-tag-title";
    title.textContent=DisplayTagName(card.tag);
    const explanation=document.createElement("section");
    explanation.className="tag-card-detail-description";
    const heading=document.createElement("div");heading.className="tag-card-detail-description-title";heading.textContent="태그 설명";
    const text=document.createElement("p");text.className="tag-card-detail-description-text";
    renderTagDescriptionText(text,getTagDetailDescription(card.tag) || card.description || "설명이 아직 작성되지 않았습니다.");
    window.__advanced?.appendWarning(text,card.tag);
    explanation.append(heading,text);
    const descriptionSlot=document.createElement("div");
    descriptionSlot.className="tag-card-detail-description-slot";
    descriptionSlot.append(explanation);
    infoHead.append(title,descriptionSlot);

    relatedList.replaceChildren();
    if(!related.length){
      const empty=document.createElement("div");
      empty.className="tag-card-detail-empty";
      empty.textContent="이 태그를 seed로 사용할 수 있는 직접 연관 카드 데이터가 없습니다.";
      relatedList.appendChild(empty);
    }else{
      const catalogMap=new Map(DetailCatalog().map((item)=>[normalizeTag(item.norm||item.tag||""),item]));
      related.forEach((item,index)=>{
        const base=catalogMap.get(item.norm);
        const relatedCard=base
          ? {...base}
          : MakeCardMeta({
              tag:item.tag,
              norm:item.norm,
              rawScore:item.lift,
              adjustedScore:item.lift,
              rowLabel:""
            });
        relatedCard.rawScore=item.lift;
        relatedCard.adjustedScore=item.lift;
        relatedCard.relatedLift=item.lift;
        relatedCard.relatedConditional=item.conditional;
        relatedCard.relatedBaseline=item.baseline;

        const wrap=document.createElement("div");
        wrap.className="tag-card-related-card-wrap";
        wrap.dataset.rank=String(index+1);

        const visual=BuildStandaloneCardVisual(relatedCard);
        visual.classList.remove("tag-card-standalone-visual");
        visual.classList.add("tag-card-related-card");
        visual._tagCardMeta=relatedCard;
        visual.disabled=false;
        visual.removeAttribute("aria-hidden");
        ApplyCardSelectionState(visual,relatedCard.norm||relatedCard.tag);

        const scoreEl=visual.querySelector(".tag-game-card-score");
        if(scoreEl)scoreEl.textContent=`×${item.lift.toFixed(2)}`;

        visual.title=`P(B|A) ${FormatProbability(item.conditional)} · P(B) ${FormatProbability(item.baseline)} · lift ×${item.lift.toFixed(2)}`;
        visual.addEventListener("click",(event)=>{
          event.preventDefault();
          OpenCardDetail(relatedCard,visual);
        });

        const stats=document.createElement("div");
        stats.className="tag-card-related-card-stats";
        stats.innerHTML=`<span><b>P(B|A)</b> ${FormatProbability(item.conditional)}</span><span><b>P(B)</b> ${FormatProbability(item.baseline)}</span>`;

        wrap.append(visual,stats);
        relatedList.appendChild(wrap);
      });
    }

    if(!dialog.open)dialog.showModal();
    requestAnimationFrame(()=>dialog.__fitDetail?.());
  }

  function RenderDiscards(){
    const list=document.getElementById('discardTagList');
    if(restoringState||!list||!window.__workspaceLayout?.buildTagRow)return;
    const selected=new Set([...SelectedNorms(),...(window.__workspaceLayout.outputTokens?.()||[]).map(tag=>normalizeTag(window.__tagWeights?.decode?.(tag)?.tag||tag))]);
    tagCardGameRecommendations.pruneDiscards(norm=>selected.has(norm));
    const scroll=document.getElementById('workspaceCards'),top=scroll.scrollTop;
    window.__deck?.hideHover();list.replaceChildren();
    const catalog=new Map(tagCardGameRecommendations.discardHistory.map(card=>[card.norm,card]));
    tagCardGameRecommendations.discardHistory.forEach((card,index)=>{
      if(!advancedAllowed(card.tag))return;
      const row=window.__workspaceLayout.buildTagRow(card.tag,index,catalog,{onAdd:()=>SelectCard(card)});
      list.append(row);
    });
    const clear=document.getElementById('discardClear');if(clear)clear.disabled=!tagCardGameRecommendations.discardHistory.length;
    scroll.scrollTop=top;
    if(!list.children.length){const empty=document.createElement('li');empty.className='selected-deck-empty';empty.textContent='버린 카드가 없습니다.';list.append(empty);}
  }
  function RenderHand(){
    RenderDiscards();
    HideCardHoverPreview();
    recommendHandCount?.remove();
    if(!recommendHand)return;
    recommendHand.innerHTML="";
    if(!tagCardGameRecommendations.hand.length){const empty=document.createElement("span");empty.className="auto-recommend-empty";empty.textContent="새 태그 뽑기를 눌러 4장의 추천 태그를 받으세요.";recommendHand.appendChild(empty);return;}
    const actualSelected=SelectedNorms();
    tagCardGameRecommendations.hand.forEach((card,index)=>{
      if(!advancedAllowed(card.tag))return;
      card=ManagedCardMeta(card);
      const palette=Object.values(TAG_DICTIONARY.assembly.blocks).find(schema=>schema.rows.some(row=>tagMatchesAnyBlockMatcher(card.tag,[row.matcher])));
      if(palette&&!window.__cardManager?.get(card?.tag))card={...card,accent:palette.accent};
      const isTemp=temporaryRecommendationTagsRecommendations.has(card.norm);
      const isApplied=!isTemp&&actualSelected.has(card.norm);
      const rarityMeta=card.rarity?CardRarityMeta(card.tag):CardRarityMeta(card.tag);
      const rarity=card.rarity||rarityMeta.rarity||"common";
      const baseline=(card.baselineProbability??rarityMeta.baselineProbability);
      const btn=document.createElement("button");btn.type="button";btn.className="tag-game-card";btn.style.setProperty("--card-rgb",card.accent||"114,161,255");btn.dataset.tag=card.tag;btn.dataset.drawOrder=String(index+1);btn.dataset.rarity=rarity;
      const peopleTheme=getPeopleTagTheme(card.tag);
      if(peopleTheme){btn.dataset.peopleTheme=peopleTheme.kind;btn.style.setProperty("--card-rgb",peopleTheme.accent);}
      btn._tagCardMeta=card;
      if(Number.isFinite(Number(baseline)))btn.dataset.baselineProbability=String(Number(baseline));
      btn.classList.add(`rarity-${rarity}`);
      addCardFrameLayer(btn);
      btn.classList.toggle("selected",isTemp);btn.classList.toggle("applied",isApplied);btn.setAttribute("aria-pressed",String(isTemp||isApplied));
      const baselineText=Number.isFinite(Number(baseline))?` · baseline ${(Number(baseline)*100).toFixed(Number(baseline)<0.001?4:2)}%`:"";
      btn.title=`${card.categoryLabel||"태그"} · ${card.detailLabel||card.rowLabel||"태그군"}${baselineText}`;

      const cat=document.createElement("div");cat.className="tag-game-card-category";
      const iconWrap=document.createElement("span");iconWrap.className="tag-game-card-category-icon";
      if(card.iconSrc){const icon=document.createElement("img");icon.src=card.iconSrc;icon.alt="";icon.setAttribute("aria-hidden","true");icon.addEventListener("error",()=>icon.remove(),{once:true});iconWrap.appendChild(icon);}
      const catText=document.createElement("span");catText.className="tag-game-card-category-label";catText.textContent=card.detailLabel||card.rowLabel||card.categoryLabel||card.blockKey||"태그군";
      cat.append(iconWrap,catText);

      const artShell=document.createElement("div");artShell.className="tag-game-card-art-shell";
      const art=document.createElement("img");art.className="tag-game-card-art";art.alt="";art.loading="lazy";art.decoding="async";
      const artPlaceholder=document.createElement("div");artPlaceholder.className="tag-game-card-art-placeholder";
      if(card.iconSrc){const watermark=document.createElement("img");watermark.src=card.iconSrc;watermark.alt="";watermark.setAttribute("aria-hidden","true");watermark.addEventListener("error",()=>watermark.remove(),{once:true});artPlaceholder.appendChild(watermark);}
      const artCandidates=TagArtCandidates(card.tag);let artIndex=0;
      const tryArt=()=>{if(artIndex>=artCandidates.length){art.removeAttribute("src");return;}art.src=artCandidates[artIndex++];};
      art.addEventListener("load",()=>{art.classList.add("loaded");btn.classList.add("has-art");},{once:true});
      art.addEventListener("error",()=>{art.classList.remove("loaded");btn.classList.remove("has-art");tryArt();});
      tryArt();
      artShell.append(art,artPlaceholder);

      const name=document.createElement("div");name.className="tag-game-card-name";name.textContent=DisplayTagName(card.tag);
      const body=document.createElement("div");body.className="tag-game-card-body";
      const kor=document.createElement("div");kor.className="tag-game-card-kor";kor.textContent=card.kor||"";
      const desc=document.createElement("div");desc.className="tag-game-card-desc";renderTagDescriptionText(desc,card.description||card.kor||"상세 설명 없음");
      if(card.kor&&(!card.description||card.kor===card.description))desc.hidden=true;
      const copy=document.createElement("div");copy.className="tag-game-card-copy";copy.append(kor,desc);body.append(copy);
      const score=document.createElement("div");score.className="tag-game-card-score";score.textContent=formatTagDisplayScore(card.tag);
      const flash=document.createElement("span");flash.className="tag-game-card-flash";flash.setAttribute("aria-hidden","true");

      btn.append(cat,artShell,name,body,score,flash);
      AttachCardDetailButton(btn,card);
      window.__advanced?.decorateCard(btn,card.tag);window.__cardManager?.decorateCard(btn,card.tag);
      btn.addEventListener("pointerenter",()=>ShowCardHoverPreview(btn,true));
      btn.addEventListener("focus",()=>ShowCardHoverPreview(btn));
      btn.addEventListener("blur",()=>{if(CardHoverSource===btn)HideCardHoverPreview();});
      btn.addEventListener("click",()=>{if(!isApplied)ToggleCard(card,btn);});
      recommendHand.appendChild(btn);
    });
  }
  function RefreshTemporaryVisuals(){
    PruneTempSet();
    document.querySelectorAll("#recognizedPromptPreview .assembly-chip[data-tag], #categoryRecommendTags .recommend-chip[data-tag], .tag-search-chip[data-tag]").forEach((el)=>{const norm=normalizeTag(el.dataset.tag||el.dataset.rawTag||"");el.classList.toggle("temporary-recommendation-tag",temporaryRecommendationTagsRecommendations.has(norm));});
    const displayItems=currentAutoPromptItems||[];
    const autoChips=[...(promptPreview?.querySelectorAll?.(":scope > .auto-tag-chip")||[])];
    autoChips.forEach((chip,index)=>{const item=displayItems[index];const norm=normalizeTag(item?.raw||"");chip.dataset.tag=norm;chip.classList.toggle("temporary-recommendation-tag",!!norm&&temporaryRecommendationTagsRecommendations.has(norm));});
    RenderSelectedSidebar();RenderHand();
  }
  function ToggleCard(card,sourceCard=null){
    return SelectCard(card,sourceCard);
  }
  function DrawHand(){
    if(recommendRunBtn)recommendRunBtn.disabled=true;
    try{
      if(!recommendationData||!recommendationCandidateMap?.size){if(recommendStatus)recommendStatus.textContent="추천 데이터를 아직 불러오지 못했습니다.";return[];}
      const virtualRaw=[];const usedBlockCounts=new Map();let lastError="";
      const actualSelected=SelectedNorms();
      const hand=tagCardGameRecommendations.redraw(({excluded,isBlocked})=>{
        const result=PickOne(excluded,isBlocked,virtualRaw,usedBlockCounts);
        if(!result?.picked){lastError=result?.error||"추천 후보가 없습니다.";return null;}
        virtualRaw.push(result.picked.tag);
        return MakeCardMeta(result.picked);
      },(norm)=>actualSelected.has(norm));
      RenderHand();
      if(currentFilename)captureState(currentFilename);scheduleAutoSaveCurrent();
      if(recommendStatus){
        recommendStatus.textContent=hand.length===CARD_HAND_SIZE?"":`${hand.length}장만 뽑았습니다. ${lastError||"현재 조건에서 후보가 부족합니다."}`;
      }
      return hand;
    }finally{if(recommendRunBtn)recommendRunBtn.disabled=false;}
  }
  function RefillHand(){
    if(!recommendationData||!recommendationCandidateMap?.size){
      if(recommendStatus)recommendStatus.textContent="추천 데이터를 아직 불러오지 못했습니다.";
      return[];
    }
    const actualSelected=SelectedNorms();
    const virtualRaw=[];
    const usedBlockCounts=new Map();
    for(const card of tagCardGameRecommendations.hand){
      if(!card?.norm||actualSelected.has(card.norm))continue;
      virtualRaw.push(card.tag);
      const bk=card.blockKey||"";
      if(bk)usedBlockCounts.set(bk,(usedBlockCounts.get(bk)||0)+1);
    }
    let lastError="";
    const hand=tagCardGameRecommendations.refill(({excluded,isBlocked})=>{
      const result=PickOne(excluded,isBlocked,virtualRaw,usedBlockCounts);
      if(!result?.picked){lastError=result?.error||"추천 후보가 없습니다.";return null;}
      virtualRaw.push(result.picked.tag);
      return MakeCardMeta(result.picked);
    },(norm)=>actualSelected.has(norm));
    RenderHand();
    if(currentFilename)captureState(currentFilename);
    scheduleAutoSaveCurrent();
    if(recommendStatus){
      recommendStatus.textContent=hand.length===CARD_HAND_SIZE?"":`${hand.length}장만 뽑았습니다. ${lastError||"현재 조건에서 후보가 부족합니다."}`;
    }
    return hand;
  }
  function ClearTemporaryTags(){
    const tags=[...temporaryRecommendationTagsRecommendations];temporaryRecommendationTagsRecommendations.clear();selectedCardMeta.clear();
    tags.forEach((norm)=>{const raw=recommendationCandidateMap.get(norm)?.tag||norm;_deactivateTagEverywhere.call(this,raw);});
    RefreshTemporaryVisuals();if(recommendStatus)recommendStatus.textContent=tags.length?`선택 태그 ${tags.length}개를 제거했습니다.`:"제거할 선택 태그가 없습니다.";
  }
  function ApplyTemporaryTags(){
    const count=temporaryRecommendationTagsRecommendations.size;temporaryRecommendationTagsRecommendations.clear();selectedCardMeta.clear();renderPrompt();renderRecommendationPanels();RefreshTemporaryVisuals();if(recommendStatus)recommendStatus.textContent=count?`선택 태그 ${count}개를 일반 태그로 확정했습니다.`:"확정할 선택 태그가 없습니다.";
  }

  const _captureState=captureState;
  captureState=function captureStateRecommendations(filename){
    const result=_captureState.apply(this,arguments);
    if(filename&&stateByFilename?.[filename]){
      stateByFilename[filename].temporaryRecommendationTags=[...temporaryRecommendationTagsRecommendations];
      stateByFilename[filename].tagCardGameRecommendations={game:tagCardGameRecommendations.serialize(),selectedMeta:[...selectedCardMeta.entries()].map(([norm,meta])=>[norm,{...meta}])};
    }
    return result;
  };
  const _applyState=applyState;
  applyState=function applyStateRecommendations(state){
    restoringState=true;
    temporaryRecommendationTagsRecommendations.clear();selectedCardMeta.clear();
    (state?.temporaryRecommendationTags||[]).forEach((tag)=>{const norm=normalizeTag(tag);if(norm)temporaryRecommendationTagsRecommendations.add(norm);});
    const savedGame=state?.tagCardGameRecommendations?.game||state?.tagCardGameCardPreview?.game;
    if(savedGame)tagCardGameRecommendations.restore(savedGame);else tagCardGameRecommendations.reset();
    ((state?.tagCardGameRecommendations?.selectedMeta||state?.tagCardGameCardPreview?.selectedMeta)||[]).forEach((entry)=>{if(Array.isArray(entry)&&entry[0])selectedCardMeta.set(String(entry[0]),{...(entry[1]||{})});});
    try{return _applyState.apply(this,arguments);}finally{restoringState=false;requestAnimationFrame(RefreshTemporaryVisuals);}
  };
  const _deactivateTagEverywhere=deactivateTagEverywhere;
  deactivateTagEverywhere=function deactivateTagEverywhereRecommendations(tag){
    const norm=normalizeTag(tag);temporaryRecommendationTagsRecommendations.delete(norm);selectedCardMeta.delete(norm);
    const result=_deactivateTagEverywhere.apply(this,arguments);requestAnimationFrame(RefreshTemporaryVisuals);return result;
  };
  const _createAssemblyChip=createAssemblyChip;
  createAssemblyChip=function createAssemblyChipRecommendations(tag,muted=false){const chip=_createAssemblyChip.apply(this,arguments);const norm=normalizeTag(tag);chip.dataset.tag=norm;chip.dataset.rawTag=String(tag||"").trim();if(temporaryRecommendationTagsRecommendations.has(norm))chip.classList.add("temporary-recommendation-tag");return chip;};
  const _renderAutoPromptChipsRecommendations=renderAutoPromptChips;
  renderAutoPromptChips=function renderAutoPromptChipsRecommendations(){const result=_renderAutoPromptChipsRecommendations.apply(this,arguments);RefreshTemporaryVisuals();return result;};
  const _renderRecommendationPanels=renderRecommendationPanels;
  renderRecommendationPanels=function renderRecommendationPanelsRecommendations(){const result=_renderRecommendationPanels.apply(this,arguments);requestAnimationFrame(RefreshTemporaryVisuals);return result;};
  const _setSidebarOpen=setSidebarOpen;
  setSidebarOpen=function setSidebarOpenRecommendations(name,open){
    if(name==="recommend"){
      _setSidebarOpen("__close_all__",false);recommendSidebar?.classList.toggle("open",!!open);recommendOpenBtn?.classList.toggle("active",!!open);
      if(open){RefreshTemporaryVisuals();if(!tagCardGameRecommendations.hand.length&&recommendationData&&recommendationCandidateMap?.size)requestAnimationFrame(DrawHand);}
      return;
    }
    recommendSidebar?.classList.remove("open");recommendOpenBtn?.classList.remove("active");return _setSidebarOpen.apply(this,arguments);
  };

  recommendOpenBtn?.addEventListener("click",()=>setSidebarOpen("recommend",!recommendSidebar?.classList.contains("open")));
  recommendCloseBtn?.addEventListener("click",()=>setSidebarOpen("recommend",false));
  function DrawHandAnimated(){
    const hand=DrawHand();
    if(hand.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      for(const card of recommendHand.children){card.classList.add('draw-card-flash-in');setTimeout(()=>card.classList.remove('draw-card-flash-in'),220);}
    }
    return hand;
  }
  recommendRunBtn?.addEventListener("click",()=>void DrawHandAnimated());
  recommendClearBtn?.addEventListener("click",()=>ClearTemporaryTags());
  recommendApplyBtn?.addEventListener("click",()=>ApplyTemporaryTags());


  function RemoveSelectedRecommendCard(cardEl){
    if(!cardEl)return false;
    const raw=String(cardEl.dataset.tag||"").trim();
    const norm=normalizeTag(raw);
    if(!norm || !temporaryRecommendationTagsRecommendations.has(norm))return false;

    HideCardHoverPreview();
    deactivateTagEverywhere(raw);
    if(recommendStatus){
      recommendStatus.textContent=`${DisplayTagName(raw)} 카드 선택을 취소했습니다.`;
    }
    return true;
  }

  function PointerInsideHoverPreview(event){
    const r=CardHoverRect;
    return !!(
      CardHoverPreview &&
      CardHoverSource &&
      r &&
      event.clientX>=r.left &&
      event.clientX<=r.right &&
      event.clientY>=r.top &&
      event.clientY<=r.bottom
    );
  }

  /*
    This listener deliberately lives inside auto-recommend-runtime.
    The hover state and temporary tag set are private to this IIFE.
  */
  document.addEventListener("contextmenu",(event)=>{
    if(event.__tagRemovalHoldApproved!==true)return;
    let card=null;

    if(PointerInsideHoverPreview(event)){
      card=CardHoverSource;
    }else{
      card=event.target.closest?.("#autoRecommendHand .tag-game-card")||null;
    }

    if(!card)return;
    if(!RemoveSelectedRecommendCard(card))return;

    event.preventDefault();
    event.stopImmediatePropagation();
  },true);


  const allCardsGridCardCatalog=document.getElementById("allCardsGrid");
  const allCardsCountCardCatalog=document.getElementById("allCardsCount");
  const allCardsSearchCardCatalog=document.getElementById("allCardsSearch");
  let allCardsCache=null;
  let allCardsCandidateCount="";

  function AllCardBlocks(){
    const schemaBlocks=TAG_DICTIONARY?.assembly?.blocks||{};
    const blocks=[];
    Object.entries(schemaBlocks).forEach(([blockKey,schema])=>{
      if(!schema || blockKey==="misc")return;
      const groups=(schema.rows||[]).map((row)=>({
        blockKey,
        blockLabel:String(schema.label||blockKey),
        key:String(row?.key||row?.label||"group"),
        label:String(row?.label||row?.key||"태그군"),
        matchers:row?.matcher?[row.matcher]:[],
      })).filter((group)=>group.matchers.length>0);
      if(groups.length){
        blocks.push({
          blockKey,
          blockLabel:String(schema.label||blockKey),
          accent:String(schema.accent||"114,161,255"),
          groups
        });
      }
    });
    return blocks;
  }

  function BuildAllCardMeta(){
    const blocks=AllCardBlocks();
    const cards=[];
    const seen=new Set();

    function locateCardGroup(tag){
      for(const block of blocks){
        const group=block.groups.find((item)=>tagMatchesAnyBlockMatcher(tag,item.matchers||[]));
        if(group)return{block,group};
      }
      return{
        block:{blockKey:"misc",blockLabel:"전체 사전",accent:"126,142,162"},
        group:{key:"all",label:"전체 사전",matchers:[]}
      };
    }

    function pushCard(tag,normHint="",searchTextHint=""){
      const raw=String(tag||"").trim();
      const norm=normalizeTag(normHint||raw);
      if(!raw||!norm||seen.has(norm)||window.__cardManager?.isEnabled(raw)===false)return;
      seen.add(norm);

      const located=locateCardGroup(raw);
      const rawScore=CandidateBaseScore(raw);
      const card=MakeCardMeta({
        tag:raw,
        norm,
        rawScore:Number.isFinite(rawScore)?rawScore:0,
        adjustedScore:Number.isFinite(rawScore)?rawScore:0,
        rowLabel:located.group.label||"",
        block:located.block
      });
      card._debugSearch=[
        searchTextHint,raw,card.kor,card.categoryLabel,card.detailLabel
      ].filter(Boolean).join(" ").toLowerCase();
      cards.push(card);
    }

    // The actual tag dictionary is the primary card catalog.
    getAllSearchableTags().forEach((item)=>pushCard(item.tag,"",item.searchText||""));

    // Some UI-native tags (notably 1girl/2girls/... count tags) live in the
    // assembly filter schema rather than TAG_GROUPS. They are first-class cards too.
    Object.values(TAG_DICTIONARY?.assembly?.blocks || {}).forEach((schema)=>{
      (schema?.rows || []).forEach((row)=>{
        (row?.matcher?.tags || []).forEach((tag)=>pushCard(tag));
      });
    });

    cards.sort((a,b)=>
      String(a.categoryLabel||"").localeCompare(String(b.categoryLabel||""),"ko",{numeric:true}) ||
      String(a.detailLabel||"").localeCompare(String(b.detailLabel||""),"ko",{numeric:true}) ||
      String(a.tag||"").localeCompare(String(b.tag||""),undefined,{numeric:true})
    );
    return cards;
  }

  function GetAllCards(force=false){
    const candidateCount=Number(recommendationCandidateMap?.size||0);
    const catalogKey=`${getAllSearchableTags().length}:${candidateCount}`;
    if(
      force ||
      !allCardsCache ||
      allCardsCandidateCount!==catalogKey
    ){
      allCardsCache=BuildAllCardMeta();
      allCardsCandidateCount=catalogKey;
    }
    return [...(allCardsCache||[])];
  }

  function ApplyAllCardSearch(){
    if(!allCardsGridCardCatalog)return;
    const query=String(allCardsSearchCardCatalog?.value||"").trim().toLowerCase();
    let visible=0;
    allCardsGridCardCatalog.querySelectorAll(".all-card-list-item").forEach((card)=>{
      const show=!query || getDictionarySearchRank(card.dataset.tag,query)>=0;
      card.hidden=!show;
      if(show)visible++;
    });
    const total=allCardsCache?.length||0;
    if(allCardsCountCardCatalog){
      allCardsCountCardCatalog.textContent=query?`${visible} / ${total} cards`:`${total} cards`;
    }
  }

  function RenderAllCards(force=false){
    if(!allCardsGridCardCatalog)return;
    allCardsCache=GetAllCards(force);

    allCardsGridCardCatalog.replaceChildren();
    const frag=document.createDocumentFragment();

    allCardsCache.forEach((card)=>{
      const visual=BuildStandaloneCardVisual(card);
      visual.classList.remove("tag-card-standalone-visual");
      ApplyCardSelectionState(visual,card.norm||card.tag);
      visual.classList.add("all-card-list-item");
      visual.dataset.search=card._debugSearch||"";
      visual.disabled=false;
      visual.removeAttribute("aria-hidden");
      visual._tagCardMeta=card;
      visual.setAttribute("aria-label",`${DisplayTagName(card.tag)} 카드 상세 보기`);
      const art=visual.querySelector(".tag-game-card-art");
      if(art)art.loading="lazy";

      visual.addEventListener("pointerenter",()=>ShowCardHoverPreview(visual,true));
      visual.addEventListener("focus",()=>ShowCardHoverPreview(visual));
      visual.addEventListener("blur",()=>{if(CardHoverSource===visual)HideCardHoverPreview();});
      visual.addEventListener("click",(event)=>event.preventDefault());
      frag.appendChild(visual);
    });

    if(!allCardsCache.length){
      const empty=document.createElement("div");
      empty.className="all-cards-empty";
      empty.textContent="카드 스키마에 연결된 후보가 없습니다.";
      frag.appendChild(empty);
    }

    allCardsGridCardCatalog.appendChild(frag);
    ApplyAllCardSearch();
  }

  allCardsSearchCardCatalog?.addEventListener("input",ApplyAllCardSearch);

  let copyFitQueued=false;
  const copyResize=new ResizeObserver(queueCardCopyFit);
  function queueCardCopyFit(){if(copyFitQueued)return;copyFitQueued=true;requestAnimationFrame(()=>{copyFitQueued=false;for(const body of document.querySelectorAll('.tag-game-card-body')){if(!body.__copyObserved){body.__copyObserved=true;copyResize.observe(body);}if(!body.offsetHeight)continue;const copy=body.querySelector('.tag-game-card-copy');if(!copy)continue;const visible=[...copy.children].filter(el=>!el.hidden&&getComputedStyle(el).display!=='none'&&el.textContent.trim());const single=visible.length===1&&visible[0].offsetHeight<=parseFloat(getComputedStyle(visible[0]).lineHeight)+2;body.classList.toggle('single-line-copy',single);const style=getComputedStyle(body),height=body.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);body.style.setProperty('--card-copy-lift',Math.max(0,height*.15)+'px');}});}
  new MutationObserver(queueCardCopyFit).observe(document.body,{childList:true,subtree:true,characterData:true});
  document.fonts?.ready.then(queueCardCopyFit);window.addEventListener('resize',queueCardCopyFit);queueCardCopyFit();

  // ---------------------------------------------------------------------------
  // Compact `✦` Quick-Jump Button to the LEFT of `#selectedTagReset` (`초기화`)
  // ---------------------------------------------------------------------------
  function JumpToDictionaryRecommendations(){
    window.__unifiedWorkspace?.showTask?.("dictionary");
    window.__cardBrowser?.openRecommendedAll?.();
  }

  function mountCompactDrawButton(){
    const resetBtn=document.getElementById("selectedTagReset");
    if(!resetBtn)return false;
    if(document.getElementById("deckTagDrawBtn"))return true;
    const btn=document.createElement("button");
    btn.type="button";
    btn.id="deckTagDrawBtn";
    btn.className="deck-draw-icon-btn";
    btn.textContent="✦";
    btn.title="태그사전 추천 태그(ALL) 바로가기";
    btn.setAttribute("aria-label","추천 태그 바로가기");
    btn.addEventListener("click",JumpToDictionaryRecommendations);
    resetBtn.before(btn);
    return true;
  }
  if(!mountCompactDrawButton()){
    const deckMountObs=new MutationObserver(()=>{if(mountCompactDrawButton())deckMountObs.disconnect();});
    deckMountObs.observe(document.body,{childList:true,subtree:true});
    document.addEventListener("DOMContentLoaded",()=>{if(mountCompactDrawButton())deckMountObs.disconnect();},{once:true});
  }

  window.__autoRecommend={
    attachCardDetailButton:AttachCardDetailButton,
    draw:DrawHandAnimated,
    refill:RefillHand,
    openRecommendations:JumpToDictionaryRecommendations,
    renderDiscards:RenderDiscards,
    clear:ClearTemporaryTags,
    apply:ApplyTemporaryTags,
    activeGroups:ActiveBlocks,
    temporaryTags:temporaryRecommendationTagsRecommendations,
    game:tagCardGameRecommendations,
    getFilterReason:FilterReasonForCandidate,
    renderAllCards:RenderAllCards,
    getAllCards:GetAllCards,
    buildCard:BuildStandaloneCardVisual,artCandidates:TagArtCandidates,
    isSelected:IsCardSelected,
    syncCardState:ApplyCardSelectionState,
    selectCard:SelectCard,
    deselectCard:DeselectCard,
    openCardDetail:OpenCardDetail,
    showCardHover:ShowCardHoverPreview,
    hideCardHover:HideCardHoverPreview
  };
  RefreshTemporaryVisuals();
})();
