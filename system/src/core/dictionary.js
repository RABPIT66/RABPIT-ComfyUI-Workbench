/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function prepareTagDictionary(dict) {
      if (dict?.structure !== "category-subcategory-tag") return migrateTagData(dict);
      // The file's category tree is the only taxonomy. UI rows are a runtime view.
      dict.assembly ||= {};
      dict.assembly.blocks = Object.fromEntries((dict.groups || []).map(group => [group.id, {
        label: group.title, accent: group.accent, fixed: !!group.fixed,
        rows: (group.subgroups || []).map(sub => ({
          key: sub.key, label: sub.name,
          separatorBefore: !!sub.separatorBefore, secondary: !!sub.secondary,
          matcher: { tags: [...(sub.tags || []).map(item => item.tag), ...(sub.relatedTags || [])] }
        }))
      }]));
      return dict;
    }

function getTagCompatibility(tag) {
      return window.TaggerTagCompatibility?.[normalizeTag(tag)] || null;
    }

function getPersonCountDefinitions() {
      return TAG_DICTIONARY.controls?.personCounts || TAG_GROUPS.find(group => group.id === "character")?.counts || [];
    }

function validateTagDictionary(dict, sourceLabel = "tag dictionary") {
      if (!dict || typeof dict !== "object" || Array.isArray(dict)) {
        throw new Error(`${sourceLabel}: JSON 객체가 아닙니다.`);
      }
      if (dict.schemaId !== TAG_DICTIONARY_SCHEMA_ID) {
        throw new Error(`${sourceLabel}: schemaId 불일치 (${String(dict.schemaId || "없음")})`);
      }
      if (!Array.isArray(dict.groups)) {
        throw new Error(`${sourceLabel}: groups 배열이 없습니다.`);
      }
      if (dict.structure === "category-subcategory-tag") {
        const keys = new Set(), ids = new Set(), references = [];
        dict.groups.forEach(group => {
          if (!Array.isArray(group.subgroups) || group.sections || group.tags || group.headerTags) {
            throw new Error(`${sourceLabel}: ${group.id}는 대분류→중분류→태그 구조여야 합니다.`);
          }
          const subkeys = new Set();
          group.subgroups.forEach(sub => {
            if (!sub.key || subkeys.has(sub.key) || !Array.isArray(sub.tags)) throw new Error(`${sourceLabel}: 잘못된 중분류 ${group.id}/${sub.key}`);
            subkeys.add(sub.key);
            (sub.relatedTags || []).forEach(tag => references.push(tag));
            sub.tags.forEach(item => {
              const tag = normalizeTag(item.tag);
              if (!tag || keys.has(tag) || !item.id || ids.has(item.id)) throw new Error(`${sourceLabel}: 중복 또는 잘못된 태그 ${item.tag}`);
              if (!Number.isInteger(item.grade) || item.grade < 1 || item.grade > 4) throw new Error(`${sourceLabel}: 잘못된 grade ${item.tag}`);
              if (!Array.isArray(item.search_tags) || !item.search_tags.length) throw new Error(`${sourceLabel}: 검색어 없음 ${item.tag}`);
              keys.add(tag); ids.add(item.id);
            });
          });
        });
        for (const tag of references) if (!keys.has(normalizeTag(tag))) throw new Error(`${sourceLabel}: 참조 태그 없음 ${tag}`);
        prepareTagDictionary(dict);
      }
      if (!dict.assembly?.blocks || typeof dict.assembly.blocks !== "object" || Array.isArray(dict.assembly.blocks)) {
        throw new Error(`${sourceLabel}: assembly.blocks가 없습니다.`);
      }

      const groupIds=new Set();
      dict.groups.forEach((group)=>{
        const id=String(group?.id||"").trim();
        if(!id)throw new Error(`${sourceLabel}: id 없는 group이 있습니다.`);
        if(groupIds.has(id))throw new Error(`${sourceLabel}: 중복 group id: ${id}`);
        groupIds.add(id);
      });

      // Tag IDs may be reused in different bundles; runtime lookup uses tag text
      // and group/section context rather than globally unique item IDs.
      const checkList = (owner, key, path) => {
        if (owner[key] != null && !Array.isArray(owner[key])) {
          throw new Error(`${sourceLabel}: ${path}.${key}는 배열이어야 합니다.`);
        }
        return owner[key] || [];
      };
      const checkItems = (items, path) => items.forEach((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error(`${sourceLabel}: ${path}[${index}]는 태그 객체여야 합니다.`);
        }
      });
      dict.groups.forEach((group) => {
        const path = `groups.${group.id}`;
        checkItems(checkList(group, "tags", path), path + ".tags");
        checkItems(checkList(group, "headerTags", path), path + ".headerTags");
        checkList(group, "subgroups", path).forEach((subgroup) => {
          if (!subgroup || typeof subgroup !== "object") throw new Error(`${sourceLabel}: ${path}의 subgroup이 올바르지 않습니다.`);
          checkItems(checkList(subgroup, "tags", path), path + ".subgroups.tags");
        });
        checkList(group, "sections", path).forEach((section) => {
          if (!section || typeof section !== "object") throw new Error(`${sourceLabel}: ${path}의 section이 올바르지 않습니다.`);
          checkList(section, "bundles", path).forEach((bundle) => {
            if (!bundle || typeof bundle !== "object") throw new Error(`${sourceLabel}: ${path}의 bundle이 올바르지 않습니다.`);
            checkItems(checkList(bundle, "children", path), path + ".sections.bundles.children");
          });
        });
      });

      Object.entries(dict.assembly.blocks).forEach(([blockKey,block])=>{
        if (!block || typeof block !== "object" || Array.isArray(block)) throw new Error(`${sourceLabel}: assembly.${blockKey}가 올바르지 않습니다.`);
        checkList(block, "rows", `assembly.${blockKey}`).forEach((row)=>{
          const groupId=String(row?.matcher?.groupId||"");
          if(groupId && !groupIds.has(groupId)){
            throw new Error(`${sourceLabel}: assembly ${blockKey}/${String(row?.key||"row")}의 groupId가 없습니다: ${groupId}`);
          }
        });
      });
      return dict;
    }

