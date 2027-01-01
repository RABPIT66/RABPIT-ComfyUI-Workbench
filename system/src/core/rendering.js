/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function migrateTagData(value){
      if(Array.isArray(value))return value.filter(item=>!retiredTag(typeof item==='string'?item:item?.tag||item?.english_name||'')).map(migrateTagData);
      if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!retiredTag(key)).map(([key,item])=>[canonicalTag(key),migrateTagData(item)]));
      return typeof value==='string'?canonicalTag(value):value;
    }

function addCardFrameLayer(card) {
      const grade=getTagImageGrade(card.dataset.tag);
      card.dataset.imageGrade=String(grade);
      card.dataset.imageAllowed=String(grade<=Number(userSettings.tagImageSafetyGrade || 1));
      const frame = document.createElement("div");
      frame.className = "tag-game-card-frame";
      frame.setAttribute("aria-hidden", "true");
      card.prepend(frame);
    }

function getPeopleTagTheme(tag) {
      const raw=window.__tagWeights?.decode?.(tag).tag || tag;
      const cfg=TAG_DICTIONARY.assembly.blocks.people;
      const norm=normalizeTag(raw),gender=/^(?:[1-5]girls?|multiple girls|baby girl|toddler girl|kindy girl|JS girl\(Low\)|JS girl\(Up\)|JC girl|JK girl|adult girl|mature girl)$/i.test(norm)?'female':/^(?:[1-5]boys?|multiple boys|baby boy|toddler boy|kindy boy|DS boy\(Low\)|DS boy\(Up\)|DC boy|DK boy|adult boy|mature boy)$/i.test(norm)?'male':'neutral';
      return cfg.rows.some(row=>tagMatchesAnyBlockMatcher(raw,[row.matcher])) ? {kind:gender,accent:cfg.accent} : null;
    }

function advancedAllowed(tag){return !!userSettings.enableAdvancedTags||!isAdvancedTag(tag);}

function useUnderscoreFormat() {
      return !!userSettings.displayUnderscores;
    }

function enableDraggableText(el, textProvider) {
      if (!el) return;
      el.setAttribute("draggable", "true");
      el.addEventListener("dragstart", (ev) => {
        const value = typeof textProvider === "function" ? textProvider() : String(textProvider || "");
        const plain = String(value || "").trim();
        if (!plain) return;
        ev.dataTransfer?.setData("text/plain", plain);
        ev.dataTransfer.effectAllowed = "copy";
      });
    }

function hasDependencyWarning() { return false; }

function hasTagConflict() { return false; }

function refreshTagConflictIndicators() {}

function resolveProjectAssetUrl(relativePath) {
      const imported=TaggerAssets.urlFor(relativePath);if(imported)return imported;
      return new URL(String(relativePath || "").replace(/^\/+/, ""), PROJECT_ASSET_BASE_URL).href;
    }

function getAssemblyBlockSchema(blockKey) {
      return TAG_DICTIONARY?.assembly?.blocks?.[blockKey] || null;
    }

function getAssemblySchemaRow(blockKey, rowKey) {
      const schema = getAssemblyBlockSchema(blockKey);
      return (schema?.rows || []).find((row) => row?.key === rowKey) || null;
    }

const matcherTagSets = new WeakMap();
function matcherHasTag(tags,norm){
  let set=matcherTagSets.get(tags);if(!set){set=new Set(tags.map(normalizeTag));matcherTagSets.set(tags,set);}return set.has(norm);
}

function matcherMatchesTag(tag, matcher = null) {
      if (!matcher) return false;
      const norm = normalizeTag(tag);
      if (Array.isArray(matcher.tags)) {
        return matcherHasTag(matcher.tags,norm);
      }
      return tagMatchesContext(tag, matcher);
    }

function tagMatchesAnyBlockMatcher(tag, matchers = []) {
      const norm = normalizeTag(tag);
      return (matchers || []).some((matcher) => {
        if (Array.isArray(matcher?.tags)) {
          return matcherHasTag(matcher.tags,norm);
        }
        if(matcher?.blockKey&&!matcher.groupId&&!matcher.groupIds)return tagMatchesRecommendationTarget(tag,matcher);
        return tagMatchesContext(tag, matcher);
      });
    }

function setSidebarOpen(name, open) {
      const sidebarMap={image:imageSidebar,custom:customTagsSidebar,allcards:allCardsSidebar};
      Object.entries(sidebarMap).forEach(([key,el])=>{
        if(!el)return;
        el.classList.toggle("open",!!open && key===name);
      });
      imageSidebarToggle?.classList.toggle("active",!!open && name==="image");
      customTagsOpenBtn?.classList.toggle("active",!!open && name==="custom");
      allCardsOpenBtn?.classList.toggle("active",!!open && name==="allcards");
    }

function toggleSidebar(name) {
      const sidebarMap={image:imageSidebar,custom:customTagsSidebar,allcards:allCardsSidebar};
      const target=sidebarMap[name];
      if(!target)return;
      setSidebarOpen(name,!target.classList.contains("open"));
    }

function updateCategoryFilterButtons() {
      if (categoryFilterButtons) {
        categoryFilterButtons.innerHTML = "";
        categoryRecommendationFilters.slice(0, 1).forEach((filter, index) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "category-filter-btn visible";
          btn.textContent = String(filter.label || "카테고리") + " ×";
          btn.title = "이 블록 필터를 제거합니다.";
          btn.addEventListener("click", () => {
            categoryRecommendationFilters.splice(index, 1);
            updateCategoryFilterButtons();
            renderRecommendationPanels();
            applyRecommendationBlockTheme("");
            // Removing a filter intentionally preserves the typed search text.
          });
          categoryFilterButtons.appendChild(btn);
        });
      }

      const active = categoryRecommendationFilters.length > 0;
      const blockActive = !!getActiveRecommendationBlockKey();
      if (categoryRecommendStatus) {
        categoryRecommendStatus.textContent = active ? "블록 추천" : "전체 추천";
      }
      applyRecommendationBlockTheme(getActiveRecommendationBlockKey());
    }

function categoryMatcherForTag(tag) {
      const target = categoryRecommendationFilters[0]?.target || null;
      return tagMatchesRecommendationTarget(tag, target);
    }

function getActiveSingleChoiceRule() {
      const active = categoryRecommendationFilters[0];
      if (!active?.target) return null;
      const node = getRecommendationMetadataNode(active.target);
      if (!node?.recommendSingle) return null;
      return { target: active.target, node };
    }

function makeSparseZeroRelation(seedRecord, candidateRecord) {
      const pA = getRecommendationSeedProbability(seedRecord);
      const pB = getRecommendationCandidateBaseline(candidateRecord);
      const covariance = -(pA * pB);
      const denom = Math.sqrt(Math.max(pA * (1 - pA) * pB * (1 - pB), 0));
      return {
        __syntheticSparseZero: true,
        jc: 0,
        jp: 0,
        cp: 0,
        cv: covariance,
        ef: -pB,
        ph: denom > 0 ? covariance / denom : 0,
        lf: 0,
        rg: pB > 0 ? -1 : 0,
        ll: 0,
      };
    }

function layoutAssemblyBoardMasonry(board = null) {
      const root = board || document.querySelector("#recognizedPromptPreview .assembly-board");
      if (!root || !root.isConnected || root.offsetParent === null) return;
      const blocks = [...root.querySelectorAll(":scope > .assembly-block")];
      if (!blocks.length) return;
      const style = getComputedStyle(root);
      const rowHeight = Math.max(1, parseFloat(style.gridAutoRows) || 2);
      const rowGap = Math.max(0, parseFloat(style.rowGap) || 7);
      blocks.forEach((block) => { block.style.gridRowEnd = "auto"; });
      // Measure intrinsic heights first, then convert them into small grid-row spans.
      // workbench: finish all layout reads before writing row spans. Interleaving
      // reads and writes forces a new synchronous layout for every block.
      const spans = blocks.map((block) => {
        const height = Math.max(1, block.getBoundingClientRect().height);
        return Math.max(1, Math.ceil((height + rowGap) / (rowHeight + rowGap)));
      });
      blocks.forEach((block, index) => {
        block.style.gridRowEnd = `span ${spans[index]}`;
      });
    }

function scheduleAssemblyMasonryLayout(board = null) {
      cancelAnimationFrame(assemblyMasonryRaf);
      assemblyMasonryRaf = requestAnimationFrame(() => {
        layoutAssemblyBoardMasonry(board);
        assemblyMasonryRaf = 0;
      });
    }

function countWrappedTagRows(content, selector) {
      if (!content) return 0;
      const items = [...content.querySelectorAll(selector)]
        .filter((el) => el.parentElement === content && el.offsetParent !== null);
      if (!items.length) return 0;
      const tops = [];
      items.forEach((el) => {
        const top = Math.round(el.offsetTop);
        if (!tops.some((value) => Math.abs(value - top) <= 2)) tops.push(top);
      });
      return tops.length;
    }

function getInteractionMode() {
      return interactionMetaRegistry.getMode ? interactionMetaRegistry.getMode() : "";
    }

