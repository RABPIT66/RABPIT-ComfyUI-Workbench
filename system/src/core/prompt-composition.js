/* Shared core functions; initialized by bootstrap.js after all declarations load. */
function formatTagToken(tag) {
      const value = String(tag || "").trim();
      if (!value) return value;
      return useUnderscoreFormat() ? value.replace(/\s+/g, "_") : value;
    }

function refreshTagTextNodes() {
      document.querySelectorAll(".tagtext").forEach((el) => {
        if (el.dataset.engLabel !== undefined) {
          el.textContent = formatDisplayLabel(
            el.dataset.engLabel || "",
            el.dataset.korLabel || "",
            el.dataset.tagValue || ""
          );
        } else if (el.dataset.rawText !== undefined) {
          el.textContent = formatTagToken(el.dataset.rawText || "");
        }
      });
    }

function getPromptTagForUiTag(tag) {
      const raw = String(tag || "").trim();
      if (!raw) return raw;
      if (!TAG_UI_TO_PROMPT_TAG.has(normalizeTag(raw))) return raw;
      const promptTag = TAG_UI_TO_PROMPT_TAG.get(normalizeTag(raw));
      return String(promptTag || "").trim() ? promptTag : "";
    }

function escapePromptTagParentheses(value) {
      const token = String(value || "").trim();
      const weighted = token.match(/^\((.*):(-?\d+(?:\.\d+)?)\)$/);
      if (weighted) return `(${escapePromptTagParentheses(weighted[1])}:${weighted[2]})`;
      return token.replace(/\\?_+(?=\\*\()/g, "")
        .replace(/\\*([()])/g, "\\$1");
    }

function formatPromptPart(value) {
      const str = canonicalPromptTag(value).trim();
      if (!str) return str;
      const promptTag = getPromptTagForUiTag(str);
      return /[.!?]$/.test(promptTag) ? promptTag : formatTagToken(escapePromptTagParentheses(promptTag));
    }

function getPromptItemOutputText(item) {
      if (!item) return "";
      if(item.kind==='custom'&&String(item.raw||'').includes(',')&&parseTagText(item.raw).length>1&&window.__tagWeights)return window.__tagWeights.serialize(item.raw);
      if (item.promptTagSuppressed) return String(item.formatted || "").trim();
      return String(item.formatted || item.raw || "").trim();
    }

function isRepresentativePromptTag() { return false; }

function escapeHtml(value) {
      return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }

function getAutoPromptText() {
      return promptPreview.dataset.value || "";
    }

function getCurrentAutoPromptUiTags() {
      return (currentAutoPromptItems || [])
        .map((item) => String(item?.raw || "").trim())
        .filter(Boolean);
    }

function getCurrentAutoPromptSelectedNormSet() {
      return new Set(getCurrentAutoPromptUiTags().map(normalizeTag).filter(Boolean));
    }

function collectStructuredPromptTags(matchers, used = new Set()) {
      const values = [];
      for (const item of (currentAutoPromptItems || [])) {
        const raw = String(item?.raw || "").trim();
        const norm = normalizeTag(raw);
        if (!norm || used.has(norm)) continue;
        const matches = (matchers || []).some((matcher) => {
          if (matcher.tags) return matcher.tags.map(normalizeTag).includes(norm);
          if (tagMatchesContext(raw, matcher)) return true;
          const onlyGroupConstraint = matcher.groupId && !matcher.sectionTitle && !matcher.sectionTitleIncludes && !matcher.bundleLabel && !matcher.bundleLabelIncludes && !matcher.subgroupName;
          return !!(onlyGroupConstraint && item.groupId === matcher.groupId);
        });
        if (!matches) continue;
        used.add(norm);
        const output = getPromptItemOutputText(item);
        if (output) values.push(output);
      }
      return values;
    }

function getCustomPromptBoxValue(key) {
      return String(userSettings[key] || "").trim().replace(/_/g,' ');
    }

function getCharacterPromptInsertIndex(items) {
      let lastIndex=-1;
      (items || []).forEach((item,index)=>{if(getAutoPromptSortRank(item)<100)lastIndex=index;});
      return lastIndex;
    }

function automaticPromptTags() {
      if(automaticPromptTags._busy)return [];
      automaticPromptTags._busy=true;
      try {
        const values=[];
        for(const item of currentAutoPromptItems || []) {
          if(window.__negative?.isNegative(item.raw))continue;
          values.push(item.raw,...parseTagText(getPromptItemOutputText(item)));
        }
        for(const key of ['customPromptTop','customPromptCharacter','customPromptBottom'])values.push(...parseTagText(getCustomPromptBoxValue(key)));
        values.push(...(window.__lora?.triggerTags() || []));
        const out=[];
        const hasUncensoredOrCensor=values.some(raw=>{
          const k=normalizeTag(window.__tagWeights?.decode?.(canonicalPromptTag(raw)).tag || raw);
          return k==='uncensored'||k==='censored'||k==='mosaic censoring'||k==='bar censor';
        });
        if(!hasUncensoredOrCensor && values.some(eligibleUncensored))out.push('uncensored');
        const autoExprTags=window.__autoExpression?.getAutoPromptTags?.() || [];
        if(autoExprTags.length){
          const existing=new Set(values.map(raw=>normalizeTag(window.__tagWeights?.decode?.(canonicalPromptTag(raw)).tag || raw)));
          for(const t of autoExprTags){
            const nt=normalizeTag(t);
            if(nt && !existing.has(nt)){existing.add(nt);out.push(t);}
          }
        }
        return out;
      } finally {
        automaticPromptTags._busy=false;
      }
    }

function composePromptWithCustomBoxes() {
      const entries=(currentAutoPromptItems || []).map(item=>({raw:item.raw,text:getPromptItemOutputText(item)}));
      for (const key of ['customPromptTop','customPromptCharacter','customPromptBottom']) {
        for(const token of parseTagText(getCustomPromptBoxValue(key)))entries.push({raw:token,text:token});
      }
      for(const tag of automaticPromptTags())entries.push({raw:tag,text:tag});
      return joinPromptParts(entries.filter(item=>item.text).sort(comparePromptItems).map(item=>item.text));
    }

function renderCustomPromptPresetOptions() {
      if (!customPresetSelect) return;
      const current = customPresetSelect.value;
      const names = Object.keys(customPromptPresets || {}).sort((a, b) => a.localeCompare(b, undefined, { numeric:true }));
      customPresetSelect.innerHTML = '<option value="">프리셋 선택</option>' + names.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
      if (names.includes(current)) customPresetSelect.value = current;
    }

function getPromptOutputText() {
      if (userSettings.promptOutputStyle !== "structured") return composePromptWithCustomBoxes();

      const sections = [];
      const used = new Set();
      const markUsed = (values) => {
        (values || []).forEach((value) => {
          parseTagText(value).forEach((tag) => {
            const norm = normalizeTag(tag);
            if (norm) used.add(norm);
          });
        });
      };

      const customTop = getCustomPromptBoxValue("customPromptTop");
      const customCharacter = getCustomPromptBoxValue("customPromptCharacter");
      const customExtra = "";
      const customBottom = getCustomPromptBoxValue("customPromptBottom");
      if (customTop) sections.push(formatStructuredSection("커스텀", [{ label:"최상단 표기", prompt:customTop }]));

      // 1) 인물: 태그 조립 화면에 보이는 단위 그대로 묶습니다.
      const characterLines = [];
      const girlCount = characterCountRegistry.girls?.get ? characterCountRegistry.girls.get() : 0;
      const boyCount = characterCountRegistry.boys?.get ? characterCountRegistry.boys.get() : 0;
      if (girlCount > 0) {
        const value = girlCount === 1 ? "1girl" : `${girlCount}girls`;
        characterLines.push({ label:"여성 수", prompt:value });
        markUsed([value]);
      }
      if (boyCount > 0) {
        const value = boyCount === 1 ? "1boy" : `${boyCount}boys`;
        characterLines.push({ label:"남성 수", prompt:value });
        markUsed([value]);
      }

      const soloItem = (currentAutoPromptItems || []).find((item) => normalizeTag(item?.raw || "") === "solo");
      if (soloItem) {
        characterLines.push({ label:"solo", prompt:getPromptItemOutputText(soloItem) });
        used.add("solo");
      }

      const creatureTags = collectStructuredPromptTags([{
        tags:["animal","cat","creature","dog","pokemon (creature)","rabbit","slime (creature)","tentacles"]
      }], used);
      if (creatureTags.length) characterLines.push({ label:"기타 생물", prompt:creatureTags.join(", ") });
      const characterBlock = formatStructuredSection("인물", characterLines);
      if (characterBlock) sections.push(characterBlock);

      // 2) 인물간 관계: 성적 관계 / 외형 관계를 별도 줄로 유지합니다.
      addStructuredSection(sections, used, "인물간 관계", [
        { label:"성적 관계", matchers:[{ groupId:"character_relations", sectionTitle:"성적 관계" }] },
        { label:"외형 관계", matchers:[{ groupId:"character_relations", sectionTitle:"외형 관계" }] },
      ]);

      // 3) 태그 조립 화면의 자세/앵글/프레임/행위 계층.
      addStructuredSection(sections, used, "자세", [
        { label:"체위 자세", matchers:[{ groupId:"pose_simple", sectionTitle:"체위" }] },
        { label:"단독 자세", matchers:[{ groupId:"pose_simple", sectionTitle:"일반 자세" }] },
        { label:"세부 자세", matchers:[{ groupId:"pose_simple", sectionTitle:"세부 자세" }] },
        { label:"기타", matchers:[{ groupId:"pose_simple", sectionKey:"pose_misc" }] },
      ]);

      addStructuredSection(sections, used, "앵글", [
        { label:"좌우 앵글", matchers:[{ groupId:"angle_meta", bundleLabelIncludes:"좌우 앵글" }] },
        { label:"상하 앵글", matchers:[{ groupId:"angle_meta", bundleLabelIncludes:"상하 앵글" }] },
        { label:"1인칭 앵글", matchers:[{ groupId:"angle_meta", bundleKey:"angle_pov" }] },
        { label:"시선", matchers:[
          { groupId:"angle_meta", bundleLabelIncludes:"절대 시선" },
          { groupId:"angle_meta", bundleLabelIncludes:"상대 시선" },
        ] },
      ]);

      if (customCharacter || customExtra) {
        sections.push(formatStructuredSection("커스텀 중간 표기", [
          customCharacter ? { label:"캐릭터 설정", prompt:customCharacter } : null,
          customExtra ? { label:"보조 고정 태그", prompt:customExtra } : null,
        ].filter(Boolean)));
      }

      addStructuredSection(sections, used, "프레임", [
        { label:"프레임", matchers:[{ groupId:"angle_meta", bundleLabelIncludes:"프레이밍" }] },
        { label:"포커싱", matchers:[{ groupId:"angle_meta", bundleKey:"angle_focusing" }] },
        { label:"크롭", matchers:[{ groupId:"angle_meta", bundleKey:"angle_crop" }] },
      ]);

      addStructuredSection(sections, used, "행위", [
        { label:"성행위", matchers:[{ groupId:"interaction" }] },
      ]);

      addStructuredSection(sections, used, "신체부위", [
        { label:"팔 형태", matchers:[{ groupId:"arm_pose" }] },
        { label:"다리 형태", matchers:[{ groupId:"leg_pose" }] },
        { label:"가슴/배", matchers:[{ groupId:"body_torso" }] },
        { label:"성기", matchers:[{ groupId:"genital_parts" }] },
        { label:"내부묘사", matchers:[{ groupId:"internal_view" }] },
      ]);

      addStructuredSection(sections, used, "표정", [
        { label:"표정 분위기", matchers:[{ groupId:"expression_meta", sectionTitle:"표정 분위기" }] },
        { label:"눈 모양", matchers:[{ groupId:"expression_meta", sectionTitle:"눈 모양" }] },
        { label:"눈 효과", matchers:[{ groupId:"expression_meta", sectionTitle:"눈 효과" }] },
        { label:"입 모양", matchers:[{ groupId:"expression_meta", sectionTitle:"입 모양" }] },
        { label:"입 효과", matchers:[{ groupId:"expression_meta", sectionTitle:"입 효과" }] },
        { label:"기타 효과", matchers:[{ groupId:"expression_meta", sectionTitle:"기타 효과" }] },
      ]);

      addStructuredSection(sections, used, "구속", [
        { label:"입 구속", matchers:[{ groupId:"bondage_props", bundleLabelIncludes:"재갈" }] },
        { label:"손 구속", matchers:[{ groupId:"bondage_props", bundleLabelIncludes:"손 구속" }] },
        { label:"발 구속", matchers:[{ groupId:"bondage_props", bundleLabelIncludes:"발 구속" }] },
        { label:"구속 형태", matchers:[{ tags:["bondage","restrained","stationary restraints"] }, { groupId:"bondage_props", bundleKey:"restraint_forms" }] },
        { label:"온몸 구속", matchers:[{ groupId:"bondage_props", bundleLabelIncludes:"온몸 구속" }] },
        { label:"세부 구속부위", matchers:[{ groupId:"bondage_props", sectionKey:"bound_parts_detail" }] },
      ]);

      addStructuredSection(sections, used, "장난감", [
        { label:"성기/클리용", matchers:[
          { tags:["sex toy"] }, { groupId:"toy_piercing", bundleLabelIncludes:"여성기용" },
          { groupId:"toy_piercing", bundleLabelIncludes:"남성기/요도용" },
          { groupId:"toy_piercing", bundleLabelIncludes:"클리용" },
        ] },
        { label:"애널용", matchers:[{ groupId:"toy_piercing", bundleLabelIncludes:"애널용" }] },
        { label:"유두용", matchers:[{ groupId:"toy_piercing", bundleLabelIncludes:"유두용" }] },
      ]);

      addStructuredSection(sections, used, "케모노미미", [
        { label:"동물귀", matchers:[{ groupId:"animal_cosplay", bundleLabelIncludes:"동물귀" }] },
        { label:"손발", matchers:[{ groupId:"animal_cosplay", bundleLabelIncludes:"동물 손발" }] },
        { label:"꼬리", matchers:[{ groupId:"animal_cosplay", bundleLabelIncludes:"가짜 꼬리" }] },
        { label:"목걸이", matchers:[{ groupId:"animal_cosplay", bundleLabelIncludes:"동물 목걸이" }] },
      ]);

      // 구조화에 아직 전용 행이 없는 태그도 절대로 버리지 않습니다.
      // 실제 자동 프롬프트에 존재하는 나머지 값은 기타에 모읍니다.
      const leftovers = [];
      for (const item of (currentAutoPromptItems || [])) {
        const raw = String(item?.raw || "").trim();
        const norm = normalizeTag(raw);
        if (!norm || used.has(norm)) continue;
        used.add(norm);
        const output = getPromptItemOutputText(item);
        if (output) leftovers.push(output);
      }
      if (leftovers.length) {
        sections.push(formatStructuredSection("기타", [{ label:"기타 태그", prompt:leftovers.join(", ") }]));
      }
      if (customBottom) {
        sections.push(formatStructuredSection("커스텀", [{ label:"하단 표기", prompt:customBottom }]));
      }

      return sections.join("\n\n").trim();
    }

function renderPromptOutputText() {
      const box = document.getElementById("promptOutputText");
      if (!box) return;
      const out = getPromptOutputText();
      if (!out) {
        box.innerHTML = '<span class="empty">출력 형식에 따라 복사될 결과가 여기에 표시됩니다.</span>';
      } else {
        box.textContent = out;
      }
    }

function addCustomPromptTag(rawTag, options = {}) {
      const tag = String(rawTag || "").trim();
      if (!tag) return false;
      const existingItem = findAutoPromptItemByTag(tag);
      if (existingItem) return true;

      const sameRow = customRows.find((row) => normalizeTag(row.tagInputEl.value) === normalizeTag(tag));
      const emptyRow = customRows.find((row) => !String(row.tagInputEl.value || "").trim());
      let row = sameRow || emptyRow;
      if (!row) row = createEditableCustomRow(customEditableHost || detachedCustomEditableHost || null, {});
      if (!row) return false;

      row.tagInputEl.value = tag;
      if (options.desc && !String(row.descInputEl.value || "").trim()) {
        row.descInputEl.value = String(options.desc);
        row.tagInputEl.closest(".custom-row").title = String(options.desc);
      }
      row.checkboxEl.checked = true;
      renderPrompt();
      scheduleRecommendations();
      return true;
    }

function combinePromptTexts(autoText) {
      const parts = [];
      const seen = new Set();
      for (const value of parseTagText(autoText)) {
        const norm = normalizeTag(value);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        parts.push(formatPromptPart(value.trim()));
      }
      return joinPromptParts(parts);
    }

function updateCombinedPrompt() {
      currentCombinedPromptValue = combinePromptTexts(getAutoPromptText());
      renderTagSearchResults();
    }

function renderPrompt() {
      invalidateDisplayEstimateCache();
      const items = [];

      const pushItem = (raw, meta = {}) => {
        if (!raw) return;
        items.push({ raw, ...meta });
      };

      const girlCount = characterCountRegistry.girls?.get ? characterCountRegistry.girls.get() : 0;
      const boyCount = characterCountRegistry.boys?.get ? characterCountRegistry.boys.get() : 0;
      if (girlCount === 1) pushItem("1girl", { kind: "count", countType: "girls" });
      else if (girlCount > 1) pushItem(String(girlCount) + "girls", { kind: "count", countType: "girls" });
      if (boyCount === 1) pushItem("1boy", { kind: "count", countType: "boys" });
      else if (boyCount > 1) pushItem(String(boyCount) + "boys", { kind: "count", countType: "boys" });

      checkboxRegistry.forEach(({ el, tag, getTag, groupId, key }) => {
        if (groupId === "character" && el.checked) pushItem(getTag ? getTag() : tag, { kind: "tag", groupId, key });
      });

      const interactionPromptTags = interactionMetaRegistry.getPromptTags ? interactionMetaRegistry.getPromptTags() : [];
      interactionPromptTags.forEach((tag) => pushItem(tag, { kind: "interaction_mode" }));

      let pose = poseFreeText.value.trim();
      if (pose) {
        if (!/[.!?]$/.test(pose)) pose += ".";
        pushItem(pose, { kind: "pose" });
      }

      checkboxRegistry.forEach(({ el, tag, getTag, groupId, key }) => {
        if (groupId !== "character" && el.checked) pushItem(getTag ? getTag() : tag, { kind: "tag", groupId, key });
      });

      Object.entries(structuredMetaRegistries).forEach(([groupId, registry]) => {
        (registry.getPromptTags ? registry.getPromptTags() : []).forEach((tag) => pushItem(tag, { kind: "tag", groupId }));
      });

      Object.entries(freeInputs).forEach(([groupId, input]) => {
        if (groupId === "character") return;
        const v = input.value.trim();
        if (v) pushItem(v, { kind: "free", groupId });
      });

      Object.entries(radioGroups).forEach(([groupId, options]) => {
        const chosen = options.find((o) => o.el.checked && o.tag);
        if (chosen) pushItem(chosen.tag, { kind: "tag", groupId, radio: true });
      });

      customRows.forEach(({ checkboxEl, tagInputEl }, index) => {
        const tag = tagInputEl.value.trim();
        if (checkboxEl.checked && tag) pushItem(tag, { kind: "custom", index });
      });

      const autoItems = [];
      const autoSeen = new Set();
      for (const item of items) {
        const sourceRaw = String(item.raw || "").trim();
        const formatted = item.literal ? sourceRaw : formatPromptPart(sourceRaw);

        // promptTag is serialization-only. UI/selection identity stays on the
        // canonical dictionary tag so escaped and unescaped forms are identical.
        const uiRaw = item.literal ? sourceRaw : resolvePromptAliasToUiTag(sourceRaw);
        const norm = normalizeTag(uiRaw);
        if (!norm || autoSeen.has(norm)) continue;
        autoSeen.add(norm);
        const hasPromptOverride = TAG_UI_TO_PROMPT_TAG.has(normalizeTag(uiRaw));
        const promptTagSuppressed = hasPromptOverride && !String(TAG_UI_TO_PROMPT_TAG.get(normalizeTag(uiRaw)) || "").trim();
        autoItems.push({ ...item, raw: uiRaw, promptRaw: sourceRaw, formatted, promptTagSuppressed });
      }

      refreshTagConflictIndicators();
      syncTagSelectionOrder(autoItems);
      currentAutoPromptItems = sortAutoPromptItems(autoItems.map((item) => ({
        ...item,
        unstable: hasDependencyWarning(item.raw),
        conflict: hasTagConflict(item.raw),
        representative: isRepresentativePromptTag(item.raw),
      })));
      const autoText = joinPromptParts(currentAutoPromptItems.map((item) => item.formatted));
      promptPreview.dataset.value = autoText;
      refreshDependencyWarningStates();
      renderAutoPromptChips();
      renderPromptOutputText();
      renderAssemblyBoard();
      updateExamplePosePreview();
      renderAcceptedRecommendationChips();
      updateCombinedPrompt();

      if (currentFilename) captureState(currentFilename);
      scheduleAutoSaveCurrent();
    }

function normalizeTag(tag) {
      return canonicalizeTagEscapes(tag)
        .trim()
        .replace(/_/g, " ")
        .replace(/^["']|["']$/g, "")
        .replace(/\s+/g, " ")
        .toLowerCase();
    }

function resolvePromptAliasToUiTag(raw) {
      const source = canonicalTag(raw);
      if (!source) return source;
      const norm = normalizeTag(source);
      return TAG_PROMPT_ALIAS_TO_UI_TAG.get(norm)
        || TAG_LEGACY_ALIAS_TO_UI_TAG.get(norm)
        || source;
    }

function parseTagText(text) {
      // workbench: split only on top-level separators. Commas/semicolons/newlines inside
      // parentheses belong to the same compound tag, including nested weight syntax.
      const source = String(text || "");
      const tags = [];
      let buffer = "";
      let depth = 0;
      let quote = "";
      let escaped = false;

      const flush = () => {
        const value = buffer.trim();
        if (value) tags.push(value);
        buffer = "";
      };

      for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        if (escaped) { buffer += ch; escaped = false; continue; }
        if (ch === "\\") { buffer += ch; escaped = true; continue; }
        if (quote) {
          buffer += ch;
          if (ch === quote) quote = "";
          continue;
        }
        if ((ch === '"' || ch === "'") && !buffer.trim() && source.indexOf(ch,i+1)>=0) { quote = ch; buffer += ch; continue; }
        if (ch === "(") { depth++; buffer += ch; continue; }
        if (ch === ")") { depth = Math.max(0, depth - 1); buffer += ch; continue; }
        if (depth === 0 && (ch === "," || ch === ";" || ch === "\n" || ch === "\r")) {
          flush();
          continue;
        }
        buffer += ch;
      }
      flush();
      return tags;
    }

function joinPromptParts(parts) {
      const clean = (parts || []).map((v) => String(v || "").trim()).filter(Boolean);
      return ensureTrailingComma(clean.join(", "));
    }

function findAutoPromptItemByTag(tag) {
      const norm = normalizeTag(tag);
      return (currentAutoPromptItems || []).find((item) => normalizeTag(item?.raw || "") === norm) || null;
    }

function renderRecognizedPrompt(tags) {
      currentRecognizedTags = window.__taggerBundle?.logicalTags
        ? window.__taggerBundle.logicalTags(tags)
        : (Array.isArray(tags) ? [...tags] : []);
      recognizedPromptPreview.dataset.value = joinPromptParts(currentRecognizedTags.map((tag) => formatPromptPart(tag)));
      renderAssemblyBoard();
    }

function removeAutoPromptItem(item) {
      if(item?.raw)window.__tagWeights?.clear(item.raw);
      if (!item) return;
      if (item.kind === "dependency_bundle") {
        item = {...item, kind:item.sourceKind || (Number.isInteger(item.index) ? "custom" : "tag")};
      }
      const raw = item.raw || "";
      if (item.kind === "pose") {
        poseFreeText.value = "";
      } else if (item.kind === "count") {
        if (item.countType === "girls" && characterCountRegistry.girls?.set) characterCountRegistry.girls.set(0);
        if (item.countType === "boys" && characterCountRegistry.boys?.set) characterCountRegistry.boys.set(0);
      } else if (item.kind === "interaction_mode") {
        if (interactionMetaRegistry.deactivatePromptTag?.(raw)) return;
        interactionMetaRegistry.setMode?.("");
      } else if (item.kind === "free") {
        if (freeInputs[item.groupId]) freeInputs[item.groupId].value = "";
      } else if (item.kind === "custom") {
        const row = customRows[item.index];
        if (row) {
          row.checkboxEl.checked = false;
          row.tagInputEl.value = "";
          row.descInputEl.value = "";
          row.tagInputEl.closest(".custom-row")?.setAttribute("title", "");
        }
      } else {
        deactivateTagEverywhere(raw);
        return;
      }
      renderPrompt();
      scheduleRecommendations();
    }

function getAutoPromptSortRank(item) {
      const raw = window.__tagWeights?.decode?.(item?.raw || '').tag || item?.raw || '';
      const norm = normalizeTag(raw);
      if (window.__lora?.triggerTags().some(tag => normalizeTag(window.__tagWeights.decode(tag).tag)===norm)) return -100;
      const entry = window.__dictionary?.meta(raw);
      const customCharacter = parseTagText(userSettings.customPromptCharacter || '').some(tag => normalizeTag(window.__tagWeights?.decode?.(tag).tag || tag)===norm);
      if (entry?.dictionaryKind==='characters' || customCharacter || (userSettings.characterFavorites || []).includes(norm)) return 100;
      const blocks = Object.entries(TAG_DICTIONARY.assembly.blocks);
      if (window.__autoExpression?.isEnabled?.()) {
        const autoTags = window.__autoExpression.getAutoPromptTags?.() || [];
        const autoPos = autoTags.findIndex(t => normalizeTag(t) === norm);
        if (autoPos >= 0) {
          const exprIdx = blocks.findIndex(([key]) => key === 'expression_view' || key === 'expression_meta');
          const exprBase = exprIdx >= 0 ? (exprIdx === 0 ? 0 : exprIdx + 1) * 100 : 300;
          return exprBase - 5 + autoPos * 0.1;
        }
      }
      for (let index=0;index<blocks.length;index++) {
        const [key,schema] = blocks[index];
        const row=(schema.rows || []).findIndex(row=>tagMatchesAnyBlockMatcher(raw,[row.matcher]));
        if(row>=0)return (index===0?0:index+1)*100+row;
      }
      if (item?.kind==='pose') return 200;
      const block=getBlockKeyForCategoryTarget({groupId:item?.groupId || getGroupIdForTag(raw)});
      const index=blocks.findIndex(([key])=>key===block);
      return index>=0 ? (index===0?0:index+1)*100+90 : 1400;
    }

function promptOrderKey(raw) {return normalizeTag(window.__tagWeights?.decode?.(raw)?.tag||raw);}
function comparePromptItems(a,b) {
      return getAutoPromptSortRank(a)-getAutoPromptSortRank(b);
    }

function sortPromptTokens(tokens) {
      const raw = token => window.__taggerBundle?.members?.(token)?.[0] || token;
      const top = new Map(parseTagText(getCustomPromptBoxValue("customPromptTop"))
        .flatMap(token=>[raw(token),...(window.__taggerBundle?.members?.(token)||[])])
        .map((token,index)=>[promptOrderKey(token),index]));
      return [...tokens].sort((a,b)=>{
        const ai=top.get(promptOrderKey(raw(a))),bi=top.get(promptOrderKey(raw(b)));
        if(ai!==undefined||bi!==undefined)return (ai??Infinity)-(bi??Infinity);
        return comparePromptItems({raw:raw(a)},{raw:raw(b)});
      });
    }

function sortAutoPromptItems(items) {
      const list = [...(items || [])];
      return list.sort(comparePromptItems);
    }

function renderAutoPromptChips() {
      promptPreview.innerHTML = "";
      if (!currentAutoPromptItems.length) {
        promptPreview.innerHTML = '<span class="empty">체크박스를 선택하면 여기에 태그가 표시됩니다.</span>';
        return;
      }

      const displayItems = currentAutoPromptItems || [];

      displayItems.forEach((item) => {

        const estimate = getTagEstimateForDisplay(item.raw);
        const recState = estimate ? classifyEstimate(estimate, true) : "neutral";
        const chip = document.createElement("span");
        chip.className = "auto-tag-chip"
          + (recState ? (" " + recState) : "")
          + (item.unstable ? " unstable" : "")
          + (item.representative ? " representative" : "")
          + (item.conflict ? " conflict" : "");
        chip.title = [
              "좌클릭을 0.6초 누르면 자동 프롬프트에서 제거됩니다.",
              "설명: " + getTagDescription(item.raw),
              estimate && !estimate.zeroFallback ? ("추천 배율: ×" + estimate.combinedLift.toFixed(2)) : "",
            ].join("\n");
        const label = document.createElement("span");
        label.textContent = (item.kind === "pose" ? item.formatted : getAssemblyChipLabel(item.raw));
        chip.appendChild(label);
        const score = document.createElement("span");
        score.className = "score";
        setTagScore(score, estimate);
        chip.appendChild(score);
        const close = document.createElement("span");
        close.className = "x";
        close.textContent = "×";
        chip.appendChild(close);
        chip.addEventListener("click", () => {
          if (!confirmTagRemovalIfNeeded(item.raw)) return;
          removeAutoPromptItem(item);
        });
        enableDraggableText(chip, () => (item.kind === "pose" ? item.formatted : getVisibleLabelForTag(item.raw)));
        promptPreview.appendChild(chip);
      });
    }

function getPromptOutputBaseName() {
      const rawName = String(currentFilename || "workflow").replace(/\.[^.]+$/, "");
      const safe = rawName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "workflow";
      return safe;
    }

function escapeHtml(value) {
      return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

async function copyPromptText(button, text) {
      const value = String(text || "");
      let copied = false;

      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch (_) {}

      // file:// and older browser contexts may not expose Clipboard API.
      if (!copied) {
        const helper = document.createElement("textarea");
        helper.value = value;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.left = "-9999px";
        helper.style.top = "0";
        document.body.appendChild(helper);
        helper.select();
        try { copied = !!document.execCommand("copy"); } catch (_) {}
        helper.remove();
      }

      if (!copied) {
        alert("클립보드 복사에 실패했습니다.");
        return false;
      }

      if(button.classList.contains("recent-icon")){const title=button.title;button.title="복사됨";button.classList.add("is-copied");setTimeout(()=>{button.title=title;button.classList.remove("is-copied");},1000);return true;}
      const old = button.textContent;
      button.textContent = "복사됨";
      setTimeout(() => (button.textContent = old), 1000);
      return true;
    }