function canonicalTag(raw){
      const source=String(raw||'').trim(),weighted=source.match(/^\((.*):([+-]?(?:\d+(?:\.\d*)?|\.\d+))\)$/s);
      if(weighted){const tag=canonicalTag(weighted[1]);return tag?`(${tag}:${weighted[2]})`:'';}
      const key=source.toLowerCase().replace(/_/g,' ').replace(/\s+/g,' ');
      if(['presenting own armpit','sex toy','ass','breasts','speech bubble','tow-footed footjob','two-footed footjob','school uniform'].includes(key))return window.__preserveLiteralUserTags?source:'';
      return TAG_RENAMES[key]||source;
    }

function canonicalPromptTag(raw) {
      return canonicalTag(String(raw || '').replace(/_/g,' '));
    }

function retiredTag(raw){return !!String(raw||'').trim()&&!canonicalTag(raw);}

function loadTagDictionary() {
      const bundled=TaggerData.peek("tag_dictionary.json");if(TaggerPlatform.browser&&bundled)return validateTagDictionary(prepareTagDictionary(structuredClone(bundled)));
      const url = "./assets/json/tag_dictionary.json";
      const xhr = new XMLHttpRequest();
      try {
        const requestUrl = new URL(url, location.href);
        requestUrl.searchParams.set("_reload", String(Date.now()));
        xhr.open("GET", requestUrl.href, false);
        xhr.send(null);
        if (!((xhr.status >= 200 && xhr.status < 300) ||
              (IS_STANDALONE_HTML && xhr.status === 0 && xhr.responseText))) {
          throw new Error(`HTTP ${xhr.status}`);
        }
        return validateTagDictionary(prepareTagDictionary(JSON.parse(xhr.responseText)), url);
      } catch (err) {
        const hint = IS_STANDALONE_HTML
          ? "브라우저가 로컬 JSON 접근을 차단한 경우 기존 서버 실행 방식으로 HTML을 열어 주세요."
          : "JSON 파일 경로와 내용을 확인한 뒤 새로고침해 주세요.";
        const message = `태그 사전을 불러올 수 없습니다: ${url}\n${err.message}\n${hint}`;
        const notice = document.createElement("pre");
        notice.setAttribute("role", "alert");
        notice.style.cssText = "white-space:pre-wrap;padding:20px;background:#fff0f0;color:#9b1c1c;position:relative;z-index:99999";
        notice.textContent = message;
        document.body.prepend(notice);
        throw new Error(message);
      }
    }