function applyInteractionBias(candidateTag, combinedLift, averageLogLift) {
      const mode = getInteractionMode();
      if (!mode || !INTERACTION_FAMILY_RULES[mode]) {
        return { combinedLift, averageLogLift };
      }
      const norm = normalizeTag(candidateTag);
      const boosted = new Set(INTERACTION_FAMILY_RULES[mode].boost.map(normalizeTag));
      const discouraged = new Set(INTERACTION_FAMILY_RULES[mode].discourage.map(normalizeTag));
      if (boosted.has(norm)) {
        const nextLog = averageLogLift + INTERACTION_BOOST_LOG2;
        return { combinedLift: combinedLift * Math.pow(2, INTERACTION_BOOST_LOG2), averageLogLift: nextLog };
      }
      if (discouraged.has(norm)) {
        const nextLog = averageLogLift + INTERACTION_PENALTY_LOG2;
        return { combinedLift: combinedLift * Math.pow(2, INTERACTION_PENALTY_LOG2), averageLogLift: nextLog };
      }
      return { combinedLift, averageLogLift };
    }

function applyFrontViewBias(candidateTag, combinedLift, averageLogLift, selectedSeeds) {
      const hasFromFront = (selectedSeeds || []).some((tag) => normalizeTag(tag) === "straight-on");
      if (!hasFromFront) return { combinedLift, averageLogLift };
      if (normalizeTag(candidateTag) !== "looking at viewer") return { combinedLift, averageLogLift };
      const bonus = 3; // ×8 boost
      return {
        combinedLift: combinedLift * Math.pow(2, bonus),
        averageLogLift: averageLogLift + bonus,
      };
    }

function getSingleChoiceComparisonContext(matcher, estimateMap) {
      const rule = getActiveSingleChoiceRule();
      if (!rule || !matcher) return null;

      const selectedTags = getSelectedTagsForMatcher(matcher);
      const selectedNorms = new Set(selectedTags.map(normalizeTag));
      if (!selectedTags.length) {
        return { rule, selectedTags, selectedNorms, referenceLift: null };
      }

      const selectedInfos = selectedTags.map((tag) => getEstimateOrZero(tag, estimateMap));
      const referenceLift = Math.max(
        ...selectedInfos.map((info) => Math.max(0, Number(info.combinedLift || 0)))
      );
      return { rule, selectedTags, selectedNorms, referenceLift };
    }

function showTagActivationFeedback(tag, mode = "on") {
      lastActivatedTagNorm = normalizeTag(tag);
      const label = getVisibleLabelForTag(tag);
      if (categoryRecommendStatus) categoryRecommendStatus.textContent = mode === "off" ? `${label} 해제됨` : `${label} 활성화됨`;
      document.querySelectorAll(`[data-tag="${CSS.escape(lastActivatedTagNorm)}"]`).forEach((el) => {
        el.classList.remove("just-activated");
        void el.offsetWidth;
        el.classList.add("just-activated");
      });
    }

function getStructuredDisplayWidth(value) {
      let width = 0;
      for (const ch of String(value || "")) {
        const code = ch.codePointAt(0);
        const wide = (
          (code >= 0x1100 && code <= 0x115f) ||
          code === 0x2329 || code === 0x232a ||
          (code >= 0x2e80 && code <= 0xa4cf) ||
          (code >= 0xac00 && code <= 0xd7a3) ||
          (code >= 0xf900 && code <= 0xfaff) ||
          (code >= 0xfe10 && code <= 0xfe19) ||
          (code >= 0xfe30 && code <= 0xfe6f) ||
          (code >= 0xff00 && code <= 0xff60) ||
          (code >= 0xffe0 && code <= 0xffe6)
        );
        width += wide ? 2 : 1;
      }
      return width;
    }

function formatStructuredSection(title, lines) {
      const validLines = (lines || []).filter((line) => line && String(line.prompt || "").trim());
      if (!validLines.length) return "";
      const width = Math.max(...validLines.map((line) => getStructuredDisplayWidth(line.label || "")), 0);
      const body = validLines.map((line) => {
        const prompt = String(line.prompt || "").trim();
        const promptWithComma = prompt.endsWith(",") ? prompt : (prompt + ",");
        return `└─ ${padStructuredLabel(line.label || "", width)} :: [P] ${promptWithComma}`;
      });
      return [title, ...body].join("\n");
    }

function addStructuredSection(sections, used, title, specs) {
      const lines = [];
      (specs || []).forEach((spec) => {
        let values = [];
        if (Array.isArray(spec.values)) {
          values = spec.values.map((v) => String(v || "").trim()).filter(Boolean);
          values.forEach((value) => {
            parseTagText(value).forEach((tag) => {
              const norm = normalizeTag(tag);
              if (norm) used.add(norm);
            });
          });
        } else {
          values = collectStructuredPromptTags(spec.matchers || [], used);
        }
        if (values.length) lines.push({ label: spec.label, prompt: values.join(", ") });
      });
      const block = formatStructuredSection(title, lines);
      if (block) sections.push(block);
    }

const UNCENSORED_EXTRA_TAGS=new Set([
      'vaginal','anal','double penetration','imminent vaginal','imminent anal',
      'fellatio','reverse fellatio','licking penis','irrumatio','deepthroat','imminent fellatio','kissing penis',
      'handjob','footjob','penis grab','double handjob','nursing handjob','milking handjob','after footjob','after handjob',
      'fingering','anal fingering','clitoral stimulation','after fingering','after masturbation',
      'cunnilingus','standing cunnilingus','frottage','buttjob','grinding','pussyjob',
      'x-ray','cross-section','internal cumshot',
      'clitoris piercing','clitoris ring','clitoris chain','sex machine','through ground',
      'penis tentacle','tentacle sex','egg laying','tentacle on penis','slime sex'
    ]);

function eligibleUncensored(raw) {
      const rule=TAG_DICTIONARY.assembly.automaticTags?.find(rule=>rule.tag==='uncensored');
      const decoded=window.__tagWeights?.decode?.(canonicalPromptTag(raw)) || {tag:canonicalPromptTag(raw),weight:1};
      const tag=decoded.tag,key=normalizeTag(tag);
      if(!rule || !key || key==='uncensored' || decoded.weight<0 || window.__negative?.isNegative(tag))return false;
      if(rule.excludeTags.some(value=>normalizeTag(value)===key))return false;
      if(UNCENSORED_EXTRA_TAGS.has(key))return true;
      return tagMatchesRecommendationTarget(tag,{blockKey:rule.blockKey});
    }

function bundleAutomaticTags(tokens) {
      if(!automaticPromptTags().length)return tokens;
      let added=false;
      return tokens.map(token=>{
        const members=window.__taggerBundle?.members?.(token) || [token];
        if(added || !members.some(eligibleUncensored))return token;
        added=true;
        return window.__taggerBundle.make([...members,'uncensored']);
      });
    }

function ensureDetachedCustomEditableHost() {
      if (detachedCustomEditableHost?.isConnected) return detachedCustomEditableHost;
      const host = document.createElement("div");
      host.hidden = true;
      host.style.display = "none";
      host.id = "detachedCustomEditableHost";
      document.body.appendChild(host);
      detachedCustomEditableHost = host;
      return host;
    }

function createEditableCustomRow(contentTarget, slot = {}) {
      const target = contentTarget || customEditableHost || ensureDetachedCustomEditableHost();
      if (!target) return null;
      const row = document.createElement("div");
      row.className = "custom-row";

      const cb = document.createElement("input");
      cb.type = "checkbox";

      const tagInput = document.createElement("input");
      tagInput.type = "text";
      tagInput.className = "custom-tag mono";
      tagInput.placeholder = "태그 (예: behind, 없는 태그는 직접 입력)";
      tagInput.value = slot.tag || "";

      const descInput = document.createElement("input");
      descInput.type = "text";
      descInput.className = "custom-desc";
      descInput.placeholder = "설명 (마우스오버 툴팁, 선택)";
      descInput.value = slot.desc || "";

      const syncTooltip = () => { row.title = descInput.value || ""; };
      syncTooltip();

      cb.addEventListener("change", renderPrompt);
      tagInput.addEventListener("input", renderPrompt);
      descInput.addEventListener("input", () => { syncTooltip(); renderPrompt(); });

      row.appendChild(cb);
      row.appendChild(tagInput);
      row.appendChild(descInput);
      target.appendChild(row);

      const entry = { checkboxEl: cb, tagInputEl: tagInput, descInputEl: descInput };
      customRows.push(entry);
      return entry;
    }

function scheduleIdleWork(callback) {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(callback, { timeout: 700 });
      } else {
        setTimeout(callback, 0);
      }
    }

function exampleValid(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.x !== 0 || p.y !== 0); }

