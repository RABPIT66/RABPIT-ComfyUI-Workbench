
(function(){
  "use strict";
  if (!window.__taggerCoreReady) return;

  const HORIZONTAL_ANGLE_LOOP = Object.freeze(["three quarter view","from behind","from side","straight-on"]);
  const VERTICAL_ANGLE_LOOP = Object.freeze([
    null,
    "from above",
    "from below"
  ]);

  function getCurrentAngleIndex(bundleKey, orderedTags) {
    const found = orderedTags.findIndex((tag) => tag && findAutoPromptItemByTag(tag));
    return found >= 0 ? found : 0;
  }

  function setAngleFromExample(bundleKey, orderedTags, direction) {
    const currentIndex = getCurrentAngleIndex(bundleKey, orderedTags);
    const nextIndex = (currentIndex + direction + orderedTags.length) % orderedTags.length;
    const nextTag = orderedTags[nextIndex];
    orderedTags.filter(Boolean).forEach((tag) => {
      if (findAutoPromptItemByTag(tag)) deactivateTagEverywhere(tag);
    });
    if (nextTag) activateTagEverywhere(nextTag);
    renderPrompt();
    scheduleRecommendations();
  }

  function wireAngleStep(id, bundleKey, orderedTags, direction) {
    const btn = document.getElementById(id);
    if (!btn || btn.dataset.Ready === "1") return;
    btn.dataset.Ready = "1";
    btn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      setAngleFromExample(bundleKey, orderedTags, direction);
    });
  }

  function stepExamplePose(direction){
    const supported=new Set(getAllSearchableTags().map(item=>normalizeTag(item.tag)));const entries=EXAMPLE_POSE_CATALOG.filter(row=>row.group==='special'||row.tags.every(tag=>supported.has(normalizeTag(tag))));
    if(!entries.length)return;
    const current=getExamplePoseCode().split('_')[0];
    const index=entries.findIndex(entry=>entry.code===current);
    const next=index<0 ? (direction<0?entries.length-1:0) : (index+direction+entries.length)%entries.length;
    const managed=new Set(entries.flatMap(entry=>entry.tags));
    managed.forEach(tag=>{if(findAutoPromptItemByTag(tag))deactivateTagEverywhere(tag);});
    entries[next].tags.forEach(tag=>{
      if(!activateTagEverywhere(tag))addCustomPromptTag(tag);
    });
    renderPrompt();scheduleRecommendations();
  }
  ['examplePosePrev','examplePoseNext'].forEach((id,index)=>{
    const button=document.getElementById(id);
    button?.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();});
    button?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();stepExamplePose(index?1:-1);});
  });
  wireAngleStep("exampleHorizontalPrev", "angle_horizontal", HORIZONTAL_ANGLE_LOOP, -1);
  wireAngleStep("exampleHorizontalNext", "angle_horizontal", HORIZONTAL_ANGLE_LOOP,  1);
  wireAngleStep("exampleVerticalPrev", "angle_vertical", VERTICAL_ANGLE_LOOP, -1);
  wireAngleStep("exampleVerticalNext", "angle_vertical", VERTICAL_ANGLE_LOOP,  1);
})();