function getTagImageGrade(tag) {
      if(window.__cardManager?.get(tag)?.custom&&window.__cardManager?.get(tag)?.image)return 1;
      if(tagImageGradeSource !== TAG_GROUPS){
        tagImageGradeSource=TAG_GROUPS;
        tagImageGradeIndex=new Map();
        TAG_GROUPS.forEach(group=>forEachGroupTagItem(group,item=>{
          const grade=Number(item.grade);
          const safeGrade=Number.isInteger(grade) && grade>=1 && grade<=4 ? grade : 4;
          const tags=item.variant && item.base
            ? [item.plural || "arms "+item.base,item.singular || "arm "+item.base] : [item.tag];
          tags.filter(Boolean).forEach(raw=>{
            const norm=normalizeTag(raw);
            tagImageGradeIndex.set(norm,Math.max(tagImageGradeIndex.get(norm)||0,safeGrade));
          });
        }));
        getPersonCountDefinitions().forEach(count=>{
          const grade=Number(count.grade);
          const safeGrade=Number.isInteger(grade) && grade>=1 && grade<=4 ? grade : 4;
          const singular=count.key==="girls"?"girl":count.key==="boys"?"boy":"";
          if(singular)for(let n=1;n<=5;n++)tagImageGradeIndex.set(normalizeTag(String(n)+(n===1?singular:count.key)),safeGrade);
        });
      }
      return tagImageGradeIndex.get(normalizeTag(tag)) || 4;
    }

function collectTagAliases() {
      const visit = (obj) => {
        if (!obj) return;
        if (Array.isArray(obj)) {
          obj.forEach(visit);
          return;
        }
        if (typeof obj !== "object") return;

        if (typeof obj.tag === "string") {
          const canonical = obj.tag.trim();
          if (canonical) {
            if (typeof obj.promptTag === "string") {
              const promptTag = obj.promptTag;
              if (promptTag.trim() && !obj.specialBackground) TAG_PROMPT_ALIAS_TO_UI_TAG.set(normalizeTag(promptTag), canonical);
              TAG_UI_TO_PROMPT_TAG.set(normalizeTag(canonical), promptTag);
            }
            (Array.isArray(obj.legacyAliases) ? obj.legacyAliases : []).forEach((alias) => {
              const raw = String(alias || "").trim();
              if (raw) TAG_LEGACY_ALIAS_TO_UI_TAG.set(normalizeTag(raw), canonical);
            });
          }
        }
        Object.values(obj).forEach(visit);
      };
      visit(TAG_GROUPS);
    }

function isAdvancedTag(tag){const raw=String(tag||'').replace(/^\((.*):[+-]?[\d.]+\)$/,'$1').replace(/_/g,' ');return ADVANCED_TAGS.has(normalizeTag(raw));}

function useTranslatedLabels() {
      return !!userSettings.translateTags;
    }

function getItemEnglishLabel(item, fallback = "") {
      return String(item?.eng_label ?? item?.label ?? fallback ?? item?.tag ?? "").trim();
    }

function getItemKoreanLabel(item, fallback = "") {
      const direct = String(item?.kor_label ?? "").trim();
      if (direct) return direct;
      const tag = String(item?.tag ?? fallback ?? "").trim();
      return TAG_KOR_TRANSLATIONS[normalizeTag(tag)] || TAG_KOR_TRANSLATIONS[tag] || getItemEnglishLabel(item, fallback);
    }

function getTranslatedTagLabel(tag, fallback = "") {
      const raw = String(tag || fallback || "").trim();
      const norm = normalizeTag(raw);
      return TAG_KOR_TRANSLATIONS[norm] || TAG_KOR_TRANSLATIONS[raw] || String(fallback || raw);
    }

function formatDisplayLabel(engLabel, korLabel = "", tag = "") {
      if (useTranslatedLabels()) {
        return String(korLabel || getTranslatedTagLabel(tag || engLabel, engLabel) || engLabel || tag).trim();
      }
      return formatTagToken(engLabel || tag);
    }