function setUserSetting(key, value) {
      if (!(key in DEFAULT_USER_SETTINGS)) return;
      if (key === "tagImageVisibility" && !["hover","selected","all","none"].includes(value)) value="all";
      if (key === "tagImageSafetyGrade") {
        value=Number(value);
        if(!Number.isInteger(value) || value<1 || value>4)value=1;
      }
      if(key==="autoSave"&&value)window.__tagSaves?.resumeAutoSave();
      const previous = userSettings[key];
      userSettings[key] = value;
      if(key === "tagDeleteMode"||key === "wildcardDeleteMode")window.__tagGestures?.cancel();
      persistUserSettings();
      applySettingsVisualState();
    syncCustomPromptSidebarFromSettings();

      if (key === "translateTags") {
        refreshAssemblyTranslationLabels();
      } else if (key === "displayUnderscores") {
        // Underscore formatting affects actual prompt display/output formatting, so keep full render.
        invalidateAllSearchableTagsCache();
        refreshTagTextNodes();
        renderPrompt();
        renderRecommendationPanels();
      } else if (["promptOutputStyle","showRecommendationScores","promptCategoryLineBreaks"].includes(key)) {
        renderPrompt();
        renderTagSearchResults();
      } else if (["extendedDictionaryEnabled","extendedDictionaryMode"].includes(key)) {
        window.__searchDictionaries?.refresh?.();
      } else if (["showKeypoints","keypointScale","showKeypointLegend"].includes(key)) {
        renderExampleAnchorLegend();
        scheduleExampleAnchorSync();
      } else if (key === "showExampleMeta") {
        renderExampleMetaBox(getExamplePoseCode());
      } else if (key === "seVolume") {
        window.__taggerSound?.syncVolume();
      } else if (key === "imageCacheSize") {
        trimSourcePreviewCacheToSetting();
      } else if (key === "examplePreload" && value !== "off" && currentExampleBase) {
        preloadExampleFamily(currentExampleBase);
      } else if (key === "sourcePreloadCount" && currentIndex >= 0) {
        preloadSourceNeighbors(currentIndex);
      } else if (key === "devMode" && previous !== value) {
        forceReloadExampleImage();
      }
    }

function setWorkbenchViewMode(mode) {
      workbenchViewMode = mode === "auto" ? "auto" : "assembly";
      const auto = workbenchViewMode === "auto";
      assemblyViewPanel?.classList.toggle("hidden", auto);
      autoPromptViewPanel?.classList.toggle("hidden", !auto);
      assemblyViewBtn?.classList.toggle("active", !auto);
      autoPromptViewBtn?.classList.toggle("active", auto);
      assemblyAutoActions?.classList.add("visible");

      if (auto) {
        renderAutoPromptChips();
        renderPromptOutputText();
      } else {
        // The board may have been re-rendered while hidden. Its masonry row spans
        // are then measured as zero/near-zero and can overlap when shown again.
        // Rebuild once the panel is visible so every block gets a fresh height.
        assemblyRenderItemsSnapshot = null;
        requestAnimationFrame(() => {
          renderAssemblyBoard();
          requestAnimationFrame(() => scheduleAssemblyMasonryLayout());
        });
      }
    }

function preloadSourceNeighbors(index) {
      const count = Math.max(0, Math.min(3, Number(userSettings.sourcePreloadCount) || 0));
      if (!count) return;
      const deltas = [];
      for (let i=1; i<=count; i++) deltas.push(-i, i);
      deltas.forEach((delta) => {
        const nextIndex = index + delta;
        const file = imageFiles[nextIndex];
        if (!file) return;
        scheduleIdleWork(() => warmSourcePreview(file));

        if (!recognizedTagsByFilename[file.name]) {
          scheduleIdleWork(async () => {
            if (recognizedTagsByFilename[file.name]) return;
            try {
              const tags = await readSiblingTags(file);
              recognizedTagsByFilename[file.name] = tags;
            } catch (err) {
              console.error("미리 읽기 태그 오류:", getFileRelativePath(file), err);
            }
          });
        }
      });
    }

function forEachGroupTagItem(group, fn) {
      if (TAG_DICTIONARY.structure === "category-subcategory-tag") {
        (group.subgroups || []).forEach(sub => {
          const context = { groupTitle:group.title, subgroupKey:sub.key, subgroupName:sub.name,
                            sectionKey:sub.key, sectionTitle:sub.name };
          (sub.tags || []).forEach(item => fn(item, group, context));
          // Cross-listed categories reference the same definition, never a second copy.
          (sub.relatedTags || []).forEach(tag => {
            const norm = normalizeTag(tag);
            const item = TAG_DICTIONARY.groups.flatMap(g => g.subgroups.flatMap(s => s.tags))
              .find(candidate => normalizeTag(candidate.tag) === norm);
            if (item) fn(item, group, context);
          });
        });
        return;
      }
      (group.headerTags || []).forEach((item) => fn(item, group, {
        sectionKey: "header", sectionTitle: "기본태그", groupTitle: group.title || ""
      }));
      if (group.type === "structured_meta" || group.type === "interaction_meta") {
        (group.sections || []).forEach((section) => {
          (section.bundles || []).forEach((bundle) => {
            const context = {
              sectionKey: section.key || "",
              sectionTitle: section.title || "",
              bundleKey: bundle.key || "",
              bundleLabel: bundle.label || "",
              bundleLegacyLabels: Array.isArray(bundle.legacyLabels) ? bundle.legacyLabels : [],
              bundleActualTag: bundle.actualTag || "",
              groupTitle: group.title || "",
            };
            if (bundle.actualTag) fn({ tag: bundle.actualTag, eng_label: bundle.actualTag, kor_label: getTranslatedTagLabel(bundle.actualTag, bundle.actualTag), desc: bundle.desc || "", desc_detail: bundle.desc_detail || "" }, group, context);
            (bundle.children || []).forEach((item) => fn(item, group, context));
          });
        });
        return;
      }
      if (group.subgroups) {
        (group.subgroups || []).forEach((sub) => {
          const context = {
            subgroupKey: sub.key || "",
            subgroupName: sub.name || "",
            subgroupLegacyNames: Array.isArray(sub.legacyNames) ? sub.legacyNames : [],
            groupTitle: group.title || ""
          };
          (sub.tags || []).forEach((item) => fn(item, group, context));
        });
        return;
      }
      (group.tags || []).forEach((item) => fn(item, group, { groupTitle: group.title || "" }));
    }

function getTagDetailDescription(tag) {
      const meta=TAG_META_BY_NORM.get(normalizeTag(tag));
      if(meta)return meta.desc_detail || meta.desc || "설명 없음";
      const norm=normalizeTag(tag);
      const countKey=/^[0-5]girls?$/.test(norm)?"girls":/^[0-5]boys?$/.test(norm)?"boys":"";
      const count=getPersonCountDefinitions().find(item=>item.key===countKey);
      return count?.desc_detail || count?.desc || "";
    }

function getGroupIdForTag(tag) {
      const norm = normalizeTag(tag);
      const compatible = getTagCompatibility(tag);
      if (compatible) return compatible.seedGroup;
      if (/^[1-5]girls?$/.test(norm) || /^[1-5]boys?$/.test(norm) || ["solo", "creature"].includes(norm)) return "character";
      return TAG_GROUP_BY_NORM.get(norm) || "";
    }

function getTagContexts(tag) {
      return TAG_CONTEXTS_BY_NORM.get(normalizeTag(tag)) || [];
    }

function tagMatchesContext(tag, matcher = {}) {
      if (matcher.excludeTags?.some(item => normalizeTag(item) === normalizeTag(tag))) return false;
      const contexts = getTagContexts(tag);
      if (!contexts.length) return false;
      const asArray = (value) => Array.isArray(value) ? value : (value ? [value] : []);
      return contexts.some((ctx) => {
        if (matcher.groupId && ctx.groupId !== matcher.groupId) return false;
        if (matcher.groupIds && !matcher.groupIds.includes(ctx.groupId)) return false;

        // workbench canonical path: stable keys only.
        if (matcher.sectionKey && ctx.sectionKey !== matcher.sectionKey) return false;
        if (matcher.sectionKeys && !asArray(matcher.sectionKeys).includes(ctx.sectionKey)) return false;
        if (matcher.bundleKey && ctx.bundleKey !== matcher.bundleKey) return false;
        if (matcher.bundleKeys && !asArray(matcher.bundleKeys).includes(ctx.bundleKey)) return false;
        if (matcher.subgroupKey && ctx.subgroupKey !== matcher.subgroupKey) return false;
        if (matcher.subgroupKeys && !asArray(matcher.subgroupKeys).includes(ctx.subgroupKey)) return false;

        // Compatibility bridge for older configs. New assembly/layout code must not use these.
        if (matcher.sectionTitle) {
          const target = normalizeSearchText(stripHashLabel(matcher.sectionTitle));
          const src = normalizeSearchText(stripHashLabel(ctx.sectionTitle || ""));
          if (src !== target) return false;
        }
        if (matcher.sectionTitleIncludes) {
          const target = normalizeSearchText(stripHashLabel(matcher.sectionTitleIncludes));
          const src = normalizeSearchText(stripHashLabel(ctx.sectionTitle || ""));
          if (!src.includes(target)) return false;
        }
        if (matcher.bundleLabel) {
          const target = normalizeSearchText(stripHashLabel(matcher.bundleLabel));
          const labels = [ctx.bundleLabel || "", ...(ctx.bundleLegacyLabels || [])]
            .map((value) => normalizeSearchText(stripHashLabel(value)));
          if (!labels.includes(target)) return false;
        }
        if (matcher.bundleLabelIncludes) {
          const target = normalizeSearchText(stripHashLabel(matcher.bundleLabelIncludes));
          const labels = [ctx.bundleLabel || "", ...(ctx.bundleLegacyLabels || [])]
            .map((value) => normalizeSearchText(stripHashLabel(value)));
          if (!labels.some((src) => src.includes(target))) return false;
        }
        if (matcher.subgroupName) {
          const target = normalizeSearchText(stripHashLabel(matcher.subgroupName));
          const names = [ctx.subgroupName || "", ...(ctx.subgroupLegacyNames || [])]
            .map((value) => normalizeSearchText(stripHashLabel(value)));
          if (!names.includes(target)) return false;
        }
        return true;
      });
    }

