/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function migrateRecommendation(data){
      const renameKeys=table=>{if(!table||typeof table!=='object')return;for(const key of Object.keys(table)){const next=canonicalTag(key);if(next===key)continue;if(next&&!Object.hasOwn(table,next))table[next]=table[key];delete table[key];}};
      renameKeys(data.candidates);renameKeys(data.relations);
      for(const seed of Object.values(data.relations||{}))renameKeys(seed.r||seed.candidates);
      return data;
    }

function tagMatchesRecommendationTarget(tag, target = null) {
      if (!target || typeof target !== "object") return true;

      if (Array.isArray(target.tags)) {
        return target.tags.some((item) => normalizeTag(item) === normalizeTag(tag));
      }
      if (Array.isArray(target.matchers)) {
        return target.matchers.some((matcher) => matcherMatchesTag(tag, matcher));
      }

      const specificKeys = [
        "groupId","sectionKey","sectionKeys","bundleKey","bundleKeys",
        "subgroupKey","subgroupKeys","sectionTitle","sectionTitleIncludes",
        "bundleLabel","bundleLabelIncludes","subgroupName"
      ];
      if (specificKeys.some((key) => target[key] !== undefined && target[key] !== null && target[key] !== "")) {
        return tagMatchesContext(tag, target);
      }

      if (target.blockKey) {
        const config = getRecommendationBlockConfig(target.blockKey);
        if (!config) return false;
        if (target.groupKey) {
          const group = config.groups.find((item) => item.key === target.groupKey || item.label === target.groupKey);
          return !!group && tagMatchesAnyBlockMatcher(tag, group.matchers);
        }
        return config.groups.some((group) => tagMatchesAnyBlockMatcher(tag, group.matchers));
      }
      return true;
    }

function getRecommendationBlockConfig(blockKey) {
      return ASSEMBLY_BLOCK_RECOMMENDATION_CONFIG[blockKey] || null;
    }

function getBlockKeyForCategoryTarget(target = {}) {
      if (target?.blockKey) return target.blockKey;
      const groupId = target?.groupId || "";
      if (TAG_DICTIONARY.structure === "category-subcategory-tag" && TAG_DICTIONARY.assembly.blocks[groupId]) return groupId;
      if (groupId === "character_relations" || groupId === "character_count" || groupId === "character_age") return "people";
      if (groupId === "pose_simple") return "basic";
      if (groupId === "expression_meta" || groupId === "face_visibility") return "expression_view";
      if (groupId === "angle_meta") {
        if (target.sectionKey === "gaze_angle" || target.sectionTitle === "시선 처리") return "expression_view";
        return "basic";
      }
      if (groupId === "interaction") return "interaction";
      if (["arm_pose","leg_pose"].includes(groupId)) return "limbs";
      if (groupId === "body_torso") return "torso";
      if (groupId === "genital_parts") return "genitals";
      if (groupId === "clothing") return "clothing";
      if (groupId === "internal_view") return "genitals";
      if (groupId === "detail_effects") return "effects";
      if (groupId === "bondage_props") return "bondage";
      if (groupId === "tentacle_meta") return "tentacles";
      if (groupId === "toy_piercing") return "genitals";
      if (groupId === "animal_cosplay") return "animal";
      if (groupId === "character") return "people";
      return "";
    }

function getActiveRecommendationBlockKey() {
      return categoryRecommendationFilters[0]?.target?.blockKey || "";
    }

function applyRecommendationBlockTheme(blockKey = "", flash = false) {
      const card = document.querySelector(".category-recommend-card");
      const config = getRecommendationBlockConfig(blockKey);
      if (card) {
        card.classList.toggle("block-filter-active", !!config);
        card.style.setProperty("--recommend-accent-rgb", config?.accent || "95,179,163");
        if (flash) {
          card.classList.remove("block-filter-flash");
          void card.offsetWidth;
          card.classList.add("block-filter-flash");
          clearTimeout(card._blockFlashTimer);
          card._blockFlashTimer = setTimeout(() => card.classList.remove("block-filter-flash"), 420);
        }
      }
      document.querySelectorAll(".assembly-block[data-block-key]").forEach((block) => {
        block.classList.toggle("block-filter-active", !!blockKey && block.dataset.blockKey === blockKey);
      });
      const characterControls = document.getElementById("characterRecommendControls");
      if (characterControls) {
        characterControls.classList.toggle("recommend-character-controls-visible", blockKey === "basic");
      }
    }

function setBlockRecommendationFilter(blockKey, { flash = true } = {}) {
      const config = getRecommendationBlockConfig(blockKey);
      if (!config) return false;

      categoryRecommendationFilters = [{
        target: { blockKey },
        label: config.label,
      }];
      if (categoryRecommendSearchInput) categoryRecommendSearchInput.value = "";

      updateCategoryFilterButtons();
      applyRecommendationBlockTheme(blockKey, flash);
      window.__cardBrowser?.setCategory?.(blockKey, { fromLegacy:true });
      renderAssemblyCategorySidebar();
      return true;
    }