function configureRecommendationFieldAliases(parsed) {
      recommendationFieldAliases = { candidate: {}, seed: {}, pair: {} };
      const schema = parsed?.schema || {};
      const groups = [
        ["candidate", schema.candidate_fields],
        ["seed", schema.seed_fields],
        ["pair", schema.pair_fields],
      ];
      groups.forEach(([kind, mapping]) => {
        if (!mapping || typeof mapping !== "object") return;
        Object.entries(mapping).forEach(([alias, longName]) => {
          if (!alias || !longName) return;
          recommendationFieldAliases[kind][String(longName)] = String(alias);
        });
      });
    }

function renderSearchResultsInto(container, input, matcher = null) {
      if (!container || !input) return false;
      const query = normalizeSearchText(input.value || "");
      if (!query) return false;
      container.innerHTML = "";

      const selectedSet = getCurrentAutoPromptSelectedNormSet();
      const results = getAllSearchableTags()
        .map((item) => {
          const rank = getSearchMatchRank(item,query);
          return { item, rank };
        })
        .filter((entry) => entry.rank >= 0)
        .map(({ item, rank }) => {
          const info = getTagEstimateForDisplay(item.tag) || makeZeroEstimate(item.tag);
          return { ...item, rank, info, selected: selectedSet.has(normalizeTag(item.tag)) };
        })
        .sort((a, b) => {
          if (a.rank !== b.rank) return a.rank - b.rank;
          if ((b.selected ? 1 : 0) !== (a.selected ? 1 : 0)) return (b.selected ? 1 : 0) - (a.selected ? 1 : 0);
          const liftDiff = Number(b.info?.combinedLift || 0) - Number(a.info?.combinedLift || 0);
          if (Math.abs(liftDiff) > 1e-12) return liftDiff;
          const probDiff = Number(b.info?.predictedProbability || 0) - Number(a.info?.predictedProbability || 0);
          if (Math.abs(probDiff) > 1e-12) return probDiff;
          return String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
        });

      if (!results.length) {
        container.innerHTML = '<span class="recommend-empty">일치하는 태그가 없습니다.</span>';
        return true;
      }

      results.slice(0, 20).forEach((item) => {
        const state = item.selected ? "in-use" : classifyEstimate(item.info, false);
        const chip = document.createElement("span");
        chip.className = "tag-search-chip " + state + (item.selected ? " selected" : "") + (item.info?.zeroFallback ? " zero-score" : "") + (normalizeTag(item.tag) === lastActivatedTagNorm ? " just-activated" : "");
        chip.dataset.tag = normalizeTag(item.tag);
        chip.title = [
          "설명: " + (item.desc || "설명 없음"),
          "추천 배율: ×" + Number(item.info?.combinedLift || 0).toFixed(2),
        ].join("\n");

        const label = document.createElement("span");
        label.className = "tag-search-label";
        label.textContent = item.label;
        chip.appendChild(label);
        const score = document.createElement("span");
        score.className = "score";
        setTagScore(score, item.info);
        chip.appendChild(score);
        chip.addEventListener("click", () => {
          if (state === "in-use") {
            deactivateTagEverywhere(item.tag);
            return;
          }
          const added = activateTagEverywhere(item.tag);
          if (added && input) {
            input.value = "";
            renderRecommendationPanels();
          }
        });
        enableDraggableText(chip, () => item.label || getVisibleLabelForTag(item.tag));
        container.appendChild(chip);
      });
      return true;
    }

function padStructuredLabel(label, targetWidth) {
      const value = String(label || "");
      return value + " ".repeat(Math.max(0, targetWidth - getStructuredDisplayWidth(value)));
    }