function confirmTagRemovalIfNeeded(tag) {
      if (!userSettings.confirmTagDelete) return true;
      return confirm(`선택 태그를 삭제할까요?\n${getAssemblyChipLabel(tag)}`);
    }

function ensureTrailingComma(text) {
      const value = String(text || "").trim().replace(/[\s,;]+$/, "");
      return value ? (value + ", ") : "";
    }

function collectAssemblyTags(matchers, options = {}) {
      const used = options.used || new Set();
      const values = [];
      const sourceItems = options.items || assemblyRenderItemsSnapshot || getSelectedAssemblyItems();
      for (const item of sourceItems) {
        const raw = item.raw;
        const norm = normalizeTag(raw);
        if (!norm || used.has(norm)) continue;
        const matches = (matchers || []).some((matcher) => {
          if (matcher.tags) return matcher.tags.map(normalizeTag).includes(norm);
          return tagMatchesContext(raw, matcher);
        });
        if (!matches) continue;
        used.add(norm);
        values.push(raw);
      }
      return values;
    }

function normalizeUiText(value) {
      return String(value || "").replace(/^#\s*/, "").replace(/\s+/g, " ").trim();
    }

function getAssemblyManualDocument(label, explicitText = "", target = null) {
      const summary = String(
        explicitText || ASSEMBLY_INFO_TEXT[label] || (label + " 관련 태그를 확인하고 선택합니다.")
      ).trim();

      const rows = [];
      const seen = new Set();
      if (target) {
        getAllSearchableTags()
          .filter((item) => tagMatchesRecommendationTarget(item.tag, target))
          .forEach((item) => {
            const norm = normalizeTag(item.tag);
            if (!norm || seen.has(norm)) return;
            seen.add(norm);
            rows.push({
              tag: item.tag,
              description: item.desc || getTagDescription(item.tag) || "설명이 아직 작성되지 않았습니다."
            });
          });
      }

      return {
        title: label,
        summary,
        notes: [],
        table: rows.length ? { columns:["태그","설명"], rows } : null,
        images: []
      };
    }

function appendManualText(container, value, className = "") {
      const p = document.createElement("p");
      if (className) p.className = className;
      String(value || "").split("\n").forEach((line, index) => {
        if (index) p.appendChild(document.createElement("br"));
        p.appendChild(document.createTextNode(line));
      });
      container.appendChild(p);
      return p;
    }

function renderManualCellText(cell, value) {
      String(value || "").split("\n").forEach((line, lineIndex) => {
        if (lineIndex) cell.appendChild(document.createElement("br"));

        const parts = String(line).split(/(<[^<>]+>)/g);
        parts.forEach((part) => {
          if (!part) return;
          if (/^<[^<>]+>$/.test(part)) {
            const tag = document.createElement("span");
            tag.className = "assembly-manual-inline-tag";
            tag.textContent = part;
            cell.appendChild(tag);
          } else {
            cell.appendChild(document.createTextNode(part));
          }
        });
      });
    }

function renderManualTable(container, tableData) {
      if (!tableData?.rows?.length) return;

      const tableWrap = document.createElement("div");
      tableWrap.className = "assembly-manual-table-wrap";

      const table = document.createElement("table");
      table.className = "assembly-manual-table";

      const columns = tableData.columns || ["태그","설명"];
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      columns.forEach((column) => {
        const th = document.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      tableData.rows.forEach((row) => {
        const tr = document.createElement("tr");

        const tagTd = document.createElement("td");
        tagTd.className = "assembly-manual-tag-cell";
        renderManualCellText(tagTd, row.tag || "");
        tr.appendChild(tagTd);

        if (columns.length > 1) {
          const descTd = document.createElement("td");
          renderManualCellText(descTd, row.description || "");
          tr.appendChild(descTd);
        }

        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      container.appendChild(tableWrap);
    }

function renderManualGroupedTable(container, groupedTable) {
      if (!groupedTable?.groups?.length) return;

      const validGroups = groupedTable.groups
        .map((group) => ({ ...group, rows:(group.rows || []).filter((row) => row?.tag) }))
        .filter((group) => group.rows.length);
      if (!validGroups.length) return;

      const tableWrap = document.createElement("div");
      tableWrap.className = "assembly-manual-table-wrap";

      const table = document.createElement("table");
      table.className = "assembly-manual-table assembly-manual-grouped-table";

      const columns = groupedTable.columns || ["소분류","태그","설명"];
      const hasDescription = columns.length >= 3;

      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      columns.forEach((column) => {
        const th = document.createElement("th");
        th.textContent = column;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");

      validGroups.forEach((group) => {
        group.rows.forEach((row, rowIndex) => {
          const tr = document.createElement("tr");
          if (rowIndex === 0) tr.classList.add("manual-group-start");

          if (rowIndex === 0) {
            const groupTd = document.createElement("td");
            groupTd.className = "assembly-manual-group-cell";
            groupTd.rowSpan = group.rows.length;

            const groupTitle = document.createElement("div");
            groupTitle.className = "assembly-manual-group-title";
            groupTitle.textContent = group.label || "";
            groupTd.appendChild(groupTitle);

            if (group.note) {
              const groupNote = document.createElement("div");
              groupNote.className = "assembly-manual-group-note";
              renderManualCellText(groupNote, group.note);
              groupTd.appendChild(groupNote);
            }
            tr.appendChild(groupTd);
          }

          const tagTd = document.createElement("td");
          tagTd.className = "assembly-manual-tag-cell";
          renderManualCellText(tagTd, row.tag || "");
          tr.appendChild(tagTd);

          if (hasDescription) {
            const descTd = document.createElement("td");
            renderManualCellText(descTd, row.description || "");
            tr.appendChild(descTd);
          }

          tbody.appendChild(tr);
        });
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      container.appendChild(tableWrap);
    }

function renderAssemblyManualDocument(popover, doc) {
      popover.innerHTML = "";

      const head = document.createElement("div");
      head.className = "assembly-manual-head";

      const title = document.createElement("div");
      title.className = "assembly-manual-title";
      title.textContent = doc.title || "설명서";

      const close = document.createElement("button");
      close.type = "button";
      close.className = "assembly-manual-close";
      close.textContent = "×";
      close.setAttribute("aria-label", "설명서 닫기");
      close.addEventListener("click", (ev) => {
        ev.stopPropagation();
        popover.hidden = true;
      });

      head.appendChild(title);
      head.appendChild(close);
      popover.appendChild(head);

      if (doc.summary) {
        appendManualText(popover, doc.summary, "assembly-manual-summary");
      }

      const divider = document.createElement("div");
      divider.className = "assembly-manual-divider";
      popover.appendChild(divider);

      (doc.notes || []).forEach((note) => {
        appendManualText(popover, note, "assembly-manual-note");
      });

      if (doc.groupedTable?.groups?.length) {
        renderManualGroupedTable(popover, doc.groupedTable);
      } else if (doc.table?.rows?.length) {
        renderManualTable(popover, doc.table);
      }

      if (Array.isArray(doc.images) && doc.images.length) {
        const gallery = document.createElement("div");
        gallery.className = "assembly-manual-gallery";
        doc.images.forEach((imageInfo) => {
          if (!imageInfo?.src) return;
          const figure = document.createElement("figure");
          const img = document.createElement("img");
          img.src = imageInfo.src;
          img.alt = imageInfo.alt || "";
          figure.appendChild(img);
          if (imageInfo.caption) {
            const caption = document.createElement("figcaption");
            caption.textContent = imageInfo.caption;
            figure.appendChild(caption);
          }
          gallery.appendChild(figure);
        });
        popover.appendChild(gallery);
      }
    }

function positionAssemblyManual(button, popover) {
      const rect = button.getBoundingClientRect();
      const margin = 12;
      const width = Math.min(560, Math.max(340, window.innerWidth - margin * 2));
      popover.style.width = width + "px";

      requestAnimationFrame(() => {
        const measuredHeight = Math.min(popover.offsetHeight || 420, Math.max(220, window.innerHeight - margin * 2));
        let left = rect.right + 8;
        if (left + width > window.innerWidth - margin) {
          left = Math.max(margin, rect.left - width - 8);
        }
        let top = rect.top - 10;
        if (top + measuredHeight > window.innerHeight - margin) {
          top = Math.max(margin, window.innerHeight - measuredHeight - margin);
        }
        popover.style.left = Math.max(margin, left) + "px";
        popover.style.top = Math.max(margin, top) + "px";
      });
    }

function appendAssemblyInfoButton(labelHost, label, explicitText = "", target = null) {
      const wrap = document.createElement("span");
      wrap.className = "assembly-info-wrap";

      const button = document.createElement("button");
      button.type = "button";
      button.className = "assembly-info-btn";
      button.textContent = "";
      button.setAttribute("aria-label", label + " 설명서 열기");

      const popover = document.createElement("div");
      popover.className = "assembly-info-popover";
      popover.hidden = true;

      let rendered = false;
      const ensureRendered = () => {
        if (rendered) return;
        const doc = getAssemblyManualDocument(label, explicitText, target);
        renderAssemblyManualDocument(popover, doc);
        rendered = true;
      };

      button.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const nextOpen = popover.hidden;
        document.querySelectorAll(".assembly-info-popover:not([hidden])").forEach((el) => {
          if (el !== popover) el.hidden = true;
        });

        if (nextOpen) {
          ensureRendered();
          popover.hidden = false;
          positionAssemblyManual(button, popover);
        } else {
          popover.hidden = true;
        }
      });

      popover.addEventListener("click", (ev) => ev.stopPropagation());

      wrap.appendChild(button);
      wrap.appendChild(popover);

      // workbench: the old leading neutral circle becomes the information control itself.
      // Top-level rows already own a disclosure slot; nested rows use an anchored circle
      // in the same position where their former CSS pseudo-dot was drawn.
      const anchorSlot = labelHost.querySelector(":scope > .assembly-disclosure-slot");
      if (anchorSlot) {
        anchorSlot.classList.add("assembly-info-anchor-slot");
        anchorSlot.replaceChildren(wrap);
      } else {
        wrap.classList.add("assembly-info-anchor");
        labelHost.insertBefore(wrap, labelHost.firstChild);
      }
    }

function appendAssemblyRow(container, label, values, options = {}) {
      const hasValues = (values || []).length > 0;
      const hasControl = typeof options.controlBuilder === "function";
      if (!hasValues && !hasControl && !options.headingOnly && !options.alwaysVisible) return null;

      const row = document.createElement("div");
      row.className = "assembly-row"
        + (options.nested ? " nested" : "")
        + (options.nestedLevel === 2 ? " nested-2" : "")
        + (options.separatorBefore ? " group-separator-before" : "")
        + (options.alwaysVisible ? " always-visible-row" : "")
        + (!hasValues && !hasControl && !options.alwaysVisible ? " assembly-empty-row" : "")
        + (options.target ? " recommendation-filter-row" : "");

      const lab = document.createElement("div");
      lab.className = "assembly-row-label";


      const labelText = document.createElement("span");
      labelText.className = "assembly-row-label-text";
      labelText.textContent = label;
      lab.appendChild(labelText);
      row.appendChild(lab);

      const activateFilter = (ev) => {
        if (!options.target) return;
        if (ev?.target?.closest?.("button,input,select,textarea,label,.assembly-chip,.assembly-info-wrap,.assembly-switch")) return;
        ev?.preventDefault?.();
        ev?.stopPropagation?.();
        setCategoryRecommendationTarget(options.target, label);
      };

      if (options.target) {
        row.dataset.filterLabel = label;
        lab.title = `${label} 태그만 추천에 표시`;
        lab.addEventListener("click", activateFilter);
      }

      if (options.headingOnly) {
        row.classList.add("heading-only");
        container.appendChild(row);
        return row;
      }

      const vals = document.createElement("div");
      vals.className = "assembly-row-values";
      if (hasValues) {
        values.forEach((tag) => vals.appendChild(createAssemblyChip(tag, !!options.muted)));
      } else if (options.alwaysVisible) {
        const empty = document.createElement("span");
        empty.className = "assembly-empty-value";
        empty.textContent = options.placeholder || "없음";
        vals.appendChild(empty);
        if (options.target) empty.addEventListener("click", activateFilter);
      }
      if (hasControl) {
        const control = options.controlBuilder();
        if (control) vals.appendChild(control);
      }
      row.appendChild(vals);
      container.appendChild(row);
      return row;
    }

function createAssemblySwitch(tag, labelText) {
      const wrap = document.createElement("label");
      wrap.className = "assembly-switch";
      wrap.title = tag + " 태그 토글";

      const text = document.createElement("span");
      text.textContent = labelText || tag;

      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = isAssemblyTagSelected(tag);

      const rail = document.createElement("span");
      rail.className = "assembly-switch-rail";
      const knob = document.createElement("span");
      knob.className = "assembly-switch-knob";
      rail.appendChild(knob);

      input.addEventListener("change", () => {
        if (input.checked) activateTagEverywhere(tag);
        else deactivateTagEverywhere(tag);
      });

      wrap.appendChild(text);
      wrap.appendChild(input);
      wrap.appendChild(rail);
      return wrap;
    }

function appendAssemblyCustomRow(container, label, controlEl, options = {}) {
      const row = document.createElement("div");
      row.className = "assembly-row assembly-control-row"
        + (options.nested ? " nested" : "")
        + (options.separatorBefore ? " group-separator-before" : "")
        + (options.target ? " recommendation-filter-row" : "");

      const lab = document.createElement("div");
      lab.className = "assembly-row-label";


      const labelSpan = document.createElement("span");
      labelSpan.className = "assembly-row-label-text";
      labelSpan.textContent = label;
      lab.appendChild(labelSpan);

      if (options.target) {
        lab.title = `${label} 태그만 추천에 표시`;
        lab.addEventListener("click", (ev) => {
          if (ev.target.closest("button,input,select,textarea,label,.assembly-info-wrap")) return;
          ev.preventDefault();
          ev.stopPropagation();
          setCategoryRecommendationTarget(options.target, label);
        });
      }

      const vals = document.createElement("div");
      vals.className = "assembly-row-values assembly-control-values";
      if (controlEl) vals.appendChild(controlEl);

      row.appendChild(lab);
      row.appendChild(vals);
      container.appendChild(row);
      return row;
    }

function createAssemblySummaryGroup(entries = []) {
      const wrap = document.createElement("div");
      wrap.className = "assembly-summary-values";
      entries.forEach((entry) => {
        const chip = document.createElement("span");
        chip.className = "assembly-summary-chip"
          + (entry?.tone ? (" " + entry.tone) : "")
          + (entry?.empty ? " empty" : "");
        const key = document.createElement("span");
        key.className = "summary-key";
        key.textContent = String(entry?.label || "");
        const value = document.createElement("span");
        value.textContent = String(entry?.value || "없음");
        chip.appendChild(key);
        chip.appendChild(value);
        wrap.appendChild(chip);
      });
      return wrap;
    }

function characterCountTag(key, count) {
      const n = Math.max(0, Math.min(5, Number(count) || 0));
      if (!n) return "";
      if (key === "girls") return n === 1 ? "1girl" : `${n}girls`;
      return n === 1 ? "1boy" : `${n}boys`;
    }

function siblingTxtKeys(file) {
      const path = getFileRelativePath(file);
      const slash = path.lastIndexOf("/");
      const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
      const name = slash >= 0 ? path.slice(slash + 1) : path;
      const base = name.replace(/\.[^/.]+$/, "");
      return [
        dir + base + "_tag.txt",
        dir + base + ".txt",
        base + "_tag.txt",
        base + ".txt",
      ];
    }

function savedTagSourceKey(file) {
      return String(getFileRelativePath(file) || file?.name || "");
    }

async function readSiblingTags(file) {
      if(userSettings.wdTagRecognition==='all'||/\.prompt\.txt$/i.test(file?.name||''))window.__preserveLiteralUserTags=true;
      if (/\.prompt\.txt$/i.test(file?.name||"")) {preserveUnmatchedSavedTagFiles.add(savedTagSourceKey(file));return parseTagText(await file.text());}
      const keys = siblingTxtKeys(file),path=getFileRelativePath(file),base=path.replace(/\.[^/.]+$/,'');
      const candidates=Object.entries(textFilesByPath).filter(([key])=>key===base+'_tag.txt'||(key.startsWith(base+'_tag_')&&/^\d+\.txt$/i.test(key.slice((base+'_tag_').length))));
      candidates.sort(([a,fa],[b,fb])=>Number(fb.lastModified||0)-Number(fa.lastModified||0)||b.localeCompare(a,undefined,{numeric:true}));
      const exact=keys.slice(0,2).find(key=>!!textFilesByPath[key]);
      const matchedKey=candidates[0]?.[0]||exact||(!path.includes('/')?keys.find(key=>!!textFilesByPath[key]):null);
      const txtFile = matchedKey ? textFilesByPath[matchedKey] : null;
      if(/_tag(?:_\d+)?\.txt$/i.test(String(matchedKey||'')))window.__preserveLiteralUserTags=true;
      const sourceKey = savedTagSourceKey(file);
      if (!txtFile) {
        if (sourceKey) preserveUnmatchedSavedTagFiles.delete(sourceKey);
        return [];
      }

      // Original WD/raw .txt files keep the existing curated-list filter.
      // Files written by this tool (*_tag.txt) are user-owned output, so unknown/manual tags
      // must survive a later reload instead of being silently discarded.
      if (sourceKey) {
        if (/_tag(?:_\d+)?\.txt$/i.test(String(matchedKey || txtFile.name || ""))) preserveUnmatchedSavedTagFiles.add(sourceKey);
        else preserveUnmatchedSavedTagFiles.delete(sourceKey);
      }

      try {
        return parseTagText(await txtFile.text());
      } catch (err) {
        throw new Error(`TXT 태그 파일 읽기/파싱 실패 (${txtFile.name}): ${err?.message || String(err)}`);
      }
    }

function stateFromTags(tags) {
      const state = defaultState();
      const normalized = new Set(tags.map(normalizeTag));
      const matched = new Set();

      for (const norm of normalized) {
        const girlMatch = norm.match(/^([1-5])girls?$/);
        const boyMatch = norm.match(/^([1-5])boys?$/);
        if (girlMatch) {
          state.characterCounts.girls = Number(girlMatch[1]) || 0;
          matched.add(norm);
          continue;
        }
        if (boyMatch) {
          state.characterCounts.boys = Number(boyMatch[1]) || 0;
          matched.add(norm);
          continue;
        }
      }

      checkboxRegistry.forEach((entry) => {
        const possible = entry.getPossibleTags
          ? entry.getPossibleTags()
          : [(entry.getTag ? entry.getTag() : entry.tag)];
        const found = possible.find((tag) => normalized.has(normalizeTag(tag)));
        if (!found) return;
        state.checked[entry.key] = true;
        matched.add(normalizeTag(found));
        if (entry.groupId === "arm_pose") {
          state.armVariant[entry.groupId] = normalizeTag(found).startsWith("arm ") ? "arm" : "arms";
        }
      });

      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => o.tag && normalized.has(normalizeTag(o.tag)));
        state.radio[groupId] = chosen ? chosen.tag : "";
        if (chosen?.tag) matched.add(normalizeTag(chosen.tag));
      });


      if (interactionMetaRegistry.deriveStateFromNormalizedSet) {
        state.interactionMeta = interactionMetaRegistry.deriveStateFromNormalizedSet(normalized);
        state.interactionMode = state.interactionMeta.modes?.length === 1 ? state.interactionMeta.modes[0] : "";
      }
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        const matchedList = registry.setFromNormalizedSet ? registry.setFromNormalizedSet(normalized) : [];
        if (!state.structuredMeta) state.structuredMeta = {};
        state.structuredMeta[groupId] = registry.getState ? registry.getState() : {};
        (matchedList || []).forEach((normTag) => matched.add(normalizeTag(normTag)));
      });
      // Tags not consumed by dedicated people-state controllers are stored directly.
      // This replaces the removed full-dictionary checkbox/radio UI.
      const unmatched=[...normalized].filter((norm)=>!matched.has(norm));
      state.custom=unmatched.map((norm)=>({
        checked:true,
        tag:resolvePromptAliasToUiTag(norm),
        desc:"",
      }));
      state.acceptedRecommendationTags=[];
      return state;
    }

function reportTagLoadError(file, err) {
      console.error("이미지 태그 불러오기 실패:", getFileRelativePath(file), err);
      let notice = document.getElementById("tagLoadError");
      if (!notice) {
        notice = document.createElement("div");
        notice.id = "tagLoadError";
        notice.setAttribute("role", "alert");
        notice.style.cssText = "padding:12px;margin:8px;border:1px solid #ef7777;background:#3b2020;color:#fff;white-space:pre-wrap";
        filenameTag.parentNode.insertBefore(notice, filenameTag);
      }
      notice.hidden = false;
      notice.textContent = `태그를 불러오지 못했습니다: ${file.name}\n${err?.message || String(err)}\nTXT 파일을 수정한 뒤 폴더를 다시 열어 주세요.`;
      try {
        window.__taggerActivityLog?.("load_error", {path:getFileRelativePath(file), message:err?.message || String(err)});
      } catch (logError) {
        console.error("태그 오류 기록 실패:", logError);
      }
    }

async function getNonOverwritingTxtName(parentDir, base, overwrite=userSettings.overwriteExisting) {
      const primary = base + "_tag.txt";
      if (overwrite) return primary;
      try {
        await parentDir.getFileHandle(primary, { create:false });
      } catch (err) {
        if (err?.name === "NotFoundError") return primary;
        throw err;
      }
      for (let i=1; i<10000; i++) {
        const candidate = base + "_tag_" + String(i).padStart(3,"0") + ".txt";
        try {
          await parentDir.getFileHandle(candidate, { create:false });
        } catch (err) {
          if (err?.name === "NotFoundError") return candidate;
          throw err;
        }
      }
      throw new Error("저장 가능한 새 TXT 파일명을 만들지 못했습니다.");
    }

function deepCloneJson(value) {
      return value == null ? value : JSON.parse(JSON.stringify(value));
    }

function triggerDownload(filename, content, mimeType = "application/json") {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 0);
    }

function generationNewest(a,b){const stamp=x=>Number(x.finishedAt||x.startedAt||x.snapshot?.createdAt)||0;return stamp(b)-stamp(a)||(Number(b.requestOrder)||0)-(Number(a.requestOrder)||0)||String(b.id||'').localeCompare(String(a.id||''));}
function generationCommandNewest(a,b){
  const stamp=row=>Number(row.requestedAt)||Number(row.snapshot?.createdAt)||Number(row.startedAt)||Number(row.finishedAt)||0;
  const left=String(a.id||''),right=String(b.id||'');
  return stamp(b)-stamp(a)||(Number(b.requestOrder)||0)-(Number(a.requestOrder)||0)||
    (Number(a.outputIndex)||0)-(Number(b.outputIndex)||0)||(left<right?1:left>right?-1:0);
}

function inferOptionalAssemblyBlocksFromItems(items = []) {
      const found = new Set();
      OPTIONAL_ASSEMBLY_CATEGORY_DEFS.forEach((cfg) => {
        const schema = getAssemblyBlockSchema(cfg.key);
        if (!schema) return;
        const matchers = (schema.rows || []).map((row) => row?.matcher).filter(Boolean);
        if ((items || []).some((item) => matchers.some((matcher) => matcherMatchesTag(item?.raw || "", matcher)))) {
          found.add(cfg.key);
        }
      });
      return OPTIONAL_ASSEMBLY_CATEGORY_DEFS.map((cfg) => cfg.key).filter((key) => found.has(key));
    }

function getAssemblyTagsForCategory(key, items = getSelectedAssemblyItems()) {
      const schema = getAssemblyBlockSchema(key);
      if (!schema) return [];
      const used = new Set();
      const out = [];
      (schema.rows || []).forEach((row) => {
        if (!row?.matcher) return;
        collectAssemblyTags([row.matcher], { items, used }).forEach((tag) => out.push(tag));
      });
      return out;
    }

function stateFromTags(tags) {
      const state = defaultState();
      const normalized = new Set(tags.map(normalizeTag));
      const matched = new Set();
      for (const norm of normalized) {
        const girlMatch = norm.match(/^([1-5])girls?$/);
        const boyMatch = norm.match(/^([1-5])boys?$/);
        if (girlMatch) { state.characterCounts.girls = Number(girlMatch[1]) || 0; matched.add(norm); continue; }
        if (boyMatch) { state.characterCounts.boys = Number(boyMatch[1]) || 0; matched.add(norm); continue; }
      }
      checkboxRegistry.forEach((entry) => {
        const possible = entry.getPossibleTags ? entry.getPossibleTags() : [(entry.getTag ? entry.getTag() : entry.tag)];
        const found = possible.find((tag) => normalized.has(normalizeTag(tag)));
        if (!found) return;
        state.checked[entry.key] = true;
        matched.add(normalizeTag(found));
        if (entry.groupId === "arm_pose") {
          state.armVariant[entry.groupId] = state.armVariant[entry.groupId] && typeof state.armVariant[entry.groupId] === "object" ? state.armVariant[entry.groupId] : {};
          state.armVariant[entry.groupId][entry.key] = normalizeTag(found).startsWith("arm ") && !normalizeTag(found).startsWith("arms ") ? "arm" : "arms";
        }
      });
      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => o.tag && normalized.has(normalizeTag(o.tag)));
        state.radio[groupId] = chosen ? chosen.tag : "";
        if (chosen?.tag) matched.add(normalizeTag(chosen.tag));
      });
      if (interactionMetaRegistry.deriveStateFromNormalizedSet) {
        state.interactionMeta = interactionMetaRegistry.deriveStateFromNormalizedSet(normalized);
        state.interactionMode = state.interactionMeta.modes?.length === 1 ? state.interactionMeta.modes[0] : "";
      }
      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        const matchedList = registry.setFromNormalizedSet ? registry.setFromNormalizedSet(normalized) : [];
        if (!state.structuredMeta) state.structuredMeta = {};
        state.structuredMeta[groupId] = registry.getState ? registry.getState() : {};
        (matchedList || []).forEach((normTag) => matched.add(normalizeTag(normTag)));
      });
      const restoredDictionaryTags = new Set();
      (tags || []).forEach((tag) => {
        const norm = normalizeTag(tag);
        if (!TAG_GROUP_BY_NORM.has(norm) || matched.has(norm) || restoredDictionaryTags.has(norm)) return;
        restoredDictionaryTags.add(norm);
        state.custom.push({checked:true, tag:resolvePromptAliasToUiTag(tag), desc:getTagDescription(tag)});
        matched.add(norm);
      });
      state.manualAssemblyBlocks = inferOptionalAssemblyBlocksFromItems((tags || []).map((tag) => ({ raw:tag })));
      state.acceptedRecommendationTags = [];

      const activeImageFile = imageFiles?.[currentIndex] || null;
      const activeSourceKey = activeImageFile ? savedTagSourceKey(activeImageFile) : "";
      const preserveUnmatched = userSettings.wdTagRecognition === "all" || (!!activeSourceKey && preserveUnmatchedSavedTagFiles.has(activeSourceKey));
      if (preserveUnmatched) {
        const skipAsGenerated = new Set(matched);

        // Fixed/custom prompt fields are independently persisted in settings. Do not turn
        // their tokens into per-image custom rows when reading the combined saved prompt.
        [customPromptTopEl, customPromptCharacterEl, customPromptExtraEl, customPromptBottomEl]
          .forEach((el) => parseTagText(el?.value || "").forEach((tag) => skipAsGenerated.add(normalizeTag(tag))));

        // Dependency outputs belong to their source tag. Restoring them as independent
        // custom tags would make them remain after the source tag is removed.
        if(userSettings.wdTagRecognition!=="all")normalized.forEach((sourceNorm) => {
          // FORCED_DEPENDENCIES lives inside the later workbench runtime IIFE.
          // Read the exported map instead so stateFromTags() does not depend on that local scope.
          const deps = window.__taggerForcedDependencies?.[sourceNorm] || [];
          deps.forEach((dep) => skipAsGenerated.add(normalizeTag(dep)));
        });

        const customSeen = new Set();
        (tags || []).forEach((rawTag) => {
          const raw = String(rawTag || "").trim();
          const norm = normalizeTag(raw);
          if (!norm || matched.has(norm) || skipAsGenerated.has(norm) || customSeen.has(norm)) return;
          if (/^([1-5])(?:girls?|boys?)$/.test(norm)) return;
          // Known dictionary tags continue to be reconstructed by their normal controls.
          if (TAG_GROUP_BY_NORM.has(norm)) return;
          customSeen.add(norm);
          state.custom.push({ checked:true, tag:raw, desc:"" });
        });
      }
      return state;
    }