function setCategoryRecommendationTarget(target, label) {
      if (!target) {
        categoryRecommendationFilters = [];
        updateCategoryFilterButtons();
        applyRecommendationBlockTheme("");
        window.__cardBrowser?.clearFilter?.({ fromLegacy:true });
        renderAssemblyCategorySidebar();
        return true;
      }

      const mappedBlock = getBlockKeyForCategoryTarget(target);
      const nextTarget = { ...target };
      if (mappedBlock && !nextTarget.blockKey) nextTarget.blockKey = mappedBlock;

      categoryRecommendationFilters = [{
        target: nextTarget,
        label: String(label || getRecommendationBlockConfig(mappedBlock)?.label || "선택 카테고리")
      }];
      if (categoryRecommendSearchInput) categoryRecommendSearchInput.value = "";

      updateCategoryFilterButtons();
      applyRecommendationBlockTheme(mappedBlock);
      window.__cardBrowser?.setTarget?.(nextTarget, String(label || ""), {
        categoryKey:mappedBlock,
        fromLegacy:true
      });
      renderAssemblyCategorySidebar();
      return true;
    }

function getRecommendationMetadataNode(target = {}) {
      if (TAG_DICTIONARY.structure === "category-subcategory-tag") {
        const group = TAG_GROUPS.find(item => item.id === (target.blockKey || getBlockKeyForCategoryTarget(target)));
        if (!group) return null;
        const subgroup = group.subgroups.find(sub => sub.key === (target.groupKey || target.subgroupKey));
        return subgroup || group;
      }
      const group = TAG_GROUPS.find((item) => item.id === target.groupId);
      if (!group) return null;

      let scopeSections = Array.isArray(group.sections) ? group.sections : [];

      if (target.sectionKey) {
        const section = scopeSections.find((item) => item.key === target.sectionKey);
        if (section) return section;
      }
      if (Array.isArray(target.sectionKeys) && target.sectionKeys.length) {
        const section = scopeSections.find((item) => target.sectionKeys.includes(item.key));
        if (section) return section;
      }

      const stableBundles = scopeSections.flatMap((section) =>
        (section.bundles || []).map((bundle) => ({ bundle, section }))
      );
      if (target.bundleKey) {
        const hit = stableBundles.find(({ bundle }) => bundle.key === target.bundleKey);
        if (hit) return hit.bundle;
      }
      if (Array.isArray(target.bundleKeys) && target.bundleKeys.length) {
        const hit = stableBundles.find(({ bundle }) => target.bundleKeys.includes(bundle.key));
        if (hit) return hit.bundle;
      }
      if (target.subgroupKey && Array.isArray(group.subgroups)) {
        const subgroup = group.subgroups.find((item) => item.key === target.subgroupKey);
        if (subgroup) return subgroup;
      }

      if (target.sectionTitle) {
        const wanted = normalizeUiText(target.sectionTitle);
        const section = scopeSections.find((item) => normalizeUiText(item.title) === wanted);
        if (section) return section;
      }

      if (target.sectionTitleIncludes) {
        const wanted = normalizeUiText(target.sectionTitleIncludes);
        const section = scopeSections.find((item) => normalizeUiText(item.title).includes(wanted));
        if (section) return section;
      }

      const allBundles = scopeSections.flatMap((section) =>
        (section.bundles || []).map((bundle) => ({ bundle, section }))
      );

      if (target.bundleKey) {
        const bundle = scope.querySelector(`[data-bundle-key="${CSS.escape(target.bundleKey)}"]`);
        if (bundle) return bundle;
      }
      if (target.sectionKey) {
        const section = scope.querySelector(`[data-section-key="${CSS.escape(target.sectionKey)}"]`);
        if (section) return section.closest('.interaction-section') || section;
      }
      if (target.subgroupKey) {
        const subgroup = scope.querySelector(`[data-subgroup-key="${CSS.escape(target.subgroupKey)}"]`);
        if (subgroup) return subgroup.closest('.subgroup-details') || subgroup;
      }

      if (target.bundleLabel) {
        const wanted = normalizeUiText(target.bundleLabel);
        const hit = allBundles.find(({ bundle }) => normalizeUiText(bundle.label) === wanted);
        if (hit) return hit.bundle;
      }

      if (target.bundleLabelIncludes) {
        const wanted = normalizeUiText(target.bundleLabelIncludes);
        const hit = allBundles.find(({ bundle }) => normalizeUiText(bundle.label).includes(wanted));
        if (hit) return hit.bundle;
      }

      if (target.subgroupName && Array.isArray(group.subgroups)) {
        const wanted = normalizeUiText(target.subgroupName);
        const subgroup = group.subgroups.find((item) => normalizeUiText(item.name) === wanted);
        if (subgroup) return subgroup;
      }

      return group;
    }

function getRecommendationField(record, kind, longName, fallback = 0) {
      if (!record || typeof record !== "object") return fallback;
      if (Object.prototype.hasOwnProperty.call(record, longName)) return record[longName];
      const schemaAlias = recommendationFieldAliases?.[kind]?.[longName];
      if (schemaAlias && Object.prototype.hasOwnProperty.call(record, schemaAlias)) return record[schemaAlias];
      const builtinAlias = RECOMMEND_BUILTIN_COMPACT_ALIASES?.[kind]?.[longName];
      if (builtinAlias && Object.prototype.hasOwnProperty.call(record, builtinAlias)) return record[builtinAlias];
      return fallback;
    }

function getRecommendationCandidateCount(record) {
      return Number(getRecommendationField(record, "candidate", "count", 0)) || 0;
    }

function getRecommendationCandidateBaseline(record) {
      return Number(getRecommendationField(record, "candidate", "baseline_probability", 0)) || 0;
    }

function getRecommendationSeedCount(record) {
      return Number(getRecommendationField(record, "seed", "count", 0)) || 0;
    }

function getRecommendationSeedProbability(record) {
      return Number(getRecommendationField(record, "seed", "probability", 0)) || 0;
    }