function normalizeSearchText(value) {
      return String(value || "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/\\+(?=[()])/g, "")
        .replace(/_/g, " ")
        .replace(/#/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

function stripHashLabel(value) {
      return String(value || "").replace(/^#\s*/, "").trim();
    }

function getSearchAliasesForContext(item) {
      return Array.isArray(item?.search_tags)
        ? item.search_tags.filter(value => typeof value === "string" && value.trim()) : [];
    }

function getSearchQueryVariants(query) {
      const normalized=normalizeSearchText(query);
      return normalized ? [normalized] : [];
    }

function prepareSearchItem(item) {
      let prepared = preparedSearchItems.get(item);
      if (prepared) return prepared;
      const names=(item.searchNames||[item.tag,item.label,item.engLabel,item.korLabel]).map(normalizeSearchText).filter(Boolean);
      const aliases=(item.searchAliases||[]).map(normalizeSearchText).filter(Boolean);
      const fields=[...names,...aliases,...(item.searchContext||[]).map(normalizeSearchText)].filter(Boolean);
      prepared={tag:normalizeSearchText(item.tag),names:new Set(names),aliases:new Set(aliases),fields,
        words:[...new Set(fields.flatMap(field=>field.match(/[a-z0-9]+/g)||[]))]};
      preparedSearchItems.set(item,prepared);
      return prepared;
    }

function prepareSearchQuery(query) {
      if(query && typeof query==='object' && query.searchQueryPrepared)return query;
      const raw=String(query||'');
      if(raw===lastSearchQuery)return lastPreparedQuery;
      lastSearchQuery=raw;
      lastPreparedQuery={searchQueryPrepared:true,variants:getSearchQueryVariants(raw).map(wanted=>({wanted,
        terms:wanted.split(/\s+/).filter(Boolean).map(text=>({text,latin:/^[a-z0-9]+$/.test(text)}))}))};
      return lastPreparedQuery;
    }

function getSearchMatchRank(item, query) {
      const compiled=prepareSearchQuery(query);
      if(!compiled.variants.length)return 0;
      const prepared=prepareSearchItem(item);
      let best=Infinity;
      for(const {wanted,terms} of compiled.variants){
        let rank=-1;
        if(prepared.tag===wanted)rank=0;
        else if(prepared.names.has(wanted))rank=1;
        else if(prepared.aliases.has(wanted))rank=2;
        else {
          const prefix=terms.every(({text,latin})=>latin
            ? prepared.words.some(word=>word===text||(text.length>=2&&word.startsWith(text)))
            : prepared.fields.some(field=>field.includes(text)));
          if(prefix)rank=3;
          else if(terms.every(({text})=>text.length>=3&&prepared.fields.some(field=>field.includes(text))))rank=4;
        }
        if(rank>=0)best=Math.min(best,rank);
      }
      return Number.isFinite(best)?best:-1;
    }

function getDictionarySearchRank(tag, query) {
      const items = getAllSearchableTags();
      if (dictionarySearchSource !== items) {
        dictionarySearchSource = items;
        dictionarySearchIndex = new Map(items.map(item => [normalizeTag(item.tag),item]));
      }
      const item = dictionarySearchIndex.get(normalizeTag(tag));
      return item ? getSearchMatchRank(item,query) : -1;
    }

function invalidateAllSearchableTagsCache() {
      allSearchableTagsCache = null;
    }

function getAllSearchableTags() {
      if (allSearchableTagsCache) return allSearchableTagsCache;

      const items = [];
      const seen = new Set();

      TAG_GROUPS.forEach((group) => {
        forEachGroupTagItem(group, (item, _group, context = {}) => {
          const tagVariants = [];

          if (item?.variant && item?.base) {
            tagVariants.push({
              tag: item.plural || ((item.prefixPlural || "arms") + " " + item.base),
              variantMode: "arms"
            });
            tagVariants.push({
              tag: item.singular || ((item.prefixSingular || "arm") + " " + item.base),
              variantMode: "arm"
            });
          } else if (item?.tag) {
            tagVariants.push({ tag: item.tag, variantMode: "" });
          }

          tagVariants.forEach(({ tag, variantMode }) => {
            const norm = normalizeTag(tag);
            if (!norm || seen.has(norm)) return;
            seen.add(norm);

            const aliases = [
              tag,
              getVisibleLabelForTag(tag),
              getItemEnglishLabel(item, tag),
              getItemKoreanLabel(item, tag),
              context.bundleLabel,
              context.bundleActualTag,
              context.sectionTitle,
              context.subgroupName,
              context.groupTitle,
              ...getSearchAliasesForContext({ ...item, tag }, context),
            ].filter(Boolean);

            items.push({
              tag,
              label: getVisibleLabelForTag(tag),
              engLabel: getItemEnglishLabel(item, tag),
              korLabel: getItemKoreanLabel(item, tag),
              desc: item.desc || getTagDescription(tag) || "",
              groupId: group.id,
              variantMode,
              searchNames: [tag,getVisibleLabelForTag(tag),getItemEnglishLabel(item,tag),getItemKoreanLabel(item,tag)],
              searchAliases: getSearchAliasesForContext(item),
              searchContext: [context.bundleLabel,context.bundleActualTag,context.sectionTitle,context.subgroupName,context.groupTitle].filter(Boolean),
              searchText: Array.from(new Set(aliases.map(normalizeSearchText).filter(Boolean))).join(" | "),
            });
          });
        });
      });
      // Person counts are searchable only when declared in the dictionary's assembly schema.
      const declaredCountTags = new Set();
      Object.values(TAG_DICTIONARY.assembly.blocks).forEach((block) => {
        (block.rows || []).forEach((row) => {
          (row.matcher?.tags || []).forEach((tag) => declaredCountTags.add(normalizeTag(tag)));
        });
      });
      [
        { key:"girls", singular:"girl", plural:"girls", kor:"여성" },
        { key:"boys", singular:"boy", plural:"boys", kor:"남성" },
      ].forEach((cfg) => {
        for (let n = 1; n <= 5; n += 1) {
          const tag = n === 1 ? ("1" + cfg.singular) : (String(n) + cfg.plural);
          const norm = normalizeTag(tag);
          if (!declaredCountTags.has(norm) || seen.has(norm)) continue;
          seen.add(norm);
          items.push({
            tag,
            label: getVisibleLabelForTag(tag),
            engLabel: tag,
            korLabel: `${cfg.kor} ${n}명`,
            desc: `${cfg.kor} 인원 수 ${n}명`,
            groupId: "character_count",
            variantMode: "",
            searchNames: [tag,`${cfg.kor} ${n}명`,`${n}명 ${cfg.kor}`],
            searchAliases: (getPersonCountDefinitions().find(item=>item.key===cfg.key)?.search_tags || []).map(alias=>`${n} ${alias}`),
            searchContext: [cfg.kor,"인물","인원"],
            searchText: [tag, `${cfg.kor} ${n}명`, `${n}명 ${cfg.kor}`, cfg.kor, "인물", "인원"].map(normalizeSearchText).join(" | "),
          });
        }
      });

      items.forEach(prepareSearchItem);
      allSearchableTagsCache = items;
      return allSearchableTagsCache;
    }

function getDictionaryCardTags() {
      const tags = new Map(getAllSearchableTags().map((item) => [normalizeTag(item.tag), item.tag]));
      Object.values(TAG_DICTIONARY.assembly.blocks).forEach((block) => {
        (block.rows || []).forEach((row) => {
          (row.matcher?.tags || []).forEach((tag) => {
            const raw = String(tag || "").trim();
            const norm = normalizeTag(raw);
            if (norm && !tags.has(norm)) tags.set(norm, raw);
          });
        });
      });
      return tags;
    }

function findExactSearchableTag(query, matcher = null) {
      const raw = String(query || "").trim();
      if (!raw) return null;
      const normTag = normalizeTag(raw);
      const normSearch = normalizeSearchText(raw);
      const items = getAllSearchableTags();
      const exactTag = items.find((item) => normalizeTag(item.tag) === normTag);
      if (exactTag) return exactTag;
      const exactLabel = items.find((item) => {
        return [item.label, item.engLabel, item.korLabel].some((value) => normalizeSearchText(value) === normSearch);
      });
      if (exactLabel) return exactLabel;
      const aliasMatches = items.filter(item => (item.searchAliases || []).some(alias => normalizeSearchText(alias) === normSearch));
      return aliasMatches.length === 1 ? aliasMatches[0] : null;
    }

function handleRecommendSearchSubmit(input, matcher = null) {
      const raw = String(input?.value || "").trim();
      if (!raw) return false;
      const matched = findExactSearchableTag(raw, null);
      if (matched) {
        activateTagEverywhere(matched.tag);
      } else {
        const aliasMatches=getAllSearchableTags().filter(item=>(item.searchAliases || []).some(alias=>normalizeSearchText(alias)===normalizeSearchText(raw)));
        if(aliasMatches.length>1){
          alert("여러 태그에 해당하는 검색어입니다. 검색 결과에서 원하는 카드를 선택해 주세요.");
          return false;
        }
        const added = addCustomPromptTag(raw);
        if (!added) return false;
        alert(`사전에 없는 태그입니다.\n직접 입력 태그로 추가합니다.\n\n${raw}`);
      }
      input.value = "";
      renderRecommendationPanels();
      return true;
    }

function renderTagSearchResults() {
      renderRecommendationPanels();
    }

function refreshAssemblyTranslationLabels() {
      // Translation is intentionally scoped to the right assembly/auto-prompt panel.
      // Do not touch recommendation cards, card caches, search results or prompt data.
      renderAutoPromptChips();
      renderAssemblyBoard();
    }

function canonicalizeTagEscapes(value) {
      // Backslash escaping changes prompt syntax, never tag identity.
      // TXT files may contain one or several escaping layers. All of them
      // compare as the same dictionary tag; output escaping is handled separately.
      return String(value || "").replace(/\\+(.)/g, "$1");
    }

function getTagDescription(tag) {
      return TAG_META_BY_NORM.get(normalizeTag(tag))?.desc || "설명 없음";
    }

function renderTagDescriptionText(element,value) {
      element.replaceChildren();const text=String(value||'');let position=0;const bold=/\*\*([^*]+)\*\*/g;function append(host,part){let start=0;const references=/<([^<>\n]+)>/g;for(const match of part.matchAll(references)){host.append(document.createTextNode(part.slice(start,match.index)));const ref=document.createElement('span');ref.className='tag-description-reference';ref.textContent=match[0];host.append(ref);start=match.index+match[0].length;}host.append(document.createTextNode(part.slice(start)));}for(const match of text.matchAll(bold)){append(element,text.slice(position,match.index));const strong=document.createElement('strong');strong.className='tag-description-emphasis';append(strong,match[1]);element.append(strong);position=match.index+match[0].length;}append(element,text.slice(position));
    }

function getVisibleLabelForTag(tag) {
      const norm = normalizeTag(tag);
      if (!norm) return tag;

      if (/^[1-5]girls?$/.test(norm)) {
        if (useTranslatedLabels()) {
          const n = norm.match(/^([1-5])/i)?.[1] || "";
          return n + "명 여성";
        }
        return formatTagToken(tag);
      }
      if (/^[1-5]boys?$/.test(norm)) {
        if (useTranslatedLabels()) {
          const n = norm.match(/^([1-5])/i)?.[1] || "";
          return n + "명 남성";
        }
        return formatTagToken(tag);
      }

      if (visibleTagLabelGroups !== TAG_GROUPS) {
        visibleTagLabelGroups = TAG_GROUPS;
        visibleTagLabelIndex = new Map();
        for (const group of TAG_GROUPS) {
          forEachGroupTagItem(group, (item) => {
            const tags = item.variant && item.base
              ? ["arms " + item.base, "arm " + item.base] : [item.tag];
            tags.forEach((value) => {
              const key = normalizeTag(value);
              if (key && !visibleTagLabelIndex.has(key)) visibleTagLabelIndex.set(key, item);
            });
          });
        }
      }
      const item = visibleTagLabelIndex.get(norm);
      if (item) {
        if (item.variant && item.base) {
          return useTranslatedLabels()
            ? getTranslatedTagLabel(tag, getItemKoreanLabel(item, tag)) : formatTagToken(tag);
        }
        return formatDisplayLabel(getItemEnglishLabel(item, item.tag || tag),
          getItemKoreanLabel(item, item.tag || tag), item.tag || tag);
      }

      if (useTranslatedLabels()) return getTranslatedTagLabel(tag, tag);
      return formatTagToken(tag);
    }

function getAssemblyChipLabel(tag) {
      const uiTag = resolvePromptAliasToUiTag(tag);
      // The translation toggle belongs to the assembly/auto-prompt panel.
      // Card labels keep their original tag text independently.
      if (userSettings.translateTags) {
        return getTranslatedTagLabel(uiTag, uiTag);
      }
      return formatTagToken(uiTag);
    }