function renderOptionalAssemblyBlock(board, key) {
      const schema = getAssemblyBlockSchema(key);
      if (!schema) return;

      appendAssemblyBlock(board, key, String(schema.label || key), (block) => {
        const used = new Set();
        (schema.rows || []).forEach((row, index) => {
          if (!row?.matcher) return;
          const values = collectAssemblyTags([row.matcher], { used });
          appendAssemblyRow(block, String(row.label || row.key || "태그"), values, {
            target:{ blockKey:key, groupKey:String(row.key || row.label || index), ...row.matcher },
            separatorBefore:index > 0,
          });
        });
      }, { onRemove: () => removeOptionalAssemblyBlock(key) });
    }

function getArmVariantPair(tag) {
      const norm = normalizeTag(tag);
      const group = TAG_GROUPS.find((g) => g.id === "arm_pose");
      if (!group) return null;
      for (const sub of (group.subgroups || [])) {
        for (const item of (sub.tags || [])) {
          if (!item?.variant || !item?.base) continue;
          const plural = item.plural || ((item.prefixPlural || "arms") + " " + item.base);
          const singular = item.singular || ((item.prefixSingular || "arm") + " " + item.base);
          if (normalizeTag(plural) === norm || normalizeTag(singular) === norm) {
            return { item, plural, singular, subgroupName:sub.name || "" };
          }
        }
      }
      return null;
    }