function getRecommendationSeedCandidates(record) {
      const value = getRecommendationField(record, "seed", "candidates", null);
      return value && typeof value === "object" ? value : {};
    }

function getRecommendationPairNumber(record, longName, fallback = 0) {
      const value = Number(getRecommendationField(record, "pair", longName, fallback));
      return Number.isFinite(value) ? value : fallback;
    }

function isRecommendationSparseZeroMode() {
      return Boolean(recommendationData?.schema?.drop_zero_joint);
    }

function initializeRecommendationTriStateBoxes(root) {
      if (!root) return;
      requestAnimationFrame(() => {
        root.querySelectorAll(".recommend-subgroup-box").forEach((box) => {
          const header = box.querySelector(":scope > .recommend-subgroup-title");
          const content = box.querySelector(":scope > .recommend-subgroup-tags");
          prepareTriStateTagBox(box, header, content, ".recommend-chip, .tag-search-chip");
        });
      });
    }

function getSeedWeight(groupId) {
      return Number(SEED_GROUP_WEIGHTS[groupId]) || 1;
    }

function getSeedBucketId(groupId) {
      return SEED_GROUP_BUCKETS[groupId] || groupId || "misc";
    }

function getSeedBucketWeight(bucketId, fallbackGroupId = "") {
      if (Object.prototype.hasOwnProperty.call(SEED_BUCKET_WEIGHTS, bucketId)) {
        return Number(SEED_BUCKET_WEIGHTS[bucketId]) || 1;
      }
      return getSeedWeight(fallbackGroupId);
    }

function getSelectedSeedEntries() {
      const entries = [];
      const seen = new Set();
      const add = (tag, groupId) => {
        const value = String(tag || "").trim();
        const norm = normalizeTag(value);
        if (window.__cardManager?.isCustom(value)||window.__cardManager?.isEnabled(value)===false)return;
        if (!norm || !SEED_GROUP_IDS.has(groupId) || norm.startsWith('background-')) return;
        const key = groupId + "|" + norm;
        if (seen.has(key)) return;
        seen.add(key);
        const bucketId = getSeedBucketId(groupId);
        entries.push({
          tag: value,
          groupId,
          bucketId,
          groupWeight: getSeedWeight(groupId),
          bucketWeight: getSeedBucketWeight(bucketId, groupId),
          weight: 0,
        });
      };

      // 인물 수는 일반 checkbox가 아니므로 별도로 seed로 추가합니다.
      const girlCount = characterCountRegistry.girls?.get ? characterCountRegistry.girls.get() : 0;
      const boyCount = characterCountRegistry.boys?.get ? characterCountRegistry.boys.get() : 0;
      if (girlCount === 1) add("1girl", "character");
      else if (girlCount > 1) add(String(girlCount) + "girls", "character");
      if (boyCount === 1) add("1boy", "character");
      else if (boyCount > 1) add(String(boyCount) + "boys", "character");

      checkboxRegistry.forEach(({ el, tag, getTag, groupId }) => {
        if (!el.checked || !SEED_GROUP_IDS.has(groupId)) return;
        const value = getTag ? getTag() : tag;
        add(value, groupId);
      });

      Object.entries(radioGroups).forEach(([groupId, options]) => {
        if (!SEED_GROUP_IDS.has(groupId)) return;
        const chosen = options.find((o) => o.el.checked && o.tag);
        if (chosen?.tag) add(chosen.tag, groupId);
      });

      // 행위 parent 선택에서 실제 프롬프트에 대응되는 태그를 seed로 사용합니다.
      const interactionTags = interactionMetaRegistry.getPromptTags ? interactionMetaRegistry.getPromptTags() : [];
      interactionTags.forEach((tag) => add(tag, "interaction"));

      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        const tags = registry.getSeedTags ? registry.getSeedTags() : (registry.getPromptTags ? registry.getPromptTags() : []);
        tags.forEach((tag) => add(tag, groupId));
      });

      // Dictionary cards use editable rows as their selection storage. Include
      // those selected source tags in scoring, using the dictionary's group.
      customRows.forEach((row) => {
        if (!row.checkboxEl.checked) return;
        const tag = resolvePromptAliasToUiTag(row.tagInputEl.value);
        add(tag, getGroupIdForTag(tag));
      });

      // Counts supplied through custom prompt fields must also replace the default.
      const explicitCountTags=parseTagText(composePromptWithCustomBoxes()).filter(raw=>!window.__negative?.isNegative(raw)).map(raw=>String(raw).replace(/^\((.*):[+-]?[\d.]+\)$/,'$1')).filter(tag=>/^(?:\d+\+?\s*(?:girls?|boys?|others?)|multiple (?:girls|boys|others)|no humans)$/.test(normalizeTag(tag)));
      explicitCountTags.forEach(tag=>add(tag,'character'));
      if(!(Number(girlCount)>0||Number(boyCount)>0)&&!explicitCountTags.length)add('1girl','character');

      // 같은 태그군(bucket)에 속한 태그는 개수와 무관하게 총 가중치를 고정합니다.
      // 예: 세부 태그를 8개 골라도 body_detail 버킷의 총 영향력은 SEED_BUCKET_WEIGHTS.body_detail 을 넘지 않습니다.
      const bucketCounts = new Map();
      entries.forEach((entry) => {
        bucketCounts.set(entry.bucketId, (bucketCounts.get(entry.bucketId) || 0) + 1);
      });
      entries.forEach((entry) => {
        const count = Math.max(1, bucketCounts.get(entry.bucketId) || 1);
        entry.weight = entry.bucketWeight / count;
      });

      return entries;
    }

