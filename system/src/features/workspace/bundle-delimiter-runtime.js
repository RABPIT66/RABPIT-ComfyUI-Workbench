
(function () {
  "use strict";
  if (!window.__taggerCoreReady) return;

  const BUNDLE_OPEN = "##,";
  const BUNDLE_CLOSE = ",###";

  function splitNormalTags(source) {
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

      // Only treat '(' as a structural/weight parenthesis when it begins a token.
      // This intentionally leaves emoticon tags such as >:( untouched.
      if (ch === "(" && !buffer.trim()) { depth++; buffer += ch; continue; }
      if (ch === "(" && depth > 0) { depth++; buffer += ch; continue; }
      if (ch === ")" && depth > 0) { depth--; buffer += ch; continue; }

      if (depth === 0 && (ch === "," || ch === ";" || ch === "\n" || ch === "\r")) {
        flush();
        continue;
      }
      buffer += ch;
    }
    flush();
    return tags;
  }

  function extractBundleMembers(raw) {
    const value = String(raw || "").trim();
    const match = value.match(/^##\s*,\s*([\s\S]*?)\s*,\s*###$/);
    if (!match) return null;
    return splitNormalTags(match[1]);
  }

  // Bundle-aware parser. A whole ##, ... ,### range is returned as one logical token.
  parseTagText = function parseTagTextBundles(text) {
    const source = String(text || "");
    const tags = [];
    let cursor = 0;
    const openRe = /(?<!#)##\s*,/g;

    while (cursor < source.length) {
      openRe.lastIndex = cursor;
      const open = openRe.exec(source);
      if (!open) {
        tags.push(...splitNormalTags(source.slice(cursor)));
        break;
      }

      tags.push(...splitNormalTags(source.slice(cursor, open.index)));
      const contentStart = openRe.lastIndex;
      const rest = source.slice(contentStart);
      const closeMatch = rest.match(/,\s*###(?!#)/);
      if (!closeMatch) {
        throw new Error(`묶음 태그 닫힘 구분자 ,###가 없습니다 (문자 ${open.index + 1}).`);
      }

      const closeStart = contentStart + closeMatch.index;
      const closeEnd = closeStart + closeMatch[0].length;
      const inner = source.slice(contentStart, closeStart).trim();
      if (/(?<!#)##\s*,/.test(inner)) {
        throw new Error(`묶음 태그 안에 새 묶음이 시작되었습니다 (문자 ${open.index + 1}).`);
      }
      if (!splitNormalTags(inner).length) {
        throw new Error(`빈 묶음 태그입니다 (문자 ${open.index + 1}).`);
      }
      tags.push(`${BUNDLE_OPEN} ${inner}${BUNDLE_CLOSE}`);
      cursor = closeEnd;
    }
    return tags.filter(Boolean);
  };

  function makeBundleToken(members) {
    const clean = (members || []).map((v) => String(v || "").trim()).filter(Boolean);
    return clean.length ? `${BUNDLE_OPEN} ${clean.join(", ")}${BUNDLE_CLOSE}` : "";
  }

  function promoteForcedDependencyBundles() {
    let changed = false;

    (currentAutoPromptItems || []).forEach((item) => {
      if (item?.kind !== "dependency_bundle") return;

      const members = (Array.isArray(item.outputTags) ? item.outputTags : item.bundleTags || [])
        .map((tag) => String(tag || "").trim())
        .filter(Boolean);
      if (!members.length) return;

      // Use the shared bundle formatter for forced dependencies.
      const promptText = members.map(formatPromptPart).filter(Boolean).join(", ");
      if (!promptText || item.formatted === promptText) return;

      // Bundle delimiters belong to the saved tag file only. Keep the visible
      // prompt and generation text as ordinary tags without wrapper markers.
      item.formatted = promptText;
      changed = true;
    });

    if (!changed) return false;

    promptPreview.dataset.value = joinPromptParts(
      (currentAutoPromptItems || []).map(getPromptItemOutputText).filter(Boolean)
    );
    return true;
  }

  const previousRenderPromptBundle = renderPrompt;
  renderPrompt = function renderPromptBundle() {
    const result = previousRenderPromptBundle.apply(this, arguments);

    if (promoteForcedDependencyBundles()) {
      renderAutoPromptChips();
      renderPromptOutputText();
      renderAssemblyBoard();
      updateCombinedPrompt();
      if (currentFilename) captureState(currentFilename);
    }
    return result;
  };


  function wrapDependencyBundlesForSave(promptText) {
    /*
      workbench:
      Never reconstruct a forced-dependency bundle from the flattened prompt.
      currentAutoPromptItems already knows which item is a dependency_bundle,
      so serialize that structure directly as:

        ##, MAIN, DEP_1, DEP_2, ... ,###

      This is intentionally save-only metadata. The normal prompt preview and
      generation prompt remain marker-free.

      Direct structural serialization is required because:
      - a dependency may contain commas in a natural-language sentence;
      - duplicate dependencies can be suppressed between bundles;
      - a dependency may also be explicitly selected elsewhere;
      - weighted/escaped promptTag values must remain the first bundle member.
    */
    const structuralItems = Array.isArray(currentAutoPromptItems)
      ? currentAutoPromptItems
      : [];

    if (!structuralItems.length) {
      return joinPromptParts(parseTagText(promptText));
    }

    const customTokens=key=>parseTagText(getCustomPromptBoxValue(key));
    const insertIndex=getCharacterPromptInsertIndex(structuralItems);
    const middle=customTokens("customPromptCharacter");
    const out = customTokens("customPromptTop");
    if(insertIndex<0)out.push(...middle);
    structuralItems.forEach((item,itemIndex) => {
      if(insertIndex>=0 && itemIndex===insertIndex+1)out.push(...middle);
      if (!item) return;
      // Background cards have a private identity and expand only for generation.
      // Saving the flattened main tag loses the preset and its dependency ownership.
      if(normalizeTag(item.raw).startsWith('background-')){out.push(item.raw);return;}

      if (item.kind === "dependency_bundle") {
        const members = (Array.isArray(item.outputTags) ? item.outputTags : item.bundleTags || [])
          .map((tag) => String(tag || "").trim())
          .filter(Boolean);
        if (members.length) out.push(makeBundleToken(members));
        return;
      }

      const token = getPromptItemOutputText(item);
      if (!token) return;

      // Age presets and any future already-delimited metadata bundles are
      // preserved as one logical token.
      if (extractBundleMembers(token)) {
        out.push(token);
        return;
      }

      // A non-dependency item may still contain more than one normal tag.
      out.push(...parseTagText(token));
    });

    if(insertIndex===structuralItems.length-1)out.push(...middle);
    out.push(...customTokens("customPromptBottom"));
    return joinPromptParts(sortPromptTokens(bundleAutomaticTags(out)));
  }

  function formatSaveToken(tag) {
    const parsed=window.__tagWeights?.decode?.(tag)||{tag};
    if(normalizeTag(parsed.tag).startsWith('background-')){
      const weight=window.__tagWeights?.get?.(tag)??1;
      tag=Math.abs(weight-1)<1e-9?parsed.tag:`(${parsed.tag}:${Number(weight.toFixed(2))})`;
    }else tag=window.__tagWeights?.serialize?.(tag)||tag;
    const spaced = String(tag || "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
    return userSettings.saveTokenFormat === "underscore" ? spaced.replace(/\s+/g, "_") : spaced;
  }

  // Save bundles with their markers intact; format each member independently so the marker syntax survives underscore mode.
  formatPromptTextForSave = function formatPromptTextForSaveBundles(promptText) {
    const bundled = wrapDependencyBundlesForSave(promptText);
    const tags = parseTagText(bundled).map((tag) => {
      const members = extractBundleMembers(tag);
      if (!members) return formatSaveToken(tag);

      // Keep ##, and ,### untouched. Only format actual bundle members.
      const formattedMembers = members.map(formatSaveToken).filter(Boolean);
      return makeBundleToken(formattedMembers);
    }).filter(Boolean);

    if (userSettings.txtSaveFormat === "newline") {
      // A forced bundle stays on one physical line even in newline mode.
      return tags.join("\n") + (tags.length ? "\n" : "");
    }
    return tags.length ? tags.join(", ") + ", " : "";
  };

  // On reload only the first tag in each bundle is semantically restored.
  // Helper/dependency members never reach dictionary/custom-tag reconstruction.
  const previousStateFromTags = stateFromTags;
  function recoverBackgroundMain(members){
    const decode=raw=>window.__tagWeights?.decode?.(raw)||{tag:raw,explicit:false,weight:1};
    const first=decode(members[0]);if(normalizeTag(first.tag).startsWith('background-'))return members[0];
    const actual=new Set(members.map(raw=>normalizeTag(decode(raw).tag))),matches=[];
    const group=TAG_GROUPS.find(g=>g.id===(TAG_DICTIONARY.structure==='category-subcategory-tag'?'special':'scene_background'));
    if(group)forEachGroupTagItem(group,item=>{
      if(!item?.tag||!normalizeTag(item.tag).startsWith('background-')||normalizeTag(item.promptTag)!==normalizeTag(first.tag))return;
      const expected=new Set([item.promptTag,...item.forcedDependencies||[]].map(normalizeTag));
      if(expected.size===actual.size&&[...expected].every(tag=>actual.has(tag)))matches.push(item.tag);
    });
    if(matches.length!==1)return members[0];
    return first.explicit?`(${matches[0]}:${first.weight})`:matches[0];
  }
  function logicalTagsFromBundles(tags) {
    const mainOnly = [];
    (tags || []).forEach((raw) => {
      // Accept both parser tokens and mixed comma/newline strings from callers.
      parseTagText(raw).forEach((token) => {
        const members = extractBundleMembers(token);
        const main = members ? recoverBackgroundMain(members) : token;
        if (main) mainOnly.push(resolvePromptAliasToUiTag(main));
      });
    });
    return mainOnly;
  }
  stateFromTags = function stateFromTagsBundles(tags) {
    return previousStateFromTags.call(this, logicalTagsFromBundles(tags));
  };

  function stripBundleMarkers(text) {
    return String(text || "")
      // Remove the full closing delimiter first: its trailing ## followed by
      // a comma must never be mistaken for the opening ##, delimiter.
      .replace(/\s*,\s*###(?!#)/g, "")
      .replace(/(?<!#)##\s*,\s*/g, "")
      .replace(/(?:,\s*){2,}/g, ", ")
      .trim();
  }

  // ComfyUI/workflow commands receive the actual prompt only, never metadata delimiters.
  const previousGetWorkflowPromptText = getWorkflowPromptText;
  getWorkflowPromptText = function getWorkflowPromptTextBundles() {
    return stripBundleMarkers(previousGetWorkflowPromptText.call(this));
  };

  function validateForcedBundleRoundTrip() {
    const cases = [
      ["x-cross \\(bdsm\\)", "arms up", "standing"],
      [">:\\(", "closed eyes"],
      [">:\\)", "closed eyes"],
      ["(tied to stake:1.3)", "A human is tied to a pillar that extends from the floor to the ceiling."],
      [
        "through ground",
        "kankaku shadan",
        "straight-on",
        "the ground divides the composition horizontally into upper and lower sections, with the lower section representing the underground and the upper section representing the surface. The surface depicts a person’s face and arms, while the underground depicts the person’s lower body; together, they form a single continuous body.",
        "tentacle pit"
      ]
    ];

    return cases.map((members) => {
      const saved = makeBundleToken(members);
      const parsed = parseTagText(saved);
      const recovered = parsed.length === 1 ? extractBundleMembers(parsed[0]) : null;
      return {
        ok: !!recovered && recovered[0] === members[0],
        saved,
        parsedTokenCount: parsed.length,
        restoredMain: recovered?.[0] || ""
      };
    });
  }

  // Rebuild once so the current selection also gets age-style forced bundles.
  renderPrompt();

  window.__taggerBundle = Object.freeze({
    parse: parseTagText,
    members: extractBundleMembers,
    logicalTags: logicalTagsFromBundles,
    make: makeBundleToken,
    promoteForced: promoteForcedDependencyBundles,
    stripForGeneration: stripBundleMarkers,
    wrapForSave: wrapDependencyBundlesForSave,
    validateRoundTrip: validateForcedBundleRoundTrip
  });
})();