function setArmVariantForTag(tag, mode) {
      const pair = getArmVariantPair(tag);
      if (!pair) return false;
      const targetNorms = new Set([normalizeTag(pair.plural), normalizeTag(pair.singular)]);
      const entry = checkboxRegistry.find((candidate) => {
        if (candidate.groupId !== "arm_pose") return false;
        const possible = candidate.getPossibleTags ? candidate.getPossibleTags() : [candidate.tag];
        return possible.some((value) => targetNorms.has(normalizeTag(value)));
      });
      if (!entry) return false;
      if (entry.setVariantMode) entry.setVariantMode(mode);
      else if (entry.setVariantFromTag) entry.setVariantFromTag(mode === "arm" ? pair.singular : pair.plural);
      return true;
    }

function createAssemblyChip(tag, muted = false) {
      const chip = document.createElement("span");
      chip.dataset.tag = normalizeTag(tag);
      chip.dataset.rawTag = String(tag || "").trim();
      const { state } = getDisplayStateForTag(tag);
      chip.className = "assembly-chip"
        + (muted ? " muted" : "")
        + (state === "recommended" ? " recommended" : "")
        + (state === "discouraged" ? " discouraged" : "");
      chip.title = "클릭하면 태그 조립 및 자동 프롬프트에서 제거됩니다.";
      const label = document.createElement("span");
      label.textContent = getAssemblyChipLabel(tag);
      chip.appendChild(label);
      const score = document.createElement("span");
      score.className = "assembly-score";
      setTagScore(score, getTagEstimateForDisplay(tag));
      chip.appendChild(score);
      const pair = getArmVariantPair(tag);
      if (pair) {
        chip.classList.add("arm-variant-chip");
        const mode = normalizeTag(tag) === normalizeTag(pair.singular) ? "arm" : "arms";
        const toggle = document.createElement("span");
        toggle.className = "arm-chip-variant-toggle" + (mode === "arm" ? " single" : "");
        toggle.textContent = mode === "arm" ? "1팔" : "2팔";
        toggle.title = mode === "arm" ? "한팔형 → 양팔형" : "양팔형 → 한팔형";
        toggle.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
        toggle.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (setArmVariantForTag(tag, mode === "arm" ? "arms" : "arm")) {
            renderPrompt(); scheduleRecommendations();
          }
        });
        chip.appendChild(toggle);
      }
      const remove = document.createElement("span");
      remove.className = "assembly-remove";
      remove.textContent = "×";
      remove.setAttribute("role", "button");
      remove.setAttribute("aria-label", `${tag} 삭제`);
      remove.title = "태그 삭제";
      remove.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      remove.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      remove.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!confirmTagRemovalIfNeeded(tag)) return;
        const item = findAutoPromptItemByTag(tag);
        if (item) removeAutoPromptItem(item); else deactivateTagEverywhere(tag);
      });
      chip.appendChild(remove);
      chip.title = "태그를 설정한 삭제 방식으로 제거할 수 있습니다.";
      enableDraggableText(chip, () => getVisibleLabelForTag(tag));
      return chip;
    }