function getExistingPromptCandidateTags() {
      if (!recommendationCandidateMap.size) return new Set();
      const result = new Set();
      const combined = getCurrentAutoPromptUiTags();
      for (const value of combined) {
        const norm = normalizeTag(value);
        if (recommendationCandidateMap.has(norm)) result.add(norm);
      }
      return result;
    }

function getSelectedCandidateTags() {
      if (!recommendationCandidateMap.size) return [];
      const result = new Map();

      checkboxRegistry.forEach((entry) => {
        if (!entry.el.checked) return;
        const value = entry.getTag ? entry.getTag() : entry.tag;
        const norm = normalizeTag(value);
        if (recommendationCandidateMap.has(norm)) result.set(norm, value);
      });

      return [...result.values()];
    }

async function loadRecommendationData(files = []) {
      recommendationData = null;
      recommendationSeedMap = new Map();
      recommendationCandidateMap = new Map();
      invalidateDisplayEstimateCache();
      const recommendTags = document.getElementById("recommendTags");
      const status = document.getElementById("recommendStatus");
      // workbench: use the same selected-file paths and document-relative URL
      // resolution as PNG assets. Never assume the project is at server root.
      const normalizeAssetPath = (file) => String(getFileRelativePath(file) || "")
        .replace(/\\/g, "/").toLowerCase();
      const availableFiles = Array.from(files || []);
      const jsonFile = availableFiles.find((file) => {
        const path = normalizeAssetPath(file);
        const canonical = RECOMMEND_JSON_RELATIVE_URL.replace(/^\.\//, "");
        return path === canonical || path.endsWith("/" + canonical);
      }) || availableFiles.find((file) => normalizeAssetPath(file).split("/").pop() === RECOMMEND_JSON_NAME);
      const jsonUrl = resolveProjectAssetUrl("json/" + RECOMMEND_JSON_NAME);
      let sourcePath = jsonFile ? getFileRelativePath(jsonFile) : jsonUrl;

      try {
        let parsed;
        parsed=await TaggerData.readJson(RECOMMEND_JSON_NAME,{file:jsonFile,url:jsonUrl});
        if (!parsed || Number(parsed.version) < 4 || !parsed.relations || !parsed.candidates) {
          throw new Error("지원되는 추천 JSON(version 4/5)이 아닙니다. build_tag_recommendations.py 계열 생성기로 다시 생성하세요.");
        }
        configureRecommendationFieldAliases(parsed);
        parsed = migrateRecommendation(parsed);
        recommendationData = parsed;
        Object.entries(parsed.relations).forEach(([tag, record]) => {
          recommendationSeedMap.set(normalizeTag(tag), { tag, record });
        });
        const dictionaryTags = getDictionaryCardTags();
        Object.entries(parsed.candidates).forEach(([tag, record]) => {
          const norm = normalizeTag(resolvePromptAliasToUiTag(tag));
          const dictionaryTag = dictionaryTags.get(norm);
          if (!dictionaryTag) return;
          const groupId = getGroupIdForTag(dictionaryTag);
          if (RECOMMEND_EXCLUDED_GROUP_IDS.has(groupId)) return;
          recommendationCandidateMap.set(norm, { tag:dictionaryTag, record, groupId });
        });
        if (status) status.textContent = "";
        if (recommendTags) recommendTags.innerHTML = '<span class="recommend-empty">태그를 선택하면 baseline 보정(lift) 기반 추천을 계산합니다.</span>';
        if (categoryRecommendTags && !window.__cardBrowserOwnsRecommendationPanel) categoryRecommendTags.innerHTML = '<span class="recommend-empty">현재 태그 조합을 기준으로 전체 후보를 추천합니다. + 버튼으로 특정 카테고리를 제한할 수 있습니다.</span>';
        updateCategoryFilterButtons();
        invalidateDisplayEstimateCache();
        renderPrompt();
        document.dispatchEvent(new CustomEvent("tagger:recommendation-data-loaded", {
          detail: { candidateCount: recommendationCandidateMap.size }
        }));
        return true;
      } catch (err) {
        if(err.name!=="MissingDataError")console.error("태그 추천 JSON 읽기 실패:", sourcePath, err);
        const fileProtocolHint = IS_STANDALONE_HTML
          ? " (추천 점수 데이터만 비활성화됩니다. 태그 카드/검색/선택은 외부 태그 사전으로 계속 사용할 수 있습니다.)"
          : (String(err?.message || "").includes("404")
              ? " (HTTP 404: HTML이 있는 프로젝트 폴더가 서버 루트인지, ./assets/json/ 파일이 실제로 존재하는지 확인하세요.)"
              : "");
        const message = `추천 JSON을 읽지 못했습니다: ${sourcePath} — ${err.message || String(err)}${fileProtocolHint}`;
        if (recommendTags) recommendTags.innerHTML = '<span class="recommend-empty">' + escapeHtml(message) + '</span>';
        if (categoryRecommendTags && !window.__cardBrowserOwnsRecommendationPanel) categoryRecommendTags.innerHTML = '<span class="recommend-empty">' + escapeHtml(message) + '</span>';
        if (status) status.textContent = "JSON 오류";
        if (categoryRecommendStatus) categoryRecommendStatus.textContent = "JSON 오류";
        return false;
      }
    }

function getCandidateRelation(seedRecord, candidateNorm, candidateRecord = null) {
      const candidates = getRecommendationSeedCandidates(seedRecord);
      let index = recommendationRelationIndex.get(candidates);
      if (!index) {
        index = new Map();
        for (const [tag, relation] of Object.entries(candidates)) {
          const norm = normalizeTag(tag);
          // Preserve the legacy first-match behavior for normalized duplicates.
          if (!index.has(norm)) index.set(norm, relation);
        }
        recommendationRelationIndex.set(candidates, index);
      }
      if (index.has(candidateNorm)) return index.get(candidateNorm);
      //  --drop-zero-joint omits zero co-occurrence rows. Reconstruct the
      // same zero-row statistics on demand so recommendation behavior remains
      // compatible with the dense / table.
      if (isRecommendationSparseZeroMode() && candidateRecord) {
        return makeSparseZeroRelation(seedRecord, candidateRecord);
      }
      return null;
    }

function computeCandidateEstimate(candidateNorm, selectedSeeds) {
      if(window.__cardManager?.isCustom(candidateNorm)||window.__cardManager?.isEnabled(candidateNorm)===false)return null;
      const candidateEntry = recommendationCandidateMap.get(candidateNorm);
      if (!candidateEntry) return null;
      const baseline = getRecommendationCandidateBaseline(candidateEntry.record);
      const candidateCount = getRecommendationCandidateCount(candidateEntry.record);

      let used = 0;
      let totalWeight = 0;
      let jointSum = 0;
      let liftProduct = 1;
      let weightedLogLiftSum = 0;
      let weightedConditionalSum = 0;
      let covarianceSum = 0;
      let phiSum = 0;

      for (const seed of selectedSeeds) {
        const seedTag = typeof seed === "string" ? seed : seed.tag;
        if(window.__cardManager?.isCustom(seedTag)||window.__cardManager?.isEnabled(seedTag)===false)continue;
        const groupId = typeof seed === "string" ? getGroupIdForTag(seedTag) : seed.groupId;
        const weight = Math.max(0.01, Number(typeof seed === "string" ? getSeedWeight(groupId) : seed.weight) || 1);
        if (normalizeTag(seedTag) === candidateNorm) continue; // 자기 자신으로 자기 점수를 올리지 않음
        const seedEntry = recommendationSeedMap.get(normalizeTag(seedTag));
        if (!seedEntry || getRecommendationSeedCount(seedEntry.record) < MIN_SEED_SUPPORT) continue;
        const relation = getCandidateRelation(seedEntry.record, candidateNorm, candidateEntry.record);
        if (!relation) continue;

        const conditional = getRecommendationPairNumber(relation, "conditional_probability", 0);
        const rawLift = getRecommendationPairNumber(relation, "lift", 0);
        const lift = (Number.isFinite(rawLift) && rawLift > 0) ? rawLift : 1;
        const rawLogLift = getRecommendationPairNumber(relation, "log_lift", Number.NaN);
        const logLift = Number.isFinite(rawLogLift) ? rawLogLift : Math.log2(lift);

        weightedConditionalSum += conditional * weight;
        weightedLogLiftSum += logLift * weight;
        totalWeight += weight;
        covarianceSum += getRecommendationPairNumber(relation, "covariance", 0) * weight;
        phiSum += getRecommendationPairNumber(relation, "phi", 0) * weight;
        jointSum += getRecommendationPairNumber(relation, "joint_count", 0);
        liftProduct *= Math.pow(lift, weight);
        used++;
      }

      if (!used || totalWeight <= 0) return null;

      const averageConditional = weightedConditionalSum / totalWeight;
      // 추천 점수는 완전 평균(totalWeight^1) 대신 부분 정규화(totalWeight^0.8)를 사용합니다.
      // 따라서 seed가 늘어날수록 평준화는 유지되지만, 기존의 강한 연관성이 너무 빨리 1배로 희석되지 않습니다.
      const normalizationWeight = Math.pow(totalWeight, RECOMMEND_WEIGHT_NORMALIZATION_EXPONENT);
      let averageLogLift = weightedLogLiftSum / normalizationWeight;
      let combinedLift = Math.pow(2, averageLogLift);
      const adjusted = applyInteractionBias(candidateEntry.tag, combinedLift, averageLogLift);
      combinedLift = adjusted.combinedLift;
      averageLogLift = adjusted.averageLogLift;
      const adjustedFront = applyFrontViewBias(candidateEntry.tag, combinedLift, averageLogLift, selectedSeeds);
      combinedLift = adjustedFront.combinedLift;
      averageLogLift = adjustedFront.averageLogLift;
      if (normalizeTag(candidateEntry.tag) === "three quarter view") {
        combinedLift *= 3;
        averageLogLift += Math.log2(3);
      }
      const predictedProbability = Math.max(0, Math.min(1, baseline * combinedLift));

      return {
        tag: candidateEntry.tag,
        groupId: candidateEntry.groupId || getGroupIdForTag(candidateEntry.tag),
        baseline,
        candidateCount,
        predictedProbability,
        averageConditional,
        combinedLift,
        averageLogLift,
        covarianceSum,
        phiSum,
        used,
        jointSum,
        liftProduct,
      };
    }

function classifyEstimate(info, isSelected) {
      if (!info) return "discouraged";
      if (isSelected) return "in-use";
      if (Number(info.combinedLift) <= DISCOURAGE_LIFT_THRESHOLD) return "discouraged";
      if (Number(info.combinedLift) >= RECOMMEND_LIFT_THRESHOLD) return "recommended";
      return "neutral";
    }

function makeZeroEstimate(tag) {
      const norm = normalizeTag(tag);
      const entry = recommendationCandidateMap.get(norm);
      const record = entry?.record || {};
      return {
        tag: entry?.tag || tag,
        groupId: entry?.groupId || getGroupIdForTag(tag),
        baseline: getRecommendationCandidateBaseline(record),
        candidateCount: getRecommendationCandidateCount(record),
        predictedProbability: 0,
        averageConditional: 0,
        combinedLift: 0,
        averageLogLift: Number.NEGATIVE_INFINITY,
        covarianceSum: 0,
        phiSum: 0,
        used: 0,
        jointSum: 0,
        liftProduct: 0,
        zeroFallback: true,
      };
    }

function getEstimateOrZero(tag, estimateMap = null) {
      const norm = normalizeTag(tag);
      const map = estimateMap || new Map(latestRecommendationEstimates.map((info) => [normalizeTag(info.tag), info]));
      return map.get(norm) || makeZeroEstimate(tag);
    }

function getRecommendationVisualState(tag, info, matcher = null, comparison = null) {
      const norm = normalizeTag(tag);
      if (comparison?.selectedNorms?.has(norm)) return "in-use";

      if (
        comparison
        && comparison.referenceLift !== null
        && Number(info?.combinedLift || 0) > Number(comparison.referenceLift || 0) + 1e-12
      ) {
        return "change-recommended";
      }

      return classifyEstimate(info, false);
    }

function renderRecommendationChip(container, info, state) {
      const chip = document.createElement("span");
      chip.className = "recommend-chip " + state + (info.zeroFallback ? " zero-score" : "") + (normalizeTag(info.tag) === lastActivatedTagNorm ? " just-activated" : "");
      chip.dataset.tag = normalizeTag(info.tag);

      const tagSpan = document.createElement("span");
      tagSpan.textContent = getVisibleLabelForTag(info.tag);
      const scoreSpan = document.createElement("span");
      scoreSpan.className = "score";
      setTagScore(scoreSpan, info);

      chip.title = [
        "설명: " + getTagDescription(info.tag),
        "",
        "베이스라인: " + (Number(info.baseline || 0) * 100).toFixed(2) + "%",
        "평균: " + (Number(info.averageConditional || 0) * 100).toFixed(2) + "%",
        "보정 예상확률: " + (Number(info.predictedProbability || 0) * 100).toFixed(2) + "%",
        info.zeroFallback ? "추천 관계 데이터 없음" : "",
      ].filter(Boolean).join("\n");

      chip.appendChild(tagSpan);
      chip.appendChild(scoreSpan);

      chip.addEventListener("click", () => {
        if (state === "in-use") {
          deactivateTagEverywhere(info.tag);
          return;
        }
        replaceSingleChoiceSelectionIfNeeded(info.tag);
        activateTagEverywhere(info.tag);
      });
      container.appendChild(chip);
    }

function renderAcceptedRecommendationChips() {
      return;
    }

function renderEstimateList(container, estimates, matcher = null) {
      if (!container) return;

      const estimateMap = new Map((estimates || []).map((info) => [normalizeTag(info.tag), info]));
      const activeTarget = categoryRecommendationFilters[0]?.target || null;
      const hasTagFilter = !!(matcher && activeTarget);
      const selectedSet = getCurrentAutoPromptSelectedNormSet();

      let entries;
      if (hasTagFilter) {
        // Category mode: taxonomy is the source of truth. Even tags with no
        // relation record are displayed as ×0.00 instead of disappearing.
        const seen = new Set();
        entries = getAllSearchableTags()
          .filter((item) => matcher(item.tag))
          .filter((item) => !(activeTarget?.groupId === "arm_pose" && item.variantMode === "arm"))
          .filter((item) => {
            const norm = normalizeTag(item.tag);
            if (!norm || seen.has(norm)) return false;
            seen.add(norm);
            return true;
          })
          .map((item) => getEstimateOrZero(item.tag, estimateMap));
      } else {
        // No tag/category filter: recommendation means "what should I add next?".
        // Already-selected prompt tags are therefore hidden, and the remaining
        // candidates are ranked only by recommendation strength.
        entries = (estimates || [])
          .filter((info) => !selectedSet.has(normalizeTag(info.tag)))
          .slice();
      }

      const comparison = hasTagFilter
        ? getSingleChoiceComparisonContext(activeTarget, estimateMap)
        : null;

      entries=entries.filter(info=>advancedAllowed(info.tag));
      entries.sort((a, b) => {
        if (hasTagFilter) {
          const aState = getRecommendationVisualState(a.tag, a, activeTarget, comparison);
          const bState = getRecommendationVisualState(b.tag, b, activeTarget, comparison);
          if ((aState === "in-use") !== (bState === "in-use")) return aState === "in-use" ? -1 : 1;
        }
        const liftDiff = Number(b.combinedLift || 0) - Number(a.combinedLift || 0);
        if (Math.abs(liftDiff) > 1e-12) return liftDiff;
        const probDiff = Number(b.predictedProbability || 0) - Number(a.predictedProbability || 0);
        if (Math.abs(probDiff) > 1e-12) return probDiff;
        return getVisibleLabelForTag(a.tag).localeCompare(getVisibleLabelForTag(b.tag), undefined, { numeric:true });
      });

      // Unfiltered mode keeps the compact top-N behavior. Filtered category
      // mode intentionally shows the full category including ×0 entries.
      if (!hasTagFilter) entries = entries.slice(0, RECOMMEND_TOP_N);

      container.innerHTML = "";
      entries.forEach((info) => {
        const state = getRecommendationVisualState(info.tag, info, activeTarget, comparison);
        renderRecommendationChip(container, info, state);
      });

      if (!entries.length) {
        container.innerHTML = '<span class="recommend-empty">이 조건에서 표시할 후보가 없습니다.</span>';
      }
    }

function sortBlockRecommendationInfos(a, b) {
      // workbench: subgroup chips are ordered strictly by covariance/lift recommendation strength.
      const liftDiff = Number(b.combinedLift || 0) - Number(a.combinedLift || 0);
      if (Math.abs(liftDiff) > 1e-12) return liftDiff;
      const probDiff = Number(b.predictedProbability || 0) - Number(a.predictedProbability || 0);
      if (Math.abs(probDiff) > 1e-12) return probDiff;
      return getVisibleLabelForTag(a.tag).localeCompare(getVisibleLabelForTag(b.tag), undefined, { numeric:true });
    }

function renderBlockRecommendationGroups(container, estimates, blockKey) {
      const config = getRecommendationBlockConfig(blockKey);
      if (!container || !config) return false;

      const estimateMap = new Map((estimates || []).map((info) => [normalizeTag(info.tag), info]));
      const allTags = getAllSearchableTags();
      const selectedSet = getCurrentAutoPromptSelectedNormSet();
      const wrapper = document.createElement("div");
      wrapper.className = "recommend-group-list";
      let renderedAny = false;

      config.groups.forEach((group, groupIndex) => {
        const seen = new Set();
        let entries = allTags
          .filter((item) => tagMatchesAnyBlockMatcher(item.tag, group.matchers))
          .filter((item) => {
            if (item.groupId === "arm_pose" && item.variantMode === "arm") return false;
            const norm = normalizeTag(item.tag);
            if (!norm || seen.has(norm)) return false;
            seen.add(norm);
            return true;
          })
          .map((item) => estimateMap.get(normalizeTag(item.tag)) || getTagEstimateForDisplay(item.tag) || makeZeroEstimate(item.tag));

        entries.sort((a, b) => {
          const aSelected = selectedSet.has(normalizeTag(a.tag));
          const bSelected = selectedSet.has(normalizeTag(b.tag));
          if (aSelected !== bSelected) return aSelected ? -1 : 1;
          return sortBlockRecommendationInfos(a, b);
        });
        if (!entries.length) return;
        renderedAny = true;

        const box = document.createElement("section");
        box.className = "recommend-subgroup-box";
        const paletteIndex = groupIndex % RECOMMEND_GROUP_PALETTE.length;
        box.style.setProperty("--recommend-group-rgb", RECOMMEND_GROUP_PALETTE[paletteIndex]);
        const title = document.createElement("div");
        title.className = "recommend-subgroup-title";
        title.textContent = group.label;
        const tags = document.createElement("div");
        tags.className = "recommend-subgroup-tags";
        entries.forEach((info) => {
          const state = selectedSet.has(normalizeTag(info.tag)) ? "in-use" : classifyEstimate(info, false);
          renderRecommendationChip(tags, info, state);
        });
        box.appendChild(title);
        box.appendChild(tags);
        wrapper.appendChild(box);
      });

      container.innerHTML = "";
      if (!renderedAny) {
        container.innerHTML = '<span class="recommend-empty">이 블록에서 표시할 태그가 없습니다.</span>';
        return true;
      }
      container.appendChild(wrapper);
      initializeRecommendationTriStateBoxes(wrapper);
      return true;
    }

function renderRecommendationPanels() {
      ensureRecommendCharacterControls();
      syncRecommendCharacterControls();
      const globalContainer = document.getElementById("recommendTags");
      if (globalContainer) {
        if (!renderSearchResultsInto(globalContainer, globalRecommendSearchInput, null)) {
          if (recommendationData?.relations && latestRecommendationEstimates.length) {
            renderEstimateList(globalContainer, latestRecommendationEstimates, null);
          } else if (recommendationData?.relations) {
            globalContainer.innerHTML = '<span class="recommend-empty">기준 태그를 하나 이상 선택하면 전체 추천을 계산합니다.</span>';
          }
        }
      }

      if (categoryRecommendTags && !window.__cardBrowserOwnsRecommendationPanel) {
        const matcher = categoryRecommendationFilters.length ? categoryMatcherForTag : null;
        const blockKey = getActiveRecommendationBlockKey();
        const hasSearch = !!String(categoryRecommendSearchInput?.value || "").trim();
        if (!renderSearchResultsInto(categoryRecommendTags, categoryRecommendSearchInput, null)) {
          if (blockKey && !hasSearch) {
            renderBlockRecommendationGroups(categoryRecommendTags, latestRecommendationEstimates, blockKey);
          } else if (categoryRecommendationFilters.length) {
            renderEstimateList(categoryRecommendTags, latestRecommendationEstimates, matcher);
          } else if (recommendationData?.relations && latestRecommendationEstimates.length) {
            renderEstimateList(categoryRecommendTags, latestRecommendationEstimates, matcher);
          } else {
            categoryRecommendTags.innerHTML = '<span class="recommend-empty">태그 조립의 블록을 클릭하면 해당 블록 전체를 추천합니다.</span>';
          }
        }
      }
      updateCategoryFilterButtons();
    }

function recomputeRecommendations() {
      const requestId = ++recommendationRequestId;
      const recommendTags = document.getElementById("recommendTags");
      const status = document.getElementById("recommendStatus");

      latestRecommendationEstimates = [];
      latestSelectedCandidateNorms = new Set();
      latestExistingPromptCandidateNorms = new Set();

      if (!recommendationData?.relations || !recommendationCandidateMap.size) {
        if (recommendTags) recommendTags.innerHTML = '<span class="recommend-empty">' + RECOMMEND_JSON_NAME + '을 먼저 불러와주세요.</span>';
        if (categoryRecommendTags && !window.__cardBrowserOwnsRecommendationPanel) categoryRecommendTags.innerHTML = '<span class="recommend-empty">추천 데이터가 없습니다.</span>';
        if (status) status.textContent = "추천 데이터 없음";
        if (categoryRecommendStatus) categoryRecommendStatus.textContent = "추천 데이터 없음";
        renderRecommendationPanels();
        return;
      }

      const selectedSeeds = getSelectedSeedEntries();
      if (!selectedSeeds.length) {
        if (status) status.textContent = "기준 태그 선택 대기";
        if (categoryRecommendStatus) categoryRecommendStatus.textContent = categoryRecommendationFilters.length ? "기준 태그 선택 대기" : "전체 추천";
        renderRecommendationPanels();
        if (!(globalRecommendSearchInput?.value || "").trim() && recommendTags) {
          recommendTags.innerHTML = '<span class="recommend-empty">기준 태그를 하나 이상 선택하면 전체 추천을 계산합니다.</span>';
        }
        return;
      }

      latestSelectedCandidateNorms = new Set(getSelectedCandidateTags().map(normalizeTag));
      latestExistingPromptCandidateNorms = getExistingPromptCandidateTags();

      for (const candidateNorm of recommendationCandidateMap.keys()) {
        const candidateEntry = recommendationCandidateMap.get(candidateNorm);
        const groupId = candidateEntry?.groupId || getGroupIdForTag(candidateEntry?.tag || "");
        if (RECOMMEND_EXCLUDED_GROUP_IDS.has(groupId)) continue;
        const info = computeCandidateEstimate(candidateNorm, selectedSeeds);
        if (!info) continue;
        latestRecommendationEstimates.push(info);
      }

      if (requestId !== recommendationRequestId) return;
      if (status) status.textContent = "";
      if (categoryRecommendStatus) categoryRecommendStatus.textContent = categoryRecommendationFilters.length ? "제한 추천" : "전체 추천";
      renderRecommendationPanels();
    }

function scheduleRecommendations() {
      clearTimeout(recommendationTimer);
      recommendationTimer = setTimeout(recomputeRecommendations, 120);
    }

function invalidateDisplayEstimateCache() {
      displayEstimateCache = new Map();
      displayEstimateSeedsCache = null;
    }

function getTagEstimateForDisplay(tag) {
      if(window.__cardManager?.isCustom(tag)||window.__cardManager?.isEnabled(tag)===false)return null;
      const norm = normalizeTag(tag);
      if (!norm || norm.startsWith('background-') || !recommendationCandidateMap.has(norm)) return null;
      if (displayEstimateCache.has(norm)) return displayEstimateCache.get(norm);

      const selectedSeeds = displayEstimateSeedsCache || (displayEstimateSeedsCache = getSelectedSeedEntries());
      const info = computeCandidateEstimate(norm, selectedSeeds) || null;
      displayEstimateCache.set(norm, info);
      return info;
    }

function getExampleStaticCandidates(base, mode = getExampleImageMode()) {
      if(!isValidExampleBase(base))return [];
      const folder = exampleFolderForMode(mode);
      return exampleAssetBases(base).flatMap(alias=>["png","jpg","jpeg","webp"].map(ext=>resolveProjectAssetUrl(`pose_img/${folder}/${encodeURIComponent(alias)}.${ext}`)));
    }

function ensureRecommendCharacterControls() {
      if (!characterRecommendControls || !characterRecommendControlsBody) return;
      characterRecommendControls.hidden = true;
      characterRecommendControlsBody.replaceChildren();
      characterRecommendControlsBody.dataset.ready = "1";
    }

function syncRecommendCharacterControls() {
    }

function getComfySeedConfig() {
      const mode = userSettings.comfySeedMode === "fixed" ? "fixed" : "random";
      const fixedSeed = Math.max(0, Math.floor(Number(userSettings.comfyFixedSeed) || 0));
      const randomSeed = Math.floor(Math.random() * 9007199254740991);
      return {
        mode,
        seed: mode === "fixed" ? fixedSeed : randomSeed,
        controlAfterGenerate: mode === "fixed" ? "fixed" : "randomize",
      };
    }

function getRecommendationVisualState(tag, info, matcher = null, comparison = null) {
      const norm = normalizeTag(tag);
      const armPair = getArmVariantPair(tag);
      if (armPair) {
        const familyNorms = new Set([normalizeTag(armPair.plural), normalizeTag(armPair.singular)]);
        const armInUse = (currentAutoPromptItems || []).some((item) => familyNorms.has(normalizeTag(item?.raw || "")));
        if (armInUse) return "in-use";
      }
      if (comparison?.selectedNorms?.has(norm)) return "in-use";
      if (
        comparison
        && comparison.referenceLift !== null
        && Number(info?.combinedLift || 0) > Number(comparison.referenceLift || 0) + 1e-12
      ) return "change-recommended";
      return classifyEstimate(info, false);
    }
