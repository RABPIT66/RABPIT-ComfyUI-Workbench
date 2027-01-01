
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;
  const weights = new Map();let restoringWeights=0;
  const MIN_WEIGHT = -10;
  const MAX_WEIGHT = 10;

  function decodeWeightedTag(raw) {
    const token = String(raw || "").trim();
    const match = token.match(/^\((.*):([+-]?(?:\d+(?:\.\d*)?|\.\d+))\)$/);
    if (!match || !match[1].trim()) return {tag:token, weight:1, explicit:false};
    const weight = Number(match[2]);
    if (!Number.isFinite(weight) || weight < MIN_WEIGHT || weight > MAX_WEIGHT) return {tag:token, weight:1, explicit:false};
    return {tag:match[1].trim().replace(/\\([()])/g,"$1"), weight, explicit:true};
  }

  function weightKey(raw) {
    return normalizeTag(decodeWeightedTag(raw).tag.replace(/\\([()])/g,"$1"));
  }

  function weightForTag(raw) {
    const parsed = decodeWeightedTag(raw);
    return window.__negative?.listWeight(parsed.tag) ?? weights.get(weightKey(raw)) ?? (parsed.explicit ? parsed.weight : 1);
  }

  function clearWeight(raw){const key=weightKey(raw);const changed=weights.delete(key);if(popupRaw&&weightKey(popupRaw)===key)closeWeightPopup(false);return changed;}
  function weightNumber(value) {
    return String(Number(Number(value).toFixed(2)));
  }

  function serializeWeightedTag(raw) {
    const token = String(raw || "").trim();
    if (!token) return token;
    const parsed = decodeWeightedTag(token);
    const key = weightKey(token);
    const weight = weightForTag(raw);
    const compound=parsed.tag.includes(',')&&parseTagText(parsed.tag).length>1;
    const base = compound?parseTagText(parsed.tag).map(serializeWeightedTag).join(', '):formatPromptPart(parsed.explicit ? parsed.tag : token);
    return Math.abs(weight - 1) < 1e-9 && !compound ? base : `(${base}:${weightNumber(weight)})`;
  }

  function applyWeightsToText(text) {
    return String(text || "").split(/(\r?\n)/).map((line) => {
      if (/^\r?\n$/.test(line)) return line;
      let prefix = "", content = line;
      const marker = line.indexOf("[P] ");
      if (marker >= 0) { prefix = line.slice(0,marker+4); content = line.slice(marker+4); }
      else if (/^(?:└─|[^,]* ::)|^\s*$/.test(line)) return line;
      // Parse logical tokens so commas inside weighted user groups stay together.
      const result = parseTagText(content).map(serializeWeightedTag).join(', ');
      return prefix+result;
    }).join("");
  }

  function setWeight(raw,value) {
    const numeric = Number(value);
    const key = weightKey(raw);
    if (!key || !Number.isFinite(numeric) || numeric < MIN_WEIGHT || numeric > MAX_WEIGHT) return false;
    const weight = Math.round(numeric*100)/100;
    window.__negative?.beforeWeight(raw,weight);
    if (Math.abs(weight-1)<1e-9) weights.delete(key);
    else weights.set(key,weight);
    renderPromptOutputText();
    updateCombinedPrompt();
    decorateWeights();
    if (currentFilename) captureState(currentFilename);
    scheduleAutoSaveCurrent();
    window.__negative?.changed();
    requestAnimationFrame(positionWeightPopup);
    return true;
  }

  // Keep internal tags plain: weights affect exported prompts, not taxonomy/estimation.
  const oldOutput = getPromptOutputText;
  getPromptOutputText = function getPromptOutputTextWeights() {
    return applyWeightsToText(oldOutput.apply(this,arguments));
  };
  const oldCombine = combinePromptTexts;
  combinePromptTexts = function combinePromptTextsWeights() {
    return applyWeightsToText(oldCombine.apply(this,arguments));
  };

  const oldCapture = captureState;
  captureState = function captureStateWeights(filename) {
    const result = oldCapture.apply(this,arguments);
    if (filename && stateByFilename[filename]) stateByFilename[filename].tagWeights = Object.fromEntries(weights);
    return result;
  };
  const oldApply = applyState;
  applyState = function applyStateWeights(state) {
    closeWeightPopup(false);
    weights.clear();
    Object.entries(state?.tagWeights || {}).forEach(([tag,value]) => {
      const n = Number(value), key = weightKey(tag);
      if (key && Number.isFinite(n) && n>=MIN_WEIGHT && n<=MAX_WEIGHT && n!==1) weights.set(key,n);
    });
    restoringWeights++;try{return oldApply.apply(this,arguments);}finally{restoringWeights--;}
  };
  const oldStateFromTags = stateFromTags;
  stateFromTags = function stateFromTagsWeights(tags) {
    const decoded = (tags || []).map(decodeWeightedTag);
    const state = oldStateFromTags.call(this,decoded.map((item)=>item.tag));
    state.tagWeights = Object.fromEntries(decoded.filter((item)=>item.explicit && item.weight!==1)
      .map((item)=>[weightKey(item.tag),item.weight]));
    return state;
  };

  const popup = document.createElement("div");
  popup.id="tagWeightPopover";
  popup.className="tag-weight-popover";
  popup.hidden=true;
  popup.setAttribute("role","dialog");
  popup.setAttribute("aria-label","태그 가중치 조절");
  popup.innerHTML='<div class="weight-popover-head"><span class="weight-popover-tag"></span><button type="button" class="weight-reset" title="가중치 1로 초기화" aria-label="가중치 초기화">↺</button></div><div class="weight-popover-help">태그 가중치 수정[권장범위: 0.7~1.3]<br>음수 입력시 혐오태그 전환</div><div class="weight-popover-controls"><button type="button" class="weight-minus" aria-label="가중치 0.1 감소">−</button><input type="number" min="-10" max="10" step="0.1" aria-label="태그 가중치"><button type="button" class="weight-plus" aria-label="가중치 0.1 증가">+</button></div>';
  document.body.appendChild(popup);
  const weightInput=popup.querySelector("input");
  let popupRaw="";
  let popupAnchor=null;

  function closeWeightPopup(commit=true) {
    if (!popup.hidden && commit && weightInput.value!=="") setWeight(popupRaw,weightInput.value);
    popup.hidden=true;
    popupRaw="";
    popupAnchor=null;
  }

  function positionWeightPopup() {
    if (popup.hidden) return;
    if(!popupAnchor?.isConnected){const row=[...document.querySelectorAll("#selectedDeckList .selected-tag-row")].find(row=>normalizeTag(row.dataset.tag)===weightKey(popupRaw));popupAnchor=row?.querySelector(".selected-tag-weight")||popupAnchor;}
    if(!popupAnchor?.isConnected){closeWeightPopup(false);return;}
    const rect=popupAnchor.getBoundingClientRect();
    const width=popup.offsetWidth || 156, height=popup.offsetHeight || 76;
    popup.style.left=`${Math.max(8,Math.min(rect.left,window.innerWidth-width-8))}px`;
    popup.style.top=`${Math.max(8,rect.bottom+height+8<=window.innerHeight ? rect.bottom+5 : rect.top-height-5)}px`;
  }

  function openWeightPopup(raw,anchor) {
    if (!popup.hidden) closeWeightPopup();
    popupRaw=raw;
    popupAnchor=anchor;
    popup.querySelector(".weight-popover-tag").textContent=getVisibleLabelForTag(decodeWeightedTag(raw).tag);
    popup.querySelector(".weight-popover-tag").title=getVisibleLabelForTag(decodeWeightedTag(raw).tag);
    weightInput.value=weightNumber(weightForTag(raw));
    popup.hidden=false;
    positionWeightPopup();
    weightInput.focus({preventScroll:true});
    weightInput.select();
  }
  function commitInput() {
    if (weightInput.value==="" || !setWeight(popupRaw,weightInput.value)) {
      weightInput.value=weightNumber(weightForTag(popupRaw));
    }
  }
  popup.querySelector(".weight-minus").addEventListener("click",()=>{
    weightInput.value=weightNumber(Math.max(MIN_WEIGHT,(Number(weightInput.value)||0)-.1)); commitInput();
  });
  popup.querySelector(".weight-plus").addEventListener("click",()=>{
    weightInput.value=weightNumber(Math.min(MAX_WEIGHT,(Number(weightInput.value)||0)+.1)); commitInput();
  });
  popup.querySelector(".weight-reset").addEventListener("click",()=>{weightInput.value="1";commitInput();});
  weightInput.addEventListener("change",commitInput);
  weightInput.addEventListener("keydown",(ev)=>{
    if (ev.key==="Enter") {ev.preventDefault();commitInput();closeWeightPopup(false);}
  });

  function decorateWeightChip(chip,raw) {
    if (!raw || chip.classList.contains("age-preset-group")) return;
    chip.dataset.weightTag=raw;
    const label=chip.querySelector(":scope > span:first-child");
    if (!label) return;
    label.classList.add("weight-edit-label");
    label.setAttribute("role","button");
    label.tabIndex=0;
    label.setAttribute("aria-label",`${getVisibleLabelForTag(raw)} 가중치 조절`);
    label.title="클릭하여 프롬프트 가중치 조절";
    chip.querySelectorAll(":scope > .tag-weight-badge").forEach((el)=>el.remove());
    const weight=weightForTag(raw);
    if (Math.abs(weight-1)<1e-9) return;
    const badge=document.createElement("span");
    badge.className="tag-weight-badge "+(weight>1?"weight-high":"weight-low");
    badge.textContent="w"+Number(weight).toFixed(1);
    badge.title="프롬프트 가중치";
    label.after(badge);
  }

  function decorateWeights() {
    recognizedPromptPreview?.querySelectorAll(".assembly-chip[data-tag]").forEach((chip)=>
      decorateWeightChip(chip,chip.dataset.rawTag || chip.dataset.tag));
    promptPreview?.querySelectorAll(":scope > .auto-tag-chip[data-tag]").forEach((chip)=>
      decorateWeightChip(chip,chip.dataset.tag));
    recognizedPromptPreview?.querySelectorAll(".assembly-switch[data-weight-source]").forEach((chip)=> {
      if (chip.querySelector("input")?.checked) decorateWeightChip(chip,chip.dataset.weightSource);
    });
  }
  const oldSwitch=createAssemblySwitch;
  createAssemblySwitch=function createAssemblySwitchWeights(tag,labelText) {
    const control=oldSwitch.apply(this,arguments);
    control.dataset.weightSource=tag;
    return control;
  };
  const oldBoard=renderAssemblyBoard;
  renderAssemblyBoard=function renderAssemblyBoardWeights() {
    const result=oldBoard.apply(this,arguments);
    decorateWeights();
    // A deleted/absent editing block must not leave a stale recommendation filter.
    if (!recognizedPromptPreview?.querySelector(".assembly-block.ux-edit-active") && categoryRecommendationFilters.length) clearRecommendationFilter();
    return result;
  };
  const oldAutoChips=renderAutoPromptChips;
  renderAutoPromptChips=function renderAutoPromptChipsWeights() {
    const result=oldAutoChips.apply(this,arguments);decorateWeights();return result;
  };

  function handleWeightClick(ev) {
    const chip=ev.target.closest?.(".assembly-chip[data-weight-tag],.auto-tag-chip[data-weight-tag],.assembly-switch[data-weight-tag]");
    if (!chip || ev.target.closest?.(".assembly-remove,.x,button")) return;
    if (chip.classList.contains("assembly-switch") && !ev.target.closest?.(".weight-edit-label,.tag-weight-badge")) return;
    ev.preventDefault();ev.stopPropagation();
    openWeightPopup(chip.dataset.weightTag,chip);
  }
  recognizedPromptPreview?.addEventListener("click",handleWeightClick);
  promptPreview?.addEventListener("click",handleWeightClick);
  [recognizedPromptPreview,promptPreview].forEach((root)=>root?.addEventListener("keydown",(ev)=>{
    if (!ev.target.classList.contains("weight-edit-label") || !["Enter"," "].includes(ev.key)) return;
    handleWeightClick(ev);
  }));
  document.addEventListener("pointerdown",(ev)=>{
    if (ev.target.closest?.("#tagWeightPopover")) return;
    const selectedChip=ev.target.closest?.(".assembly-chip[data-weight-tag],.auto-tag-chip[data-weight-tag]");
    if (!selectedChip) closeWeightPopup();
    if (ev.target.closest?.("#recognizedPromptPreview .assembly-block,.category-recommend-card")) return;
    if (categoryRecommendationFilters.length) clearRecommendationFilter();
  });
  document.addEventListener("keydown",(ev)=>{if(ev.key==="Escape" && !popup.hidden){ev.preventDefault();closeWeightPopup(false);}});
  window.addEventListener("resize",positionWeightPopup);
  document.addEventListener("scroll",positionWeightPopup,true);

  const oldInfer = inferOptionalAssemblyBlocksFromItems;
  inferOptionalAssemblyBlocksFromItems = function inferOptionalAssemblyBlocksFromItemsWeights(items=[]) {
    const inferred = new Set(oldInfer.apply(this,arguments));
    if (items.some((item)=>normalizeTag(item?.raw || "")==="sex toy")) inferred.add("toys");
    return OPTIONAL_ASSEMBLY_CATEGORY_DEFS.map((config)=>config.key).filter((key)=>inferred.has(key));
  };
  const oldCategoryTags = getAssemblyTagsForCategory;
  getAssemblyTagsForCategory = function getAssemblyTagsForCategoryWeights(key,items=getSelectedAssemblyItems()) {
    const tags = oldCategoryTags.apply(this,arguments);
    if (key!=="toys") return tags;
    return [...new Set([...tags,...items.filter((item)=>normalizeTag(item?.raw || "")==="sex toy").map((item)=>item.raw)])];
  };

  // 'sex toy' is a header tag: explicitly include it in the toy assembly row.
  const oldOptional=renderOptionalAssemblyBlock;
  renderOptionalAssemblyBlock=function renderOptionalAssemblyBlockWeights(board,key) {
    if (key!=="toys") return oldOptional.apply(this,arguments);
    const rows=TAG_DICTIONARY.assembly?.blocks?.toys?.rows || [];
    appendAssemblyBlock(board,key,"장난감",(block)=>{
      const used=new Set();
      rows.forEach((row,index)=>{
        const matchers=[row.matcher];
        if (row.key==="genital") matchers.unshift({tags:["sex toy"]});
        const tags=collectAssemblyTags(matchers,{used});
        appendAssemblyRow(block,row.label,tags,{alwaysVisible:true,placeholder:"없음",
          target:row.matcher,separatorBefore:index===1 || row.key==="insert_site"});
      });
    },{onRemove:()=>removeOptionalAssemblyBlock(key)});
  };

  function clearRecommendationFilter() {
    if (!categoryRecommendationFilters.length) return;
    categoryRecommendationFilters=[];
    window.__clearLinkedRecommendationFocus?.();
    document.querySelectorAll(".category-recommend-card .linked-focus").forEach((el)=>el.classList.remove("linked-focus"));
    updateCategoryFilterButtons();
    renderRecommendationPanels();
  }

  const oldPanels=renderRecommendationPanels;
  renderRecommendationPanels=function renderRecommendationPanelsWeights() {
    categoryRecommendTags?.classList.remove("split-mode");
    const result=oldPanels.apply(this,arguments);

    return result;
  };

  window.__tagWeights={weights,clear:clearWeight,get restoring(){return restoringWeights>0;},set:setWeight,get:weightForTag,decode:decodeWeightedTag,
    serialize:serializeWeightedTag,applyToText:applyWeightsToText,open:openWeightPopup,close:closeWeightPopup};
  window.__recommendFilter={clear:clearRecommendationFilter};
  renderPrompt();
  renderRecommendationPanels();
})();