function syncOptionalAssemblyBlockOrder() {
      const autoKeys = inferOptionalAssemblyBlocksFromItems(getSelectedAssemblyItems());
      autoKeys.forEach((key) => {
        if (key === assemblyBlockSuppressedAutoKey) return;
        if (!assemblyOptionalBlockOrder.includes(key)) assemblyOptionalBlockOrder.push(key);
      });
      assemblyOptionalBlockOrder = assemblyOptionalBlockOrder.filter((key, idx) => OPTIONAL_ASSEMBLY_CATEGORY_KEYS.includes(key) && assemblyOptionalBlockOrder.indexOf(key) === idx);
    }

function removeOptionalAssemblyBlock(key) {
      const tags = [...new Set(getAssemblyTagsForCategory(key))];
      assemblyBlockSuppressedAutoKey = key;
      assemblyOptionalBlockOrder = assemblyOptionalBlockOrder.filter((item) => item !== key);
      tags.forEach((tag) => deactivateTagEverywhere(tag));
      assemblyBlockSuppressedAutoKey = "";
      assemblyOptionalBlockOrder = assemblyOptionalBlockOrder.filter((item) => item !== key);
      renderPrompt();
      scheduleRecommendations();
    }

function getAssemblyCategoryIcon(key) {
      const src = ASSEMBLY_CATEGORY_ICONS[key] || ASSEMBLY_CATEGORY_ICONS.basic;
      return `<img class="category-icon-img" src="${src}" alt="" aria-hidden="true">`;
    }

function getAssemblyCategoryClassName(key) {
      return `cat-${String(key || "misc").replace(/_/g,'-')}`;
    }

function ensureAssemblyCategorySidebar() {
      const grid = document.querySelector(".workbench-grid");
      const recommendCard = grid?.querySelector(".category-recommend-card");
      const secondLevel = document.getElementById("RecommendTabBar");
      if (!grid || !recommendCard || !secondLevel) return null;

      let sidebar = document.getElementById("assemblyCategorySidebar");
      if (!sidebar) {
        sidebar = document.createElement("div");
        sidebar.id = "assemblyCategorySidebar";
        sidebar.className = "assembly-category-sidebar";
        const buttons = document.createElement("div");
        buttons.id = "assemblyCategorySidebarButtons";
        buttons.className = "assembly-category-sidebar-buttons";
        sidebar.appendChild(buttons);
      }

      if (sidebar.parentElement !== recommendCard || sidebar.nextElementSibling !== secondLevel) {
        recommendCard.insertBefore(sidebar, secondLevel.parentElement===recommendCard?secondLevel:secondLevel.parentElement);
      }
      return sidebar;
    }

function renderAssemblyCategorySidebar() {
      const sidebar = ensureAssemblyCategorySidebar();
      const buttonsWrap = document.getElementById("assemblyCategorySidebarButtons");
      if (!sidebar || !buttonsWrap) return;

      const schemaBlocks = TAG_DICTIONARY?.assembly?.blocks || {};
      const categories = Object.entries(schemaBlocks)
        .filter(([key]) => key !== "misc")
        .map(([key, schema]) => ({ key, label:String(schema?.label || key) }));

      const browser = window.__cardBrowser;
      const activeKey = browser?.activeCategory || getActiveRecommendationBlockKey() || "";

      const paragraphs = TAG_DICTIONARY.assembly.categoryParagraphs || [];
      const columns = ['minmax(0,1fr)'];
      categories.forEach(cfg => {
        if (paragraphs.some(keys => keys[0] === cfg.key)) columns.push('8px');
        columns.push('minmax(0,1fr)');
      });
      buttonsWrap.style.setProperty('--category-columns', columns.join(' '));
      buttonsWrap.style.setProperty("--primary-tab-count", String(categories.length + 1));
      buttonsWrap.replaceChildren();
      sidebar.title = "1단계 태그군 선택";

      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "assembly-category-rail-btn recommendation-category-selector primary-all-tab";
      allBtn.dataset.categoryKey = "";
      allBtn.innerHTML = '<span class="primary-all-label">ALL</span>';
      allBtn.title = "전체 태그 · 추천 점수순";
      allBtn.setAttribute("aria-label", allBtn.title);
      allBtn.setAttribute("aria-pressed", String(!activeKey));
      allBtn.classList.toggle("active", !activeKey);
      allBtn.addEventListener("click", () => {
        window.__cardBrowser?.clearFilter?.();
      });
      buttonsWrap.appendChild(allBtn);

      categories.forEach((cfg) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `assembly-category-rail-btn recommendation-category-selector ${getAssemblyCategoryClassName(cfg.key)}`;
        btn.dataset.categoryKey = cfg.key;
        const paragraph = paragraphs.findIndex(keys => keys.includes(cfg.key));
        if (paragraph >= 0) {
          btn.dataset.categoryParagraph = String(paragraph);
          if (paragraphs[paragraph][0] === cfg.key) {
            const divider = document.createElement('span');
            divider.className = 'category-paragraph-divider';
            divider.setAttribute('role', 'separator');
            divider.setAttribute('aria-orientation', 'vertical');
            buttonsWrap.appendChild(divider);
          }
        }
        btn.innerHTML = getAssemblyCategoryIcon(cfg.key);
        btn.title = cfg.label;
        btn.setAttribute("aria-label", `${cfg.label} 태그 보기`);
        btn.setAttribute("aria-pressed", String(activeKey === cfg.key));
        btn.classList.toggle("active", activeKey === cfg.key);
        btn.addEventListener("click", () => {
          window.__cardBrowser?.setCategory?.(cfg.key);
        });
        buttonsWrap.appendChild(btn);
      });
    }

function appendAssemblyBlock(board, blockKey, title, buildFn, options = {}) {
      const block = document.createElement("div");
      block.className = "assembly-block";
      block.dataset.blockKey = blockKey;
      block.classList.add(getAssemblyCategoryClassName(blockKey));

      const config = getRecommendationBlockConfig(blockKey);
      if (config?.accent) block.style.setProperty("--block-accent-rgb", config.accent);
      if (getActiveRecommendationBlockKey() === blockKey) block.classList.add("block-filter-active");

      const head = document.createElement("div");
      head.className = "assembly-block-head" + (options.onRemove ? " with-close" : "");
      const headMain = document.createElement("div");
      headMain.className = "assembly-block-head-main";
      const icon = document.createElement("span");
      icon.className = `assembly-block-icon ${getAssemblyCategoryClassName(blockKey)}`;
      icon.innerHTML = getAssemblyCategoryIcon(blockKey);
      icon.title = title;
      const h = document.createElement("div");
      h.className = "assembly-block-title";
      h.textContent = title;
      headMain.append(icon, h);
      head.appendChild(headMain);

      headMain.title = config ? `${config.label} 전체 태그 보기` : "";
      headMain.addEventListener("click", (ev) => {
        if (!config) return;
        ev.preventDefault();
        ev.stopPropagation();
        setBlockRecommendationFilter(blockKey);
      });

      if (options.headerControlBuilder) {
        const control = options.headerControlBuilder();
        if (control) head.appendChild(control);
      }
      if (options.onRemove) {
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "assembly-block-close";
        closeBtn.textContent = "×";
        closeBtn.title = `${title} 블록 삭제`;
        closeBtn.setAttribute("aria-label", closeBtn.title);
        closeBtn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          options.onRemove();
        });
        head.appendChild(closeBtn);
      }

      block.appendChild(head);
      const rowCountBefore = block.children.length;
      buildFn(block, false);
      const activeHeaderControl = !!block.querySelector(".assembly-block-head .assembly-switch input:checked");
      if (block.children.length <= rowCountBefore && !activeHeaderControl) return;
      board.appendChild(block);
    }

function renderAssemblyBoard() {
      recognizedPromptPreview.innerHTML = "";
      const board = document.createElement("div");
      board.className = "assembly-board";
      assemblyRenderItemsSnapshot = getSelectedAssemblyItems();
      syncOptionalAssemblyBlockOrder();

      appendAssemblyBlock(board, "people", "인물", (block) => {
        const used=new Set();
        const girlCount=Number(characterCountRegistry.girls?.get?.()) || 0;
        const boyCount=Number(characterCountRegistry.boys?.get?.()) || 0;
        const soloOwner=boyCount && !girlCount ? "male_age" : "female_age";
        (getAssemblyBlockSchema("people")?.rows || []).forEach(row=>{
          if(!row.matcher)return;
          let matcher=row.matcher;
          if(Array.isArray(matcher.tags) && ["female_age","male_age"].includes(row.key) && row.key!==soloOwner){
            matcher={...matcher,tags:matcher.tags.filter(tag=>tag!=="solo")};
          }
          const values=collectAssemblyTags([matcher],{used});
          appendAssemblyRow(block,row.label,values,{target:{blockKey:"people",groupKey:row.key,...row.matcher}});
        });
      });

      appendAssemblyBlock(board, "basic", "자세/앵글", (block) => {
        const positionRows = ["solo_pose","detail_pose","positions","pose_misc"]
          .map((rowKey) => {
            const schemaRow = getAssemblySchemaRow("basic",rowKey);
            return schemaRow?.matcher
              ? { rowKey, schemaRow, values:collectAssemblyTags([schemaRow.matcher]) }
              : null;
          }).filter(Boolean);
        const visiblePositions = positionRows.filter((entry) => entry.values.length);
        if (visiblePositions.length) {
          appendAssemblyRow(block, "자세", [], {
            headingOnly:true,
            target:{ blockKey:"basic" }
          });
          visiblePositions.forEach(({rowKey,schemaRow,values}) => {
            appendAssemblyRow(block, schemaRow.label, values, {
              nested:true,
              nestedLevel:rowKey === "detail_pose" ? 2 : 1,
              target:{ blockKey:"basic", groupKey:rowKey, ...schemaRow.matcher }
            });
          });
        }

        const angleRows = ["basic_angle","vertical_angle","pov_angle"]
          .map((rowKey) => {
            const schemaRow = getAssemblySchemaRow("basic",rowKey);
            return schemaRow?.matcher
              ? { rowKey, schemaRow, values:collectAssemblyTags([schemaRow.matcher]) }
              : null;
          }).filter(Boolean);
        const visibleAngles = angleRows.filter((entry) => entry.values.length);
        if (visibleAngles.length) {
          appendAssemblyRow(block, "앵글", [], {
            headingOnly:true,
            separatorBefore:visiblePositions.length > 0,
            target:{ blockKey:"basic" }
          });
          visibleAngles.forEach(({rowKey,schemaRow,values}) => {
            appendAssemblyRow(block, schemaRow.label, values, {
              nested:true,
              target:{ blockKey:"basic", groupKey:rowKey, ...schemaRow.matcher }
            });
          });
        }
      });

      assemblyOptionalBlockOrder.forEach((key) => renderOptionalAssemblyBlock(board, key));
      const shownTags = new Set([...board.querySelectorAll(".assembly-chip[data-tag]")]
        .map(chip => normalizeTag(chip.dataset.rawTag || chip.dataset.tag)));
      const leftovers = [...new Map(assemblyRenderItemsSnapshot
        .filter(item => item.kind !== "count" && normalizeTag(item.raw) !== "solo"
          && !/^\d+\s*(?:girls?|boys?)$/.test(normalizeTag(item.raw)))
        .map(item => [normalizeTag(item.raw), item.raw])).values()]
        .filter(tag => tag && !shownTags.has(normalizeTag(tag)));
      if (leftovers.length) appendAssemblyBlock(board, "misc", "기타", block => {
        block.classList.add("cat-misc");
        const cloud = document.createElement("div");
        cloud.className = "assembly-misc-cloud";
        leftovers.forEach(tag => cloud.appendChild(createAssemblyChip(tag)));
        block.appendChild(cloud);
      });
      recognizedPromptPreview.appendChild(board);
      renderAssemblyCategorySidebar();
      initializeAssemblyTriStateBoxes(board);
      scheduleAssemblyMasonryLayout(board);
      syncRecommendCharacterControls();
      assemblyRenderItemsSnapshot = null;
    }
