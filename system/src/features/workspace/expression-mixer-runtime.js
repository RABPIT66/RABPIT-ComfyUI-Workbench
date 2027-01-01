(function () {
  "use strict";
  if (!window.__taggerCoreReady) return;

  const STORAGE_KEY = "workbench.expressionMixer.v6";
  const ASSET_CACHE_VER = "v28";
  const NORMAL_NONE = "__none__";

  // 9 Categorized Mood Groups (No - / 중 / + tier collapsing!) (#1)
  const MOOD_CATEGORIES = [
    { id: "pleasure", title: "쾌락류 분위기" },
    { id: "shyness", title: "부끄러움류 분위기" },
    { id: "fatigue", title: "졸림/탈진류" },
    { id: "fear", title: "놀람/공포류" },
    { id: "teasing", title: "유혹/장난" },
    { id: "joy", title: "즐거움/행복함" },
    { id: "sadness", title: "슬픔/침울함" },
    { id: "neutral", title: "무표정/무신경" },
    { id: "anger", title: "짜증/분노" },
  ];
  const MOOD_CATEGORY_TITLE = new Map(MOOD_CATEGORIES.map((c) => [c.id, c.title]));

  const AUTO_EFFECT_GROUPS = ["blush", "sweat", "breath", "tremble", "tears", "saliva"];
  const EXCLUSIVE_EFFECT_GROUPS = new Set(["blush", "sweat", "breath", "tremble", "tears", "saliva", "eye_fx"]);
  const MANUAL_ONLY_EFFECTS = new Set([
    "sweatdrop",
    "light blush",
    "blush stickers",
    "ear blush",
    "body blush",
    "saliva trail",
    "puff of air",
  ]);
  const FULL_BLUSH_MOODS = new Set(["flustered", "fucked silly"]);

  const BROW_TYPES = [
    { id: "neutral", label: "기본", tag: null },
    { id: "happy", label: "올림", tag: null },
    { id: "sad", label: "팔자", tag: null },
    { id: "angry", label: "찌푸림", tag: "furrowed brow" },
    { id: "surprised", label: "놀람", tag: "raised eyebrows" },
    { id: "flat", label: "일자", tag: null },
  ];
  const BROW_MAP = new Map(BROW_TYPES.map((b) => [b.id, b]));
  const BROW_TAG_TO_ID = new Map([
    ["furrowed brow", "angry"],
    ["v-shaped eyebrows", "angry"],
    ["raised eyebrows", "surprised"],
    ["raised eyebrow", "surprised"],
  ]);

  // 4 Vertically Stacked Compact Sliders (#3)
  const FX_SLIDERS = [
    {
      key: "blush",
      label: "홍조",
      options: [
        { tag: null, label: "없음" },
        { tag: "blush", label: "홍조" },
        { tag: "nose blush", label: "코" },
        { tag: "ear blush", label: "귀" },
        { tag: "full-face blush", label: "전체" },
      ],
    },
    {
      key: "tears",
      label: "눈물",
      options: [
        { tag: null, label: "없음" },
        { tag: "tearing up", label: "고임" },
        { tag: "streaming tears", label: "흐름" },
      ],
    },
    {
      key: "sweat",
      label: "땀",
      options: [
        { tag: null, label: "없음" },
        { tag: "sweatdrop", label: "방울" },
        { tag: "sweat", label: "땀" },
        { tag: "very sweaty", label: "범벅" },
      ],
    },
    {
      key: "tremble",
      label: "떨림",
      options: [
        { tag: null, label: "없음" },
        { tag: "trembling", label: "떨림" },
        { tag: "twitching", label: "경련" },
      ],
    },
  ];

  const AUX_EYE_FX = [
    { tag: "empty eyes", label: "죽은 눈", requiresOpenEyes: true },
    { tag: "@ @", label: "뱅글 눈", requiresOpenEyes: true },
    { tag: "heart-shaped pupils", label: "하트눈", requiresOpenEyes: true },
    { tag: "constricted pupils", label: "축소 동공", requiresOpenEyes: true },
  ];
  const AUX_EXTRA = [
    { tag: "heavy breathing", label: "거친 숨" },
    { tag: "saliva", label: "침" },
    { tag: "drooling", label: "군침" },
    { tag: "shaded face", label: "음영" },
  ];
  const AUX_SYMBOLS = [
    { tag: "spoken heart", label: "♥" },
    { tag: "spoken anger vein", label: "💢" },
    { tag: "spoken ellipsis", label: "…" },
    { tag: "zzz", label: "Zzz" },
    { tag: "question mark", label: "?" },
    { tag: "exclamation mark", label: "!" },
    { tag: "puff of air", label: "💨" },
  ];

  const REMOVED_EYES = new Set(["uneven eyes"]);
  const GENERIC_MOUTHS = new Set(["open mouth", "closed mouth"]);
  const GENERIC_EYE_FALLBACKS = new Set(["closed eyes"]);
  const GENERIC_MOUTH_FALLBACKS = new Set(["open mouth", "closed mouth"]);
  const PAIR_EXCLUDED_MOUTHS = new Set(["smug"]);
  const POSITIVE_MOODS = new Set(["smile", "happy", "excited", "naughty face", "seductive smile"]);
  const NEGATIVE_MOUTH_FOR_POSITIVE = new Set(["screaming", ">:(", ":<", "clenched teeth", "wavy mouth"]);
  const NEGATIVE_EYE_FOR_POSITIVE = new Set(["rolling eyes", "wince"]);
  const POSITIVE_MOUTH_FOR_NEGATIVE = new Set([":d", "grin", ">:)", "smug"]);
  const NEGATIVE_MOODS = new Set(["crying", "sad", "scared", "angry", "pout", "frown", "annoyed", "nervous"]);
  const SAD_MOODS = new Set(["crying", "sad"]);
  const SAD_CONFLICT_EYES = new Set(["^ ^", "one eye closed"]);
  const SAD_CONFLICT_MOUTHS = new Set(["tongue out"]);
  const SHY_MOODS = new Set(["shy", "embarrassed", "flustered"]);
  const SHY_CONFLICT_EYES = new Set(["jitome"]);
  const PLEASURE_MOODS = new Set(["torogao", "fucked silly"]);
  const REMOVED_MOODS = new Set(["ahegao", "blank stare"]);
  const PLEASURE_CONFLICT_EYES = new Set(["jitome"]);
  const PLEASURE_CONFLICT_MOUTHS = new Set(["dot mouth", ":<", ">:("]);
  const NEUTRAL_MOODS = new Set(["expressionless"]);
  const MOUTH_CONFLICTS_WITH_NEUTRAL = new Set(["screaming", ":d", "grin", "tongue out", ">:)"]);
  const CLOSED_EYE_TAGS = new Set(["> <", "^ ^", "closed eyes", "u u", "= ="]);
  const EYE_FX_TAGS = new Set(["heart-shaped pupils", "constricted pupils", "empty eyes", "@ @"]);
  const MOUTH_BLOCKING_CONTEXTS = new Set([
    // 개그류
    "gag", "ball gag", "bit gag", "cloth gag", "ring gag", "tape gag", "wiffle gag",
    // 구강/접촉류
    "irrumatio", "deepthroat", "fellatio", "reverse fellatio", "cunnilingus", "standing cunnilingus", "anilingus",
    "kiss", "french kiss", "licking penis", "tentacle in mouth", "cum in mouth",
    // 가리기
    "covering own mouth", "covering face",
  ]);
  const MOUTH_CONFLICTS_WITH_OCCLUSION = new Set([
    "closed mouth", "biting own lip", "dot mouth", "smug", ":3", ">:(", ":<", ">:)",
  ]);
  const EYES_CONFLICTS_WITH_SLEEPING = new Set([
    "wide-eyed", "rolling eyes", "jitome", "one eye closed",
  ]);
  // Bare single-character defaults don't force a mood alone; multi-character / relations / poses / acts DO!
  const BARE_DEFAULT_SEED_RE = /^(?:1girl|solo)$/;
  // Priority seed groups for Lift auto-estimation: ONLY 인물, 자세, 체위/행위 (#1)
  const SCENE_SEED_GROUPS = new Set([
    "character",
    "character_relations",
    "character_count",
    "character_age",
    "people",
    "pose_simple",
    "angle_meta",
    "basic",
    "arm_pose",
    "leg_pose",
    "limbs",
    "interaction",
  ]);
  const INTERACTION_SEED_GROUPS = new Set(["interaction"]);
  const PEOPLE_SEED_GROUPS = new Set(["character", "character_relations", "character_count", "character_age", "people"]);
  const LOW_BLUSH_MOODS = new Set(["expressionless", "angry", "annoyed", "sleeping"]);

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { autoEffects: true, defaultBlush: true, autoExprEnabled: false };
      const p = JSON.parse(raw);
      return {
        autoEffects: p.autoEffects !== false,
        defaultBlush: p.defaultBlush !== false,
        autoExprEnabled: !!p.autoExprEnabled,
      };
    } catch (_) {
      return { autoEffects: true, defaultBlush: true, autoExprEnabled: false };
    }
  }
  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function normTag(tag) {
    if (typeof normalizeTag === "function") return normalizeTag(tag);
    return String(tag || "").trim().toLowerCase().replace(/_/g, " ").replace(/\s+/g, " ");
  }

  function isTranslateOn() {
    const el = document.getElementById("tagTranslateToggle");
    if (el) return !!el.checked;
    return typeof userSettings !== "undefined" ? userSettings.translateTags !== false : true;
  }

  function getSelectedRawTagMap() {
    const map = new Map();
    const pushRaw = (rawVal) => {
      const raw = String(rawVal || "").trim();
      if (!raw) return;
      const decoded = window.__tagWeights?.decode?.(raw)?.tag || raw;
      const n = normTag(decoded);
      if (n && !map.has(n)) map.set(n, raw);
    };
    try {
      (getSelectedAssemblyItems?.() || []).forEach((item) => pushRaw(item?.raw));
    } catch (_) {}
    try {
      if (typeof currentAutoPromptItems !== "undefined" && Array.isArray(currentAutoPromptItems)) {
        currentAutoPromptItems.forEach((item) => pushRaw(item?.raw));
      }
    } catch (_) {}
    return map;
  }

  // =========================================================================
  // 1. Statistical Engine + Rigorous Hybrid Lift Auto-Expression Estimator (#5)
  // =========================================================================
  class ExpressionStatsEngine {
    constructor(data) {
      this.data = data;
      this.tags = data.tags || [];
      this.n = this.tags.length;
      this.totalRows = Math.max(1, Number(data.totalRows) || 1);
      this.counts = data.counts || [];
      this.upper = data.jointUpper || [];
      this.labels = data.labels || {};
      this.moodFamilies = (data.moodFamilies || []).map((fam) => ({
        ...fam,
        tiers: (fam.tiers || []).filter((tier) => !REMOVED_MOODS.has(normTag(tier.tag))),
      }));
      this.slots = data.slots || {};

      this.index = new Map();
      this.tags.forEach((t, i) => this.index.set(normTag(t), i));

      this.moodSet = new Set();
      this.moodList = [];
      this.moodFamilyByTag = new Map();
      this.moodFamilies.forEach((fam) => {
        (fam.tiers || []).forEach((tier, ti) => {
          const n = normTag(tier.tag);
          this.moodSet.add(n);
          this.moodList.push(n);
          this.moodFamilyByTag.set(n, { family: fam, tier, tierIndex: ti });
        });
      });

      this.eyeList = (this.slots.eyes || []).map(normTag).filter((e) => !REMOVED_EYES.has(e));
      this.mouthList = (this.slots.mouth || []).map(normTag);
      this.contextList = (this.slots.context || []).map(normTag);
      this.effectGroups = {};
      this.effectGroupByTag = new Map();
      this.allEffectTags = new Set();
      Object.entries(this.slots.effects || {}).forEach(([gKey, list]) => {
        if (gKey === "mouth_fx") return;
        let normed = (list || []).map(normTag).filter((t) => t !== "crying with eyes open" && t !== "fang" && t !== "tears");
        if (gKey === "breath") normed = normed.filter((t) => t !== "puff of air");
        if (gKey === "sweat") {
          if (!normed.includes("sweatdrop")) normed.unshift("sweatdrop");
        }
        if (gKey === "blush") {
          normed = normed.filter((t) => t !== "light blush");
          if (!normed.includes("ear blush")) normed.push("ear blush");
        }
        if (gKey === "symbols" || gKey === "symbol") {
          normed = normed.filter((t) => t !== "sweatdrop");
          if (!normed.includes("puff of air")) normed.push("puff of air");
        }
        this.effectGroups[gKey] = normed;
        normed.forEach((t) => {
          this.effectGroupByTag.set(t, gKey);
          this.allEffectTags.add(t);
        });
      });
      for (const symTag of ["puff of air"]) {
        if (!this.effectGroupByTag.has(symTag)) {
          const symKey = this.effectGroups.symbol ? "symbol" : "symbols";
          this.effectGroups[symKey] = this.effectGroups[symKey] || [];
          if (!this.effectGroups[symKey].includes(symTag)) this.effectGroups[symKey].push(symTag);
          this.effectGroupByTag.set(symTag, symKey);
          this.allEffectTags.add(symTag);
        }
      }
      this.eyeSet = new Set(this.eyeList);
      this.mouthSet = new Set(this.mouthList);
      this.contextSet = new Set(this.contextList);
      this._wbMoodStats = null;
      this._wbMoodStatsSource = null;
      this._esMoodStats = this._buildEsMoodStats();
    }

    _buildEsMoodStats() {
      const map = new Map();
      for (const moodTag of this.moodList) {
        const vals = [];
        for (const ctx of this.contextList) {
          if (this.joint(ctx, moodTag) >= 10) {
            vals.push(this.log2Lift(ctx, moodTag, 15));
          }
        }
        if (vals.length >= 3) {
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const variance = vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length;
          map.set(moodTag, { mean, std: Math.max(0.45, Math.sqrt(variance)) });
        }
      }
      return map;
    }

    _ensureWbMoodStats() {
      if (typeof recommendationSeedMap === "undefined" || !(recommendationSeedMap instanceof Map) || !recommendationSeedMap.size) {
        return null;
      }
      if (this._wbMoodStats && this._wbMoodStatsSource === recommendationSeedMap) {
        return this._wbMoodStats;
      }
      const hasCandMap = typeof recommendationCandidateMap !== "undefined" && recommendationCandidateMap instanceof Map;
      const hasRelFn = typeof getCandidateRelation === "function";
      const hasNumFn = typeof getRecommendationPairNumber === "function";
      if (!hasRelFn || !hasNumFn) return null;

      const buckets = new Map();
      for (const moodTag of this.moodList) buckets.set(moodTag, []);

      recommendationSeedMap.forEach((seedEntry, seedNorm) => {
        if (!seedEntry?.record || this.moodSet.has(seedNorm)) return;
        for (const moodTag of this.moodList) {
          const candRecord = hasCandMap ? recommendationCandidateMap.get(moodTag)?.record || null : null;
          const rel = getCandidateRelation(seedEntry.record, moodTag, candRecord);
          if (!rel) continue;
          const jc = getRecommendationPairNumber(rel, "joint_count", 0);
          if (jc < 10) continue;
          const rawLL = getRecommendationPairNumber(rel, "log_lift", Number.NaN);
          const rawL = getRecommendationPairNumber(rel, "lift", 0);
          const ll = Number.isFinite(rawLL) ? rawLL : (rawL > 0 ? Math.log2(rawL) : Number.NaN);
          if (Number.isFinite(ll)) {
            buckets.get(moodTag).push(Math.max(-3.0, Math.min(6.0, ll)));
          }
        }
      });

      const stats = new Map();
      buckets.forEach((vals, moodTag) => {
        if (vals.length >= 5) {
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const variance = vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length;
          stats.set(moodTag, { mean, std: Math.max(0.4, Math.sqrt(variance)) });
        }
      });
      this._wbMoodStats = stats;
      this._wbMoodStatsSource = recommendationSeedMap;
      return stats;
    }

    isExpressionTag(tag) {
      const n = normTag(tag);
      if (!n) return false;
      if (this.moodSet.has(n) || this.eyeSet.has(n) || this.mouthSet.has(n) || this.allEffectTags.has(n) || BROW_TAG_TO_ID.has(n)) {
        return true;
      }
      try {
        const gid = typeof getGroupIdForTag === "function" ? getGroupIdForTag(tag) : "";
        if (gid === "expression_meta" || gid === "expression_view") return true;
      } catch (_) {}
      return false;
    }

    idx(tag) {
      const i = this.index.get(normTag(tag));
      return i === undefined ? -1 : i;
    }
    count(tag) {
      const i = this.idx(tag);
      return i < 0 ? 0 : Number(this.counts[i] || 0);
    }
    prob(tag) {
      return this.count(tag) / this.totalRows;
    }
    joint(a, b) {
      let i = this.idx(a);
      let j = this.idx(b);
      if (i < 0 || j < 0) return 0;
      if (i > j) {
        const t = i;
        i = j;
        j = t;
      }
      return Number(this.upper[i * this.n - Math.floor((i * (i - 1)) / 2) + (j - i)] || 0);
    }
    condProb(seed, target) {
      const c = this.count(seed);
      return c > 0 ? this.joint(seed, target) / c : 0;
    }
    lift(a, b, minJoint = 8) {
      const ca = this.count(a);
      const cb = this.count(b);
      if (ca <= 0 || cb <= 0) return 0;
      const jc = this.joint(a, b);
      if (jc <= 0) return 0;
      const raw = (jc * this.totalRows) / (ca * cb);
      return jc < minJoint ? 1.0 + (raw - 1.0) * (jc / minJoint) : raw;
    }
    log2Lift(a, b, minJoint = 8) {
      const l = this.lift(a, b, minJoint);
      return l <= 0 ? -3.0 : Math.max(-3.0, Math.min(6.0, Math.log2(l)));
    }
    korOf(tag) {
      return this.labels[normTag(tag)] || normTag(tag);
    }

    /**
     * Rigorous Hybrid Lift Estimation from 인물 / 자세·앵글 / 체위 / 성행위·성기 / 구속 (#5)
     */
    estimateMoodFromTags(selectedMap) {
      const wbAllSeeds = typeof getSelectedSeedEntries === "function" ? getSelectedSeedEntries() : [];
      // Use the full workbench seed set (including bondage, tentacles, interaction, pose, people, etc.),
      // excluding only expression tags themselves so moods never self-reinforce.
      const sceneSeeds = wbAllSeeds.filter((s) => {
        const n = normTag(s?.tag);
        return !!n && !this.isExpressionTag(n);
      });
      const informativeSeeds = sceneSeeds.filter((s) => !BARE_DEFAULT_SEED_RE.test(normTag(s.tag)));
      const ctxTags = [];
      selectedMap.forEach((_, n) => {
        if (this.contextSet.has(n) && !this.isExpressionTag(n)) ctxTags.push(n);
      });

      if (!informativeSeeds.length && !ctxTags.length) {
        return { best: null, byTag: new Map(), ranked: [], informativeCount: 0, sceneSeeds: [] };
      }

      const hasWbCompute = typeof computeCandidateEstimate === "function";
      const wbStats = hasWbCompute ? this._ensureWbMoodStats() : null;
      const scored = [];

      for (const moodTag of this.moodList) {
        let wbScore = null;
        let wbLift = 1.0;

        if (hasWbCompute && informativeSeeds.length) {
          const est = computeCandidateEstimate(moodTag, sceneSeeds);
          if (est && est.used > 0 && Number.isFinite(est.combinedLift) && est.combinedLift > 0) {
            const damp = Math.min(1.0, (Number(est.jointSum) || 0) / 30);
            const logL = Number.isFinite(est.averageLogLift) ? est.averageLogLift : Math.log2(est.combinedLift);
            const stat = wbStats?.get(moodTag);
            let z = stat ? damp * ((logL - stat.mean) / stat.std) : damp * logL;
            if (est.combinedLift < 1.0) z = Math.min(z, logL - 1.0);
            wbScore = z;
            wbLift = est.combinedLift;
          }
        }

        let esScore = null;
        let esLift = 1.0;
        if (ctxTags.length) {
          let llSum = 0;
          let hits = 0;
          for (const ctx of ctxTags) {
            const jc = this.joint(ctx, moodTag);
            if (jc >= 10) hits++;
            llSum += this.log2Lift(ctx, moodTag, 15);
          }
          if (hits > 0) {
            const avgLL = llSum / Math.pow(ctxTags.length, 0.8);
            esLift = Math.pow(2, avgLL);
            const stat = this._esMoodStats?.get(moodTag);
            let z = stat ? ((avgLL - stat.mean) / stat.std) : avgLL;
            if (esLift < 1.0) z = Math.min(z, avgLL - 1.0);
            esScore = z;
          }
        }

        if (wbScore === null && esScore === null) continue;
        let finalScore;
        let displayLift;
        if (wbScore !== null && esScore !== null) {
          finalScore = 0.80 * wbScore + 0.20 * esScore;
          displayLift = Math.pow(wbLift, 0.80) * Math.pow(esLift, 0.20);
        } else if (wbScore !== null) {
          finalScore = wbScore;
          displayLift = wbLift;
        } else {
          finalScore = esScore;
          displayLift = esLift;
        }

        const Z_BASE_OFFSET = 0.70;
        const adjustedScore = finalScore + Z_BASE_OFFSET;
        const meta = this.moodFamilyByTag.get(moodTag);
        const stdLift = Math.pow(2, adjustedScore);
        scored.push({
          tag: moodTag,
          familyId: meta?.family?.id || "",
          score: adjustedScore,
          zScore: finalScore,
          lift: stdLift,
          rawLift: displayLift,
        });
      }

      scored.sort((a, b) => b.score - a.score);
      const byTag = new Map(scored.map((s) => [s.tag, s]));
      const top = scored.find((s) => s.rawLift >= 1.05) || scored[0] || null;
      const confidentBest = top && (top.score >= 0.0 || top.rawLift >= 1.05) ? top : null;

      return {
        best: confidentBest,
        byTag,
        ranked: scored,
        informativeCount: informativeSeeds.length + ctxTags.length,
        sceneSeeds,
      };
    }

    isMouthOccluded(contextTags) {
      return (contextTags || []).some((c) => MOUTH_BLOCKING_CONTEXTS.has(normTag(c)));
    }
    isMouthBlocked(mouthTag, contextTags, moodTag = null) {
      if (this.isMouthOccluded(contextTags)) return true;
      if (moodTag && POSITIVE_MOODS.has(moodTag) && NEGATIVE_MOUTH_FOR_POSITIVE.has(mouthTag)) return true;
      if (moodTag && NEGATIVE_MOODS.has(moodTag) && POSITIVE_MOUTH_FOR_NEGATIVE.has(mouthTag)) return true;
      if (moodTag && SAD_MOODS.has(moodTag) && SAD_CONFLICT_MOUTHS.has(mouthTag)) return true;
      if (moodTag && PLEASURE_MOODS.has(moodTag) && PLEASURE_CONFLICT_MOUTHS.has(mouthTag)) return true;
      if (moodTag && NEUTRAL_MOODS.has(moodTag) && MOUTH_CONFLICTS_WITH_NEUTRAL.has(mouthTag)) return true;
      return false;
    }
    isEyeBlocked(eyeTag, moodTag) {
      if (moodTag === "sleeping" && !CLOSED_EYE_TAGS.has(eyeTag)) return true;
      if (moodTag && POSITIVE_MOODS.has(moodTag) && NEGATIVE_EYE_FOR_POSITIVE.has(eyeTag)) return true;
      if (moodTag && SAD_MOODS.has(moodTag) && SAD_CONFLICT_EYES.has(eyeTag)) return true;
      if (moodTag && SHY_MOODS.has(moodTag) && SHY_CONFLICT_EYES.has(eyeTag)) return true;
      if (moodTag && PLEASURE_MOODS.has(moodTag) && PLEASURE_CONFLICT_EYES.has(eyeTag)) return true;
      return false;
    }

    rankEyes(mood, mouth, contextTags) {
      const seeds = [];
      if (mood) seeds.push({ tag: mood, w: 1.0 });
      if (mouth && mouth !== NORMAL_NONE) seeds.push({ tag: mouth, w: 0.55 });
      contextTags.forEach((c) => seeds.push({ tag: c, w: 0.35 }));
      return this.eyeList
        .map((eye) => {
          const blocked = this.isEyeBlocked(eye, mood);
          if (!seeds.length) return { tag: eye, score: Math.log10(Math.max(10, this.count(eye))), blocked };
          let sum = 0;
          let wSum = 0;
          seeds.forEach((s) => {
            if (s.tag === eye) return;
            sum += s.w * this.log2Lift(s.tag, eye, 10);
            wSum += s.w;
          });
          const avgLog2 = wSum > 0 ? sum / Math.pow(wSum, 0.8) : 0;
          const jcMood = mood ? this.joint(mood, eye) : this.count(eye);
          const cpMood = mood ? this.condProb(mood, eye) : 0.05;
          const score = blocked ? -99 : avgLog2 + 0.3 * Math.log2(cpMood * 100 + 1) + (jcMood < 12 ? -0.6 : 0);
          return { tag: eye, score, blocked };
        })
        .sort((a, b) => b.score - a.score);
    }

    rankMouths(mood, eye, contextTags) {
      const seeds = [];
      if (mood) seeds.push({ tag: mood, w: 1.0 });
      if (eye && eye !== NORMAL_NONE) seeds.push({ tag: eye, w: 0.55 });
      contextTags.forEach((c) => seeds.push({ tag: c, w: 0.35 }));
      return this.mouthList
        .map((mouth) => {
          const blocked = this.isMouthBlocked(mouth, contextTags, mood);
          if (!seeds.length) {
            return { tag: mouth, score: Math.log10(Math.max(10, this.count(mouth))) + (GENERIC_MOUTHS.has(mouth) ? -0.8 : 0), blocked };
          }
          let sum = 0;
          let wSum = 0;
          seeds.forEach((s) => {
            if (s.tag === mouth) return;
            sum += s.w * this.log2Lift(s.tag, mouth, 10);
            wSum += s.w;
          });
          const avgLog2 = wSum > 0 ? sum / Math.pow(wSum, 0.8) : 0;
          const jcMood = mood ? this.joint(mood, mouth) : this.count(mouth);
          const cpMood = mood ? this.condProb(mood, mouth) : 0.05;
          const genericPenalty = 0;
          const score = blocked ? -99 : avgLog2 + 0.32 * Math.log2(cpMood * 100 + 1) + genericPenalty + (jcMood < 12 ? -0.6 : 0);
          return { tag: mouth, score, blocked };
        })
        .sort((a, b) => b.score - a.score);
    }

    getRecommendedPairList(mood, contextTags, sceneSeeds = [], limit = 12) {
      const candidates = [];
      const effMood = mood || "smile";
      const minPairSupport = Math.min(20, Math.max(6, Math.floor(this.count(effMood) * 0.002)));
      const hasWbCompute = typeof computeCandidateEstimate === "function" && sceneSeeds.length > 0;

      const wbEyeBonus = new Map();
      const wbMouthBonus = new Map();
      if (hasWbCompute) {
        for (const eye of this.eyeList) {
          const est = computeCandidateEstimate(eye, sceneSeeds);
          if (est && est.used > 0 && Number.isFinite(est.averageLogLift)) {
            wbEyeBonus.set(eye, Math.max(-1.2, Math.min(1.6, est.averageLogLift * 0.35)));
          }
        }
        for (const mouth of this.mouthList) {
          const est = computeCandidateEstimate(mouth, sceneSeeds);
          if (est && est.used > 0 && Number.isFinite(est.averageLogLift)) {
            wbMouthBonus.set(mouth, Math.max(-1.2, Math.min(1.6, est.averageLogLift * 0.35)));
          }
        }
      }

      const mouthOccluded = this.isMouthOccluded(contextTags);
      const eyeCandidates = [NORMAL_NONE, ...this.eyeList];
      if (mouthOccluded) {
        // When mouth is physically occupied (ball gag, irrumatio, fellatio, kiss, etc.),
        // recommend eye-only pairs with NORMAL_NONE mouth so no conflicting mouth tag is emitted.
        for (const eye of eyeCandidates) {
          const isBaseEye = eye === NORMAL_NONE;
          if (isBaseEye && effMood === "sleeping") continue;
          if (!isBaseEye && this.isEyeBlocked(eye, effMood)) continue;
          let score;
          if (isBaseEye) {
            score = PLEASURE_MOODS.has(effMood) ? 1.45 : 2.45;
          } else {
            const lME = this.lift(effMood, eye, 15);
            const cpME = this.condProb(effMood, eye);
            score = Math.log2(Math.max(0.25, lME)) + 0.35 * Math.log2(cpME * 100 + 1) + (wbEyeBonus.get(eye) || 0);
          }
          candidates.push({ eye, mouth: NORMAL_NONE, score });
        }
        candidates.sort((a, b) => b.score - a.score);
        return candidates.slice(0, limit);
      }
      for (const eye of eyeCandidates) {
        const isBaseEye = eye === NORMAL_NONE;
        if (isBaseEye && effMood === "sleeping") continue;
        if (!isBaseEye && this.isEyeBlocked(eye, effMood)) continue;
        let logME;
        if (isBaseEye) {
          // Base open eyes (no eye tag): core default for most moods
          logME = PLEASURE_MOODS.has(effMood) ? 1.45 : 2.45;
        } else {
          const lME = this.lift(effMood, eye, 15);
          const jME = this.joint(effMood, eye);
          const cpME = this.condProb(effMood, eye);
          if (mood && (lME < 1.05 || jME < minPairSupport)) continue;
          logME = Math.log2(Math.max(0.25, lME)) + 0.35 * Math.log2(cpME * 100 + 1) + (wbEyeBonus.get(eye) || 0);
        }

        for (const mouth of this.mouthList) {
          if (PAIR_EXCLUDED_MOUTHS.has(mouth)) continue;
          if (this.isMouthBlocked(mouth, contextTags, mood)) continue;
          const lMM = this.lift(effMood, mouth, 15);
          const jMM = this.joint(effMood, mouth);
          const cpMM = this.condProb(effMood, mouth);
          const isBasicMouth = GENERIC_MOUTHS.has(mouth);
          if (mood && !isBasicMouth && (lMM < 1.05 || jMM < minPairSupport)) continue;
          const lEM = isBaseEye ? 1.0 : this.lift(eye, mouth, 10);
          if (!isBaseEye && lEM < 0.65) continue;

          let ctxBonus = 0;
          if (contextTags.length) {
            let cs = 0;
            contextTags.forEach((c) => {
              cs += isBaseEye ? this.log2Lift(c, mouth, 10) : 0.5 * (this.log2Lift(c, eye, 10) + this.log2Lift(c, mouth, 10));
            });
            ctxBonus = (cs / contextTags.length) * 0.35;
          }
          const logMM = Math.log2(Math.max(0.35, lMM)) + 0.35 * Math.log2(cpMM * 100 + 1) + (wbMouthBonus.get(mouth) || 0) + (isBasicMouth ? 0.35 : 0);
          candidates.push({ eye, mouth, score: logME + logMM + (isBaseEye ? 0 : 0.45 * Math.log2(Math.max(0.4, lEM))) + ctxBonus });
        }
      }

      if (candidates.length < 8) {
        const seen = new Set(candidates.map((c) => `${c.eye}||${c.mouth}`));
        for (const eye of this.eyeList) {
          if (this.isEyeBlocked(eye, effMood)) continue;
          for (const mouth of this.mouthList) {
            if (PAIR_EXCLUDED_MOUTHS.has(mouth) || this.isMouthBlocked(mouth, contextTags, mood)) continue;
            const k = `${eye}||${mouth}`;
            if (seen.has(k)) continue;
            const score =
              Math.log2(Math.max(0.25, this.lift(effMood, eye, 5))) +
              Math.log2(Math.max(0.25, this.lift(effMood, mouth, 5))) +
              0.45 * Math.log2(Math.max(0.25, this.lift(eye, mouth, 5))) +
              (wbEyeBonus.get(eye) || 0) +
              (wbMouthBonus.get(mouth) || 0) -
              2.5;
            candidates.push({ eye, mouth, score });
            seen.add(k);
          }
        }
      }

      candidates.sort((a, b) => b.score - a.score);
      const out = [];
      const usedKeys = new Set();
      while (out.length < limit) {
        const roundEyes = new Set();
        const roundMouths = new Set();
        let added = 0;
        for (const c of candidates) {
          const pk = `${c.eye}||${c.mouth}`;
          if (usedKeys.has(pk) || roundEyes.has(c.eye) || roundMouths.has(c.mouth)) continue;
          out.push(c);
          usedKeys.add(pk);
          roundEyes.add(c.eye);
          roundMouths.add(c.mouth);
          added++;
          if (out.length >= limit || added >= 4) break;
        }
        if (!added) break;
      }
      return out;
    }

    predictAutoEffects(mood, eye, mouth, contextTags, options = {}) {
      const defaultBlush = options.defaultBlush !== false;
      const maxAuto = options.maxAuto || 3;
      const seeds = [];
      if (mood) seeds.push({ tag: mood, w: 1.0 });
      if (eye && eye !== NORMAL_NONE) seeds.push({ tag: eye, w: 0.7 });
      if (mouth && mouth !== NORMAL_NONE) seeds.push({ tag: mouth, w: 0.7 });
      contextTags.forEach((c) => seeds.push({ tag: c, w: 0.55 }));
      if (!seeds.length) return [];

      const pickedByGroup = [];
      const wNorm = Math.pow(seeds.reduce((acc, s) => acc + s.w, 0), 0.78);

      for (const gKey of AUTO_EFFECT_GROUPS) {
        const groupTags = this.effectGroups[gKey] || [];
        let best = null;
        for (const ef of groupTags) {
          if (MANUAL_ONLY_EFFECTS.has(ef)) continue;
          const baseP = this.prob(ef);
          if (baseP <= 0) continue;
          if (mood && this.condProb(mood, ef) < (baseP >= 0.05 ? 0.08 : 0.01)) continue;
          let llSum = 0;
          let supportHits = 0;
          for (const s of seeds) {
            if (s.tag === ef) continue;
            if (this.joint(s.tag, ef) >= 10) supportHits++;
            llSum += s.w * this.log2Lift(s.tag, ef, 15);
          }
          if (supportHits === 0) continue;
          const combLift = Math.pow(2, llSum / Math.max(0.8, wNorm));
          const estProb = Math.min(0.98, baseP * combLift);
          const passes =
            ef === "sweat"
              ? estProb >= 0.22 && combLift >= 1.65
              : ef === "full-face blush"
              ? combLift >= 2.2 && (mood ? FULL_BLUSH_MOODS.has(mood) : estProb >= 0.02)
              : baseP >= 0.05
              ? estProb >= 0.42 && combLift >= 1.3
              : combLift >= 4.5 && estProb >= 0.02;
          if (!passes) continue;
          const specificityBonus = ef === "full-face blush" && mood && FULL_BLUSH_MOODS.has(mood) ? 2.4 : 0;
          const rankScore = Math.log2(combLift) + 0.5 * Math.log2(Math.max(0.01, estProb * 10)) + specificityBonus;
          if (!best || rankScore > best.rankScore) {
            best = { tag: ef, group: gKey, lift: combLift, estProb, rankScore, isDefaultBlush: false };
          }
        }
        if (best) pickedByGroup.push(best);
      }

      pickedByGroup.sort((a, b) => b.rankScore - a.rankScore);
      const result = pickedByGroup.slice(0, maxAuto);
      if (defaultBlush && !result.some((r) => r.group === "blush") && (!mood || !LOW_BLUSH_MOODS.has(mood))) {
        const expected = this.predictExpectedBlush(mood, eye, mouth, contextTags);
        if (expected) {
          const blushLift = Math.max(1.0, mood ? this.lift(mood, expected, 10) : 1.0);
          result.unshift({
            tag: expected,
            group: "blush",
            lift: blushLift,
            estProb: Math.min(0.95, Math.max(0.05, this.prob(expected) * blushLift)),
            rankScore: 0,
            isDefaultBlush: true,
          });
        }
      }
      return result;
    }

    predictExpectedBlush(mood, eye, mouth, contextTags = []) {
      const m = mood ? normTag(mood) : null;
      if (m && LOW_BLUSH_MOODS.has(m)) return null;
      if (m && FULL_BLUSH_MOODS.has(m)) return "full-face blush";
      if (m && SHY_MOODS.has(m)) {
        const lFull = this.lift(m, "full-face blush", 15);
        if (lFull >= 3.2) return "full-face blush";
        const lEar = this.lift(m, "ear blush", 15);
        if (lEar >= 2.6) return "ear blush";
        return "nose blush";
      }
      if (m && PLEASURE_MOODS.has(m)) return "ear blush";
      const seeds = [];
      if (m) seeds.push({ tag: m, w: 1.0 });
      if (eye && eye !== NORMAL_NONE) seeds.push({ tag: normTag(eye), w: 0.6 });
      if (mouth && mouth !== NORMAL_NONE) seeds.push({ tag: normTag(mouth), w: 0.6 });
      (contextTags || []).forEach((c) => seeds.push({ tag: normTag(c), w: 0.45 }));
      if (!seeds.length) return null;
      let llBlush = 0, wSum = 0;
      for (const s of seeds) {
        llBlush += s.w * this.log2Lift(s.tag, "blush", 15);
        wSum += s.w;
      }
      const blushLift = Math.pow(2, llBlush / Math.max(0.8, Math.pow(wSum, 0.8)));
      if (blushLift >= 2.1) return "nose blush";
      if (blushLift >= 1.1) return "blush";
      return null;
    }
  }

  // =========================================================================
  // 2. Zero-Flicker Preloader & Persistent Canvas Layer Manager
  // =========================================================================
  function defaultEyeForMood(mood) {
    switch (mood) {
      case "torogao": return "half-closed eyes";
      case "fucked silly": return "rolling eyes";
      case "shy": return null;
      case "flustered": return "wide-eyed";
      case "embarrassed": return null;
      case "exhausted": return "one_third_closed";
      case "sleepy": return "half-closed eyes";
      case "sleeping": return "u u";
      case "nervous": case "surprised": case "scared": return "wide-eyed";
      case "naughty face": case "seductive smile": return "narrowed eyes";
      case "smile": return null;
      case "happy": return "^ ^";
      case "excited": return "wide-eyed";
      case "sad": return null;
      case "crying": return "closed eyes";
      case "expressionless": return null;
      case "pout": return "jitome";
      case "frown": return null;
      case "annoyed": return "jitome";
      case "angry": return null;
      default: return null;
    }
  }

  function defaultMouthForMood(mood) {
    switch (mood) {
      case "smile": return null;
      case "happy": case "excited": return ":d";
      case "naughty face": case "seductive smile": return ">:)";
      case "embarrassed": case "shy": case "flustered": return "wavy mouth";
      case "pout": return "pout";
      case "frown": return ">:(";
      case "annoyed": return "pout";
      case "angry": return "clenched teeth";
      case "surprised": return ":o";
      case "scared": case "nervous": return "wavy mouth";
      case "crying": case "sad": return "wavy mouth";
      case "torogao": case "fucked silly": return "parted lips";
      case "sleeping": case "sleepy": case "exhausted": return "parted lips";
      case "expressionless": return "closed mouth";
      default: return null;
    }
  }

  function defaultBrowForMood(mood, effEye) {
    switch (mood) {
      case "angry": case "annoyed": case "frown": case "pout": return "angry";
      case "surprised": return "surprised";
      case "crying": case "sad": case "shy": case "embarrassed": case "flustered":
      case "torogao": case "fucked silly": case "nervous": case "scared":
        return "sad";
      case "happy": case "excited": case "smile": case "naughty face": case "seductive smile":
        return "happy";
      case "sleepy": case "exhausted": case "sleeping": case "expressionless":
        return "flat";
      default: break;
    }
    if (effEye === "jitome" || effEye === "= =" || effEye === "half-closed eyes") return "flat";
    if (effEye === "wide-eyed" || effEye === "o o") return "surprised";
    if (effEye === "wince" || effEye === "rolling eyes") return "sad";
    if (effEye === "narrowed eyes") return "angry";
    if (effEye === "^ ^") return "happy";
    return "neutral";
  }

  function assetUrl(relPath) {
    if (!relPath) return "";
    const base = typeof resolveProjectAssetUrl === "function" ? resolveProjectAssetUrl(relPath) : "assets/" + relPath;
    return base + (base.includes("?") ? "&" : "?") + ASSET_CACHE_VER;
  }

  const decodedCache = new Map();
  function warmImage(url) {
    if (!url) return Promise.resolve();
    const cached = decodedCache.get(url);
    if (cached) return cached.promise;
    const im = new Image();
    im.decoding = "async";
    const promise = new Promise((resolve) => {
      im.onload = () => {
        if (typeof im.decode === "function") im.decode().then(resolve, resolve);
        else resolve();
      };
      im.onerror = resolve;
      im.src = url;
    });
    decodedCache.set(url, { img: im, promise, ready: false });
    promise.then(() => {
      const rec = decodedCache.get(url);
      if (rec) rec.ready = true;
    });
    return promise;
  }

  let preloadedManifest = false;
  function preloadAllCoreAssets(manifest) {
    if (preloadedManifest || !manifest) return;
    preloadedManifest = true;
    const urls = [];
    Object.values(manifest.eyeStates || {}).forEach((b) => { if (b.plain) urls.push(assetUrl(b.plain)); });
    Object.values(manifest.mouthLayers || {}).forEach((r) => urls.push(assetUrl(r)));
    Object.values(manifest.browLayers || {}).forEach((r) => urls.push(assetUrl(r)));
    Object.values(manifest.fx || {}).forEach((r) => urls.push(assetUrl(r)));
    urls.forEach(warmImage);
    setTimeout(() => {
      Object.values(manifest.eyeStates || {}).forEach((b) => {
        Object.entries(b).forEach(([k, r]) => {
          if (k !== "plain" && k !== "tearing_up_sweat" && k !== "streaming_tears_sweat" && r) warmImage(assetUrl(r));
        });
      });
    }, 600);
  }

  function resolveEyeStateVariant(activeEffects, mood, effEye) {
    const has = (t) => (activeEffects ? activeEffects.has(t) : false);
    const eyesClosed = !!(effEye && CLOSED_EYE_TAGS.has(effEye));
    if (!eyesClosed) {
      if (has("@ @")) return "spiral_eyes";
      if (has("heart-shaped pupils")) return "heart_pupils";
      if (has("constricted pupils")) return "constricted_pupils";
      if (has("empty eyes")) return "empty_eyes";
    }
    return "plain";
  }

  function resolveTearAlphaRel(manifest, eyeKey, activeEffects) {
    if (!manifest || !activeEffects) return "";
    const bucket = manifest.eyeStates?.[eyeKey] || manifest.eyeStates?.["__default__"] || {};
    const defBucket = manifest.eyeStates?.["__default__"] || {};
    if (activeEffects.has("streaming tears")) {
      return bucket.streaming_tears_alpha || defBucket.streaming_tears_alpha || manifest.fx?.streaming_tears || "";
    }
    if (activeEffects.has("tearing up")) {
      return bucket.tearing_up_alpha || defBucket.tearing_up_alpha || manifest.fx?.tearing_up || "";
    }
    return "";
  }

  function buildComicSymbolInner(activeEffects) {
    let out = "";
    const has = (t) => activeEffects.has(t);
    if (has("spoken heart")) {
      out += `<path d="M172 34 C166 26 157 31 161 40 L172 50 L183 40 C187 31 178 26 172 34 Z" fill="#ff5d9e"/>`;
    }
    if (has("spoken anger vein")) {
      out += `<g stroke="#ff4f5a" stroke-width="2.6" fill="none" stroke-linecap="round">
                <path d="M158 34 Q163 40 157 45"/><path d="M171 34 Q166 40 172 45"/>
                <path d="M157 32 Q164 37 171 32"/><path d="M157 47 Q164 42 171 47"/>
              </g>`;
    }
    if (has("spoken ellipsis")) {
      out += `<g fill="#456585"><circle cx="156" cy="36" r="3.2"/><circle cx="166" cy="36" r="3.2"/><circle cx="176" cy="36" r="3.2"/></g>`;
    }
    if (has("zzz")) {
      out += `<text x="150" y="42" fill="#4f8cc4" font-size="18" font-weight="800" font-family="sans-serif">Zzz</text>`;
    }
    if (has("question mark")) {
      out += `<text x="162" y="46" fill="#e69a28" font-size="26" font-weight="900" font-family="sans-serif">?</text>`;
    }
    if (has("exclamation mark")) {
      out += `<text x="166" y="46" fill="#e84a4a" font-size="26" font-weight="900" font-family="sans-serif">!</text>`;
    }
    return out;
  }

  function createPersistentCanvas(stageContainer) {
    const mkImg = (cls) => {
      const img = document.createElement("img");
      img.className = `expr-chibi-layer ${cls} is-empty`;
      img.alt = "";
      img.decoding = "async";
      stageContainer.appendChild(img);
      return img;
    };
    const slots = {
      base: mkImg("layer-base"),
      shade: mkImg("layer-skin-shade"),
      blush: mkImg("layer-skin-blush"),
      mouth: mkImg("layer-mouth"),
      brow: mkImg("layer-brow"),
      tears: mkImg("layer-tears"),
      sweat: mkImg("layer-sweat"),
      breath: mkImg("layer-breath"),
      puff: mkImg("layer-breath"),
      motion: mkImg("layer-motion"),
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "expr-chibi-fx-svg");
    svg.setAttribute("viewBox", "0 0 200 200");
    svg.setAttribute("aria-hidden", "true");
    stageContainer.appendChild(svg);

    const tokenMap = new Map();
    function setSlot(key, url, opacity = 1.0) {
      const el = slots[key];
      const token = (tokenMap.get(key) || 0) + 1;
      tokenMap.set(key, token);
      if (!url) {
        el.classList.add("is-empty");
        el.dataset.curUrl = "";
        return;
      }
      el.style.opacity = opacity < 0.99 ? String(opacity) : "";
      if (el.dataset.curUrl === url) {
        el.classList.remove("is-empty");
        return;
      }
      const rec = decodedCache.get(url);
      if (rec && rec.ready) {
        el.src = url;
        el.dataset.curUrl = url;
        el.classList.remove("is-empty");
      } else {
        warmImage(url).then(() => {
          if (tokenMap.get(key) !== token) return;
          el.src = url;
          el.dataset.curUrl = url;
          el.classList.remove("is-empty");
        });
      }
    }

    let lastSvg = "";
    function update(manifest, mood, effEye, effMouth, effBrow, activeEffects) {
      if (!manifest) return;
      const fx = manifest.fx || {};
      const has = (t) => activeEffects.has(t);
      const eyesClosed = !!(effEye && CLOSED_EYE_TAGS.has(effEye));
      const variant = resolveEyeStateVariant(activeEffects, mood, effEye);

      const eyeKey = effEye && manifest.eyeStates?.[effEye]
        ? effEye
        : effEye === "one_third_closed" && manifest.eyeStates?.["half-closed eyes"]
        ? "half-closed eyes"
        : "__default__";
      const bucket = manifest.eyeStates?.[eyeKey] || manifest.eyeStates?.["__default__"] || {};
      const baseRel = bucket[variant] || bucket.plain || manifest.base;
      setSlot("base", assetUrl(baseRel), 1.0);

      const mouthRel = (effMouth && manifest.mouthLayers?.[effMouth]) || manifest.defaultMouthLayer;
      setSlot("mouth", assetUrl(mouthRel), 1.0);

      const browRel = (effBrow && manifest.browLayers?.[effBrow]) || manifest.defaultBrowLayer;
      setSlot("brow", assetUrl(browRel), 1.0);

      setSlot("shade", has("shaded face") && fx.shaded ? assetUrl(fx.shaded) : "", 0.85);
      if (has("full-face blush") && fx.full_face_blush) setSlot("blush", assetUrl(fx.full_face_blush), 1.0);
      else if (has("ear blush") && (fx.ear_blush || fx.blush)) setSlot("blush", assetUrl(fx.ear_blush || fx.blush), 1.0);
      else if (has("nose blush") && (fx.nose_blush || fx.blush)) setSlot("blush", assetUrl(fx.nose_blush || fx.blush), 1.0);
      else if ((has("blush") || has("blush stickers") || has("body blush")) && fx.blush) setSlot("blush", assetUrl(fx.blush), 1.0);
      else setSlot("blush", "");

      const tearRel = resolveTearAlphaRel(manifest, eyeKey, activeEffects);
      setSlot("tears", tearRel ? assetUrl(tearRel) : "", 1.0);

      if (has("very sweaty") && fx.very_sweaty) setSlot("sweat", assetUrl(fx.very_sweaty), 1.0);
      else if (has("sweat") && fx.sweat) setSlot("sweat", assetUrl(fx.sweat), 1.0);
      else if (has("sweatdrop") && fx.sweatdrop) setSlot("sweat", assetUrl(fx.sweatdrop), 1.0);
      else setSlot("sweat", "");

      if (has("heavy breathing") && fx.heavy_breathing) setSlot("breath", assetUrl(fx.heavy_breathing), 1.0);
      else setSlot("breath", "");

      if (has("puff of air") && fx.puff_of_air) setSlot("puff", assetUrl(fx.puff_of_air), 1.0);
      else setSlot("puff", "");

      if (has("twitching") && fx.twitching) setSlot("motion", assetUrl(fx.twitching), 1.0);
      else if (has("trembling") && fx.trembling) setSlot("motion", assetUrl(fx.trembling), 1.0);
      else setSlot("motion", "");

      const nextSvg = buildComicSymbolInner(activeEffects);
      if (nextSvg !== lastSvg) {
        svg.innerHTML = nextSvg;
        lastSvg = nextSvg;
      }
    }

    return { update };
  }

  // =========================================================================
  // 3. Main Controller + Auto-Expression Toggle & Special Deck Block (#4, #5)
  // =========================================================================
  async function loadChibiManifest() {
    if (window.TaggerExprChibiManifest && window.TaggerExprChibiManifest.base) {
      return window.TaggerExprChibiManifest;
    }
    try {
      const res = await fetch(assetUrl("expr_chibi_v5/manifest.json"));
      if (res.ok) return await res.json();
    } catch (_) {}
    return null;
  }

  async function loadStatsData() {
    if (window.TaggerExpressionStats && Array.isArray(window.TaggerExpressionStats.tags)) {
      return window.TaggerExpressionStats;
    }
    try {
      const url =
        typeof resolveProjectAssetUrl === "function"
          ? resolveProjectAssetUrl("json/expression_stats.json")
          : "assets/json/expression_stats.json";
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch (_) {}
    return null;
  }

  function mountExpressionMixer(data, chibiManifest) {
    const engine = new ExpressionStatsEngine(data);
    const prefs = loadPrefs();
    const state = {
      open: false,
      activeTab: "auto",
      moodMenuOpen: false,
      moodAutoMode: true,
      autoExprEnabled: !!prefs.autoExprEnabled, // Right-deck `표정 자동` toggle (#4, #5)
      mood: null,
      estimatedMood: null,
      lastEstimate: { best: null, byTag: new Map(), ranked: [], informativeCount: 0, sceneSeeds: [] },
      brow: null,
      eye: null,
      mouth: null,
      autoApplied: new Set(),
      mutedAuto: new Set(),
      mutedSlots: new Set(),
      autoMoodChoice: null,
      autoPairChoice: null,
      predictedAuto: [],
      syncing: false,
    };

    // -------------------------------------------------------------------------
    // A. Inject `표정 자동` Toggle right next to `태그 번역` in .selected-deck-head (#4)
    // -------------------------------------------------------------------------
    let autoExprInput = null;
    let autoExprLabel = null;
    {
      const deckHead = document.querySelector(".selected-deck-head");
      const transLabel = document.getElementById("tagTranslateToggle")?.closest("label");
      if (deckHead) {
        autoExprLabel = document.createElement("label");
        autoExprLabel.className = "ui-switch inline-translation-switch assembly-translation-switch deck-auto-expr-toggle";
        autoExprLabel.title = "ON: 인물·자세·체위·성행위/성기 태그의 Lift로 부족한 표정 태그를 자동 보완합니다. (유저가 직접 추가한 표정 태그는 외부 태그 목록에 그대로 유지됩니다.)";
        autoExprLabel.innerHTML =
          '<span class="ui-switch-label">자동 표정</span>' +
          '<input type="checkbox" id="autoExpressionToggle" aria-label="자동 표정 토글" />' +
          '<span class="ui-switch-track"><span class="ui-switch-knob"></span></span>';
        autoExprInput = autoExprLabel.querySelector("input");
        autoExprInput.checked = state.autoExprEnabled;
        autoExprLabel.classList.toggle("is-on", state.autoExprEnabled);
        if (transLabel && transLabel.parentElement === deckHead) {
          transLabel.before(autoExprLabel);
        } else {
          deckHead.append(autoExprLabel);
        }
        autoExprInput.addEventListener("change", () => {
          state.autoExprEnabled = !!autoExprInput.checked;
          prefs.autoExprEnabled = state.autoExprEnabled;
          savePrefs(prefs);
          autoExprLabel.classList.toggle("is-on", state.autoExprEnabled);
          if (state.autoExprEnabled) {
            state.moodAutoMode = true;
            state.autoMoodChoice = null;
            state.autoPairChoice = null;
            state.mutedAuto.clear();
            state.mutedSlots.clear();
          } else {
            state.autoPairChoice = null;
          }
          invalidateAutoSnapshot();
          syncFromPromptAndUpdate();
          renderPromptOutputText?.();
          window.__workspaceLayout?.queueDeck?.();
        });
      }
    }

    // -------------------------------------------------------------------------
    // B. Auto-Expression Additive Bundle Computation (#4, #5)
    //    NEVER turns off when user picks additional tags; merges additively!
    // -------------------------------------------------------------------------
    let computingAutoExpr = false;
    let lastAutoSnapshot = null;
    let lastAutoSnapshotKey = "";
    function invalidateAutoSnapshot() { lastAutoSnapshotKey = ""; }

    function computeAutoExpressionSnapshot() {
      if (computingAutoExpr) {
        return lastAutoSnapshot || {
          est: state.lastEstimate,
          effMood: state.mood,
          finalEye: state.eye,
          finalMouth: state.mouth,
          finalBrow: state.brow || "neutral",
          userMood: state.mood,
          userEye: state.eye,
          userMouth: state.mouth,
          userEffects: [],
          autoTags: [],
          autoPromptTags: [],
          mergedEffects: new Set(),
          allLogicalTags: [],
        };
      }
      const selected = getSelectedRawTagMap();
      const snapKey =
        [...selected.keys()].sort().join("\u0001") +
        "|" + (state.autoExprEnabled ? "1" : "0") +
        "|" + (state.autoMoodChoice || "") +
        "|" + (state.autoPairChoice ? `${state.autoPairChoice.eye}+${state.autoPairChoice.mouth}` : "") +
        "|" + (state.eye || "") +
        "|" + (state.mouth || "") +
        "|" + [...state.mutedSlots].sort().join(",") +
        "|" + [...state.mutedAuto].sort().join(",");
      if (lastAutoSnapshot && snapKey === lastAutoSnapshotKey) {
        return lastAutoSnapshot;
      }
      computingAutoExpr = true;
      try {
        const contextTags = [];
        selected.forEach((_, n) => {
          if (engine.contextSet.has(n) || MOUTH_BLOCKING_CONTEXTS.has(n)) contextTags.push(n);
        });
        const mouthOccluded = engine.isMouthOccluded(contextTags);
        const est = engine.estimateMoodFromTags(selected);
        state.lastEstimate = est;
        state.estimatedMood = est.best;

        // User's explicitly selected expression tags (stays additive with auto-estimated tags!)
        let userMood = null;
        for (const m of engine.moodSet) { if (selected.has(m)) { userMood = m; break; } }
        let userEye = null;
        for (const e of engine.eyeList) {
          if (!selected.has(e)) continue;
          if (!userEye || (GENERIC_EYE_FALLBACKS.has(userEye) && !GENERIC_EYE_FALLBACKS.has(e))) {
            userEye = e;
            if (!GENERIC_EYE_FALLBACKS.has(e)) break;
          }
        }
        let userMouth = null;
        for (const mo of engine.mouthList) {
          if (!selected.has(mo)) continue;
          if (!userMouth || (GENERIC_MOUTH_FALLBACKS.has(userMouth) && !GENERIC_MOUTH_FALLBACKS.has(mo))) {
            userMouth = mo;
            if (!GENERIC_MOUTH_FALLBACKS.has(mo)) break;
          }
        }
        let userBrow = null;
        for (const [bt, bid] of BROW_TAG_TO_ID.entries()) { if (selected.has(bt)) { userBrow = bid; break; } }

        const userEffects = [];
        const occupiedEffectGroups = new Set();
        selected.forEach((_, n) => {
          if (engine.allEffectTags.has(n)) {
            userEffects.push(n);
            const gKey = engine.effectGroupByTag.get(n);
            if (gKey && EXCLUSIVE_EFFECT_GROUPS.has(gKey)) occupiedEffectGroups.add(gKey);
          }
        });

        // System auto-expression operates purely independently from user-selected expression tags!
        // Any valid mood (including rank 6+) chosen by user for the auto slot is honored without Top-5 clipping.
        const chosenAuto = state.autoMoodChoice && engine.moodSet.has(state.autoMoodChoice)
          ? state.autoMoodChoice
          : null;
        const autoMood = chosenAuto || est.best?.tag || est.ranked?.[0]?.tag || (state.autoExprEnabled ? "smile" : null);
        const effMood = autoMood;
        const topPairs = autoMood ? engine.getRecommendedPairList(autoMood, contextTags, est.sceneSeeds || [], 1) : [];
        const topPair = topPairs[0] || null;

        const autoTags = [];
        const autoMoodOut = !state.mutedSlots.has("mood") && autoMood ? autoMood : null;
        const chosenEye = state.autoPairChoice ? state.autoPairChoice.eye : topPair?.eye;
        const chosenMouth = state.autoPairChoice ? state.autoPairChoice.mouth : topPair?.mouth;
        const autoEyeOut = !state.mutedSlots.has("eye") && chosenEye && chosenEye !== NORMAL_NONE ? chosenEye : null;
        const autoMouthOut = mouthOccluded
          ? null
          : !state.mutedSlots.has("mouth") && chosenMouth && chosenMouth !== NORMAL_NONE
          ? chosenMouth
          : null;

        if (autoMoodOut) autoTags.push(autoMoodOut);
        if (autoEyeOut) autoTags.push(autoEyeOut);
        if (autoMouthOut) autoTags.push(autoMouthOut);

        const finalEye = autoEyeOut || defaultEyeForMood(autoMood);
        const finalMouth = autoMouthOut || (mouthOccluded || state.mutedSlots.has("mouth") || chosenMouth === NORMAL_NONE ? null : defaultMouthForMood(autoMood));
        const finalBrow = defaultBrowForMood(autoMood, finalEye);

        const autoEffects = [];
        if (autoMood || finalEye || finalMouth) {
          const predicted = engine.predictAutoEffects(autoMood, finalEye, finalMouth, contextTags, {
            defaultBlush: prefs.defaultBlush,
            maxAuto: 3,
          });
          predicted.forEach((item) => {
            if (state.mutedAuto.has(item.tag)) return;
            autoEffects.push(item.tag);
            autoTags.push(item.tag);
          });
        }

        // Expand any forcedDependencies for auto-added tags (e.g. `> <` -> `closed eyes`, `screaming` -> `open mouth`)
        const forcedDepsMap = window.__taggerForcedDependencies || {};
        const autoPromptTags = [];
        const seenOut = new Set();
        const pushOut = (t) => {
          const nt = normTag(t);
          if (!nt || seenOut.has(nt)) return;
          seenOut.add(nt);
          autoPromptTags.push(t);
        };
        autoTags.forEach((t) => {
          pushOut(t);
          const deps = forcedDepsMap[normTag(t)] || [];
          deps.forEach((d) => pushOut(d));
        });

        const mergedEffects = new Set([...userEffects, ...autoEffects]);
        const allLogicalTags = [...new Set([
          ...(userMood ? [userMood] : []),
          ...(userEye ? [userEye] : []),
          ...(userMouth ? [userMouth] : []),
          ...userEffects,
          ...autoTags,
        ])];

        lastAutoSnapshot = {
          est,
          effMood,
          finalEye,
          finalMouth,
          finalBrow,
          userMood,
          userEye,
          userMouth,
          userEffects,
          autoMoodOut,
          autoEyeOut,
          autoMouthOut,
          autoEffects,
          autoTags,
          autoPromptTags,
          mergedEffects,
          allLogicalTags,
        };
        lastAutoSnapshotKey = snapKey;
        return lastAutoSnapshot;
      } finally {
        computingAutoExpr = false;
      }
    }

    function buildSpecialDeckBlock(index) {
      const snap = computeAutoExpressionSnapshot();
      const translate = isTranslateOn();
      const row = document.createElement("li");
      row.className = "auto-expr-special-block";
      row.dataset.autoExpressionBlock = "true";

      const avatar = document.createElement("div");
      avatar.className = "auto-expr-block-avatar";
      if (chibiManifest) {
        const fx = chibiManifest.fx || {};
        const eyeBucket = chibiManifest.eyeStates?.[snap.finalEye] || chibiManifest.eyeStates?.["__default__"] || {};
        const baseRel = eyeBucket.plain || chibiManifest.base;
        const mouthRel = chibiManifest.mouthLayers?.[snap.finalMouth] || chibiManifest.defaultMouthLayer;
        const browRel = chibiManifest.browLayers?.[snap.finalBrow] || chibiManifest.defaultBrowLayer;
        const blushRel = snap.mergedEffects?.has("full-face blush") && fx.full_face_blush
          ? fx.full_face_blush
          : snap.mergedEffects?.has("ear blush") && (fx.ear_blush || fx.blush)
          ? (fx.ear_blush || fx.blush)
          : snap.mergedEffects?.has("nose blush") && (fx.nose_blush || fx.blush)
          ? (fx.nose_blush || fx.blush)
          : snap.mergedEffects?.has("blush") && fx.blush
          ? fx.blush
          : null;
        [
          { rel: baseRel, cls: "" },
          { rel: blushRel, cls: "is-blush" },
          { rel: mouthRel, cls: "" },
          { rel: browRel, cls: "" },
        ].forEach(({ rel, cls }) => {
          if (!rel) return;
          const im = document.createElement("img");
          if (cls) im.className = cls;
          im.src = assetUrl(rel);
          im.alt = "";
          avatar.appendChild(im);
        });
      }

      const body = document.createElement("div");
      body.className = "auto-expr-block-body";

      const head = document.createElement("div");
      head.className = "auto-expr-block-head";
      const title = document.createElement("span");
      title.className = "auto-expr-block-title";
      title.textContent = "✨ 자동 표정";
      head.appendChild(title);

      if (snap.effMood) {
        const moodChip = document.createElement("span");
        moodChip.className = "auto-expr-block-mood";
        moodChip.textContent = translate ? engine.korOf(snap.effMood) : snap.effMood;
        head.appendChild(moodChip);
      }

      const badges = document.createElement("span");
      badges.className = "auto-expr-block-badges";
      if (snap.est.best) {
        const liftPill = document.createElement("span");
        liftPill.className = "auto-expr-block-pill";
        liftPill.textContent = `×${snap.est.best.lift.toFixed(1)}`;
        badges.appendChild(liftPill);
      }
      const countPill = document.createElement("span");
      countPill.className = "auto-expr-block-pill is-count";
      countPill.textContent = snap.autoTags.length ? `+${snap.autoTags.length}` : "0";
      badges.appendChild(countPill);
      head.appendChild(badges);

      const sub = document.createElement("div");
      sub.className = "auto-expr-block-sub";
      const userAdded = [
        ...(snap.userMood ? [snap.userMood] : []),
        ...(snap.userEye ? [snap.userEye] : []),
        ...(snap.userMouth ? [snap.userMouth] : []),
        ...snap.userEffects,
      ];
      if (snap.autoTags.length) {
        const shown = snap.autoTags.slice(0, 6).map((t) => (translate ? engine.korOf(t) : t));
        const rest = snap.autoTags.length - shown.length;
        sub.textContent = rest > 0 ? `${shown.join(" · ")} +${rest}` : shown.join(" · ");
      } else if (userAdded.length) {
        sub.textContent = "유저 표정 태그가 우선 적용 중 · 자동 보완 없음";
      } else {
        sub.textContent = "인물·자세·행위 태그 선택 시 자동 표정 보완";
      }
      body.append(head, sub);

      const tipLines = ["자동 표정 (클릭해 표정 믹서 열기)"];
      if (snap.autoTags.length) tipLines.push("자동 추가: " + snap.autoTags.join(", "));
      else tipLines.push("자동 추가: 없음");
      if (userAdded.length) tipLines.push("유저 태그 (외부 목록): " + userAdded.join(", "));
      row.title = tipLines.join("\n");

      row.append(avatar, body);
      row.addEventListener("click", () => setOpen(true));
      return row;
    }

    function dismissAutoTag(tag) {
      const n = normTag(tag);
      if (!n) return;
      if (engine.moodSet.has(n)) {
        state.mutedSlots.add("mood");
      } else if (engine.eyeSet.has(n)) {
        state.mutedSlots.add("eye");
        state.eye = NORMAL_NONE;
      } else if (engine.mouthSet.has(n)) {
        state.mutedSlots.add("mouth");
        state.mouth = NORMAL_NONE;
      } else if (engine.allEffectTags.has(n)) {
        state.mutedAuto.add(n);
        const gKey = engine.effectGroupByTag.get(n);
        if (gKey && EXCLUSIVE_EFFECT_GROUPS.has(gKey)) {
          (engine.effectGroups[gKey] || []).forEach((other) => state.mutedAuto.add(other));
        }
      } else {
        state.mutedAuto.add(n);
      }
      computeAutoExpressionSnapshot();
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      if (state.open) updateUI();
    }

    function getTopMoods(limit = 5) {
      const translate = isTranslateOn();
      const est = state.lastEstimate?.ranked?.length ? state.lastEstimate : computeAutoExpressionSnapshot().est;
      const ranked = est?.ranked || [];
      const top = ranked.slice(0, limit);
      const activeMood = state.autoExprEnabled
        ? computeAutoExpressionSnapshot().autoMoodOut
        : (state.mood || (state.moodAutoMode ? (state.autoMoodChoice || est?.best?.tag) : null));
      return top.map((s, i) => ({
        rank: i + 1,
        tag: s.tag,
        label: translate ? engine.korOf(s.tag) : s.tag,
        score: s.score,
        zScore: s.zScore,
        lift: s.lift,
        rawLift: s.rawLift,
        active: activeMood === s.tag,
      }));
    }
    const getTop3Moods = () => getTopMoods(3);

    function pickTopMood(tag) {
      const n = normTag(tag);
      if (!n || !engine.moodSet.has(n)) return;
      if (state.autoExprEnabled) {
        state.mutedSlots.delete("mood");
        state.autoMoodChoice = n;
        state.autoPairChoice = null;
        invalidateAutoSnapshot();
        computeAutoExpressionSnapshot();
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
        if (state.open) updateUI();
      } else {
        state.autoPairChoice = null;
        invalidateAutoSnapshot();
        setMoodTag(n, { autoMode: false });
      }
    }

    // Export public Auto-Expression hook for prompt-composition.js & layout-runtime.js!
    window.__autoExpression = {
      isEnabled: () => state.autoExprEnabled,
      isExpressionTag: (tag) => engine.isExpressionTag(tag),
      isMoodTag: (tag) => engine.moodSet.has(normTag(tag)),
      getTopMoods,
      getTop3Moods,
      pickTopMood,
      isAutoTag: (tag) => {
        if (!state.autoExprEnabled) return false;
        const n = normTag(tag);
        const snap = lastAutoSnapshot || computeAutoExpressionSnapshot();
        return !!snap?.autoPromptTags?.some((t) => normTag(t) === n);
      },
      dismissTag: dismissAutoTag,
      getAutoPromptTags: () => (state.autoExprEnabled && !computingAutoExpr ? computeAutoExpressionSnapshot().autoPromptTags : []),
      getDeckSignature: () => {
        if (!state.autoExprEnabled) {
          return "off";
        }
        const s = computeAutoExpressionSnapshot();
        const t5 = getTopMoods(5).map((x) => x.tag + (x.active ? "!" : "")).join(",");
        return "on|" + s.autoPromptTags.join(",") + "|" + t5;
      },
      setEnabled: (on) => {
        if (autoExprInput) {
          autoExprInput.checked = !!on;
          autoExprInput.dispatchEvent(new Event("change"));
        }
      },
    };

    // -------------------------------------------------------------------------
    // C. Left-sidebar trigger button IMMEDIATELY ABOVE #characterDictionaryButton
    // -------------------------------------------------------------------------
    const charBtn = document.getElementById("characterDictionaryButton");
    const railTools = charBtn?.parentElement || document.querySelector(".workspace-rail-tools");
    if (!railTools) return;

    const railBtn = document.createElement("button");
    railBtn.type = "button";
    railBtn.id = "expressionMixerOpenBtn";
    railBtn.className = "settings-rail-btn side-rail-btn workspace-tool-button";
    railBtn.title = "표정 믹서 열기/닫기";
    railBtn.setAttribute("aria-label", "표정 믹서");
    railBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="9"/>' +
      '<circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>' +
      '<circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>' +
      '<path d="M8.8 14.5c.9 1.3 2 1.9 3.2 1.9s2.3-.6 3.2-1.9"/>' +
      "</svg><span>표정</span>";
    if (charBtn) charBtn.before(railBtn);
    else railTools.prepend(railBtn);

    const drawer = document.createElement("aside");
    drawer.id = "expressionMixerDrawer";
    drawer.className = "sidebar-drawer expr-sidebar-drawer tab-auto";
    drawer.setAttribute("aria-label", "표정 믹서");
    document.body.appendChild(drawer);

    function syncDrawerWidthToLeftCanvas() {
      const rail = document.querySelector(".workspace-tool-rail");
      const railRight = rail ? rail.getBoundingClientRect().right : 68;
      const imagePane = document.getElementById("imagePane");
      const promptPane = document.querySelector(".prompt-pane");
      let targetWidth = 0;

      if (imagePane) {
        const ir = imagePane.getBoundingClientRect();
        if (ir.width > 120) targetWidth = Math.floor(ir.width);
      }
      if (!targetWidth && promptPane) {
        const pr = promptPane.getBoundingClientRect();
        const gap = Math.floor(pr.left - railRight);
        if (gap > 120) targetWidth = gap;
      }
      if (!targetWidth) {
        targetWidth = Math.min(500, Math.max(320, Math.floor(window.innerWidth - railRight)));
      }
      document.documentElement.style.setProperty("--expr-drawer-width", `${targetWidth}px`);
      drawer.classList.toggle("is-narrow", targetWidth < 440);
    }
    const imagePaneEl = document.getElementById("imagePane");
    if (imagePaneEl && typeof ResizeObserver === "function") {
      new ResizeObserver(syncDrawerWidthToLeftCanvas).observe(imagePaneEl);
    }
    window.addEventListener("resize", syncDrawerWidthToLeftCanvas);
    syncDrawerWidthToLeftCanvas();

    // ---- Tag Helpers ----
    function setTagActive(tag, active) {
      if (!tag || tag === NORMAL_NONE) return;
      const n = normTag(tag);
      const selected = getSelectedRawTagMap();
      const currentlyOn = selected.has(n);
      if (active && !currentlyOn) activateTagEverywhere(tag);
      else if (!active && currentlyOn) deactivateTagEverywhere(selected.get(n) || tag);
    }

    function getActiveContextTags(selectedMap) {
      const out = [];
      selectedMap.forEach((_, n) => {
        if (engine.contextSet.has(n) || MOUTH_BLOCKING_CONTEXTS.has(n)) out.push(n);
      });
      return out;
    }

    function getDisplayMood() {
      if (state.mood) return state.mood;
      if ((state.moodAutoMode || state.autoExprEnabled) && state.estimatedMood?.tag) return state.estimatedMood.tag;
      return null;
    }

    function resolveEffectiveParts() {
      if (state.autoExprEnabled) {
        const snap = computeAutoExpressionSnapshot();
        return {
          effMood: snap.effMood,
          effEye: state.eye === NORMAL_NONE ? defaultEyeForMood(snap.effMood) : (state.eye || snap.finalEye),
          effMouth: state.mouth === NORMAL_NONE ? null : (state.mouth || snap.finalMouth),
          effBrow: state.brow || snap.finalBrow,
          autoSnap: snap,
        };
      }
      const effMood = getDisplayMood();
      const effEye = state.eye === NORMAL_NONE ? defaultEyeForMood(effMood) : (state.eye || defaultEyeForMood(effMood));
      const effMouth = state.mouth === NORMAL_NONE ? null : state.mouth || defaultMouthForMood(effMood);
      const effBrow = state.brow || defaultBrowForMood(effMood, effEye);
      return { effMood, effEye, effMouth, effBrow, autoSnap: null };
    }

    function reconcileAutoEffects(applyToPrompt) {
      // When `표정 자동` toggle is ON, auto effects are emitted dynamically via __autoExpression.getAutoPromptTags()
      if (state.autoExprEnabled) {
        state.predictedAuto = [];
        return;
      }
      const selectedMap = getSelectedRawTagMap();
      const contextTags = getActiveContextTags(selectedMap);
      const moodForStats = state.mood || (applyToPrompt ? null : getDisplayMood());
      const eyeForStats = state.eye && state.eye !== NORMAL_NONE ? state.eye : null;
      const mouthForStats = state.mouth && state.mouth !== NORMAL_NONE ? state.mouth : null;
      const predicted =
        prefs.autoEffects && (moodForStats || eyeForStats || mouthForStats)
          ? engine.predictAutoEffects(moodForStats, eyeForStats, mouthForStats, contextTags, {
              defaultBlush: prefs.defaultBlush,
              maxAuto: 3,
            })
          : [];
      state.predictedAuto = predicted;
      if (!applyToPrompt) return;

      const desiredAuto = new Set(
        predicted.filter((item) => !state.mutedAuto.has(item.tag)).map((item) => item.tag)
      );
      state.syncing = true;
      try {
        [...state.autoApplied].forEach((oldTag) => {
          if (!desiredAuto.has(oldTag)) {
            setTagActive(oldTag, false);
            state.autoApplied.delete(oldTag);
          }
        });
        desiredAuto.forEach((efTag) => {
          const gKey = engine.effectGroupByTag.get(efTag);
          const groupOccupied =
            gKey &&
            EXCLUSIVE_EFFECT_GROUPS.has(gKey) &&
            (engine.effectGroups[gKey] || []).some((other) => other !== efTag && selectedMap.has(other));
          if (!selectedMap.has(efTag) && !groupOccupied) {
            setTagActive(efTag, true);
            state.autoApplied.add(efTag);
          }
        });
      } finally {
        state.syncing = false;
      }
    }

    function setActiveTab(nextTab) {
      state.activeTab = nextTab === "manual" ? "manual" : "auto";
      drawer.classList.toggle("tab-auto", state.activeTab === "auto");
      drawer.classList.toggle("tab-manual", state.activeTab === "manual");
      el.tabAuto.classList.toggle("active", state.activeTab === "auto");
      el.tabManual.classList.toggle("active", state.activeTab === "manual");
      setMoodMenuOpen(false);
      updateUI();
    }

    function setMoodMenuOpen(nextOpen) {
      state.moodMenuOpen = !!nextOpen;
      el.moodPicker.classList.toggle("menu-open", state.moodMenuOpen);
      el.moodTrigger.setAttribute("aria-expanded", String(state.moodMenuOpen));
    }

    function toggleManualMood(tag) {
      const n = normTag(tag);
      if (!n || !engine.moodSet.has(n)) return;
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        if (selected.has(n)) {
          setTagActive(selected.get(n) || n, false);
          if (state.mood === n) {
            let nextFocus = null;
            for (const m of engine.moodSet) {
              if (m !== n && selected.has(m)) { nextFocus = m; break; }
            }
            state.mood = nextFocus;
          }
        } else {
          setTagActive(n, true);
          state.mood = n;
          state.moodAutoMode = false;
        }
        state.mutedAuto.clear();
      } finally {
        state.syncing = false;
      }
      invalidateAutoSnapshot();
      reconcileAutoEffects(true);
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function setMoodTag(nextTag, { autoMode = false } = {}) {
      const next = nextTag ? normTag(nextTag) : null;
      setMoodMenuOpen(false);
      if (state.autoExprEnabled) {
        // When Auto Expression is ON, picking a mood from the dropdown updates the ⚡ Auto Main slot
        // cleanly (even for rank 6+ moods!) without touching or wiping any manual user mood tags.
        state.mutedSlots.delete("mood");
        state.autoMoodChoice = autoMode ? null : next;
        state.autoPairChoice = null;
        state.moodAutoMode = !!autoMode;
        invalidateAutoSnapshot();
        computeAutoExpressionSnapshot();
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
        updateUI();
        return;
      }
      if (!next) {
        state.mood = null;
        state.moodAutoMode = !!autoMode;
        updateUI();
        return;
      }
      // When Auto Expression is OFF, support multi-mood co-existence by toggling without wiping other moods.
      toggleManualMood(next);
    }

    function enableAutoMoodMode() {
      setMoodMenuOpen(false);
      const selected = getSelectedRawTagMap();
      const est = engine.estimateMoodFromTags(selected);
      state.lastEstimate = est;
      state.estimatedMood = est.best;
      state.moodAutoMode = true;
      if (state.autoExprEnabled) {
        // Clear explicit mood so auto-estimation drives it cleanly while staying ON
        setMoodTag(null, { autoMode: true });
      } else {
        setMoodTag(est.best?.tag || null, { autoMode: true });
      }
    }

    function selectBrow(browId) {
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        BROW_TAG_TO_ID.forEach((_, bt) => { if (selected.has(bt)) setTagActive(selected.get(bt) || bt, false); });
        if (browId) {
          const info = BROW_MAP.get(browId);
          if (info?.tag) setTagActive(info.tag, true);
        }
        state.brow = browId || null;
      } finally {
        state.syncing = false;
      }
      window.__workspaceLayout?.queueDeck?.();
      updateUI();
    }

    function stepBrow(delta) {
      const ids = BROW_TYPES.map((b) => b.id);
      const { effBrow } = resolveEffectiveParts();
      const cur = state.brow || effBrow || "neutral";
      const idx = Math.max(0, ids.indexOf(cur));
      selectBrow(ids[(idx + delta + ids.length) % ids.length]);
    }

    function selectEye(nextVal) {
      const next = nextVal === null ? null : nextVal === NORMAL_NONE ? NORMAL_NONE : normTag(nextVal);
      if (state.autoExprEnabled) {
        const snap = computeAutoExpressionSnapshot();
        const curMouth = state.autoPairChoice ? state.autoPairChoice.mouth : (snap.autoMouthOut || NORMAL_NONE);
        if (next === NORMAL_NONE) state.mutedSlots.add("eye");
        else state.mutedSlots.delete("eye");
        state.autoPairChoice = { eye: next || NORMAL_NONE, mouth: curMouth };
        invalidateAutoSnapshot();
        computeAutoExpressionSnapshot();
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
        updateUI();
        return;
      }
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        engine.eyeSet.forEach((e) => {
          if (e !== next && selected.has(e)) setTagActive(selected.get(e) || e, false);
        });
        if (next && next !== NORMAL_NONE) {
          setTagActive(next, true);
          if (CLOSED_EYE_TAGS.has(next)) {
            EYE_FX_TAGS.forEach((ef) => {
              if (selected.has(ef)) {
                setTagActive(selected.get(ef) || ef, false);
                state.autoApplied.delete(ef);
              }
            });
          }
        }
        state.eye = next;
        if (next === NORMAL_NONE) state.mutedSlots.add("eye");
        else state.mutedSlots.delete("eye");
      } finally {
        state.syncing = false;
      }
      reconcileAutoEffects(true);
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function stepEye(delta) {
      const selected = getSelectedRawTagMap();
      const ctx = getActiveContextTags(selected);
      const { effMood, effEye, autoSnap } = resolveEffectiveParts();
      const ranked = engine.rankEyes(effMood, state.mouth, ctx).filter((r) => !r.blocked).map((r) => r.tag);
      const seq = effMood === "sleeping" ? ranked : [NORMAL_NONE, ...ranked];
      if (!seq.length) return;
      const cur = state.autoExprEnabled
        ? (state.autoPairChoice?.eye || autoSnap?.autoEyeOut || NORMAL_NONE)
        : (state.eye === null ? (effEye || NORMAL_NONE) : state.eye);
      const curIdx = Math.max(0, seq.indexOf(cur));
      selectEye(seq[(curIdx + delta + seq.length) % seq.length]);
    }

    function selectMouth(nextVal) {
      const next = nextVal === null ? null : nextVal === NORMAL_NONE ? NORMAL_NONE : normTag(nextVal);
      if (state.autoExprEnabled) {
        const snap = computeAutoExpressionSnapshot();
        const curEye = state.autoPairChoice ? state.autoPairChoice.eye : (snap.autoEyeOut || NORMAL_NONE);
        if (next === NORMAL_NONE) state.mutedSlots.add("mouth");
        else state.mutedSlots.delete("mouth");
        state.autoPairChoice = { eye: curEye, mouth: next || NORMAL_NONE };
        invalidateAutoSnapshot();
        computeAutoExpressionSnapshot();
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
        updateUI();
        return;
      }
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        engine.mouthSet.forEach((m) => {
          if (m !== next && selected.has(m)) setTagActive(selected.get(m) || m, false);
        });
        if (next && next !== NORMAL_NONE) setTagActive(next, true);
        state.mouth = next;
        if (next === NORMAL_NONE) state.mutedSlots.add("mouth");
        else state.mutedSlots.delete("mouth");
      } finally {
        state.syncing = false;
      }
      reconcileAutoEffects(true);
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function stepMouth(delta) {
      const selected = getSelectedRawTagMap();
      const ctx = getActiveContextTags(selected);
      const { effMood, effMouth, autoSnap } = resolveEffectiveParts();
      const ranked = engine.rankMouths(effMood, state.eye, ctx).filter((r) => !r.blocked).map((r) => r.tag);
      const seq = [NORMAL_NONE, ...ranked];
      const cur = state.autoExprEnabled
        ? (state.autoPairChoice?.mouth || autoSnap?.autoMouthOut || NORMAL_NONE)
        : (state.mouth === null ? (effMouth || NORMAL_NONE) : state.mouth);
      const curIdx = Math.max(0, seq.indexOf(cur));
      selectMouth(seq[(curIdx + delta + seq.length) % seq.length]);
    }

    function applyRecommendedPair(eye, mouth) {
      const ne = eye === NORMAL_NONE ? NORMAL_NONE : normTag(eye);
      const nm = mouth === NORMAL_NONE ? NORMAL_NONE : normTag(mouth);

      if (state.autoExprEnabled) {
        const isSameAuto = state.autoPairChoice?.eye === ne && state.autoPairChoice?.mouth === nm;
        state.syncing = true;
        try {
          // Clear any conflicting manual eye/mouth tags so the auto-pair choice takes effect cleanly
          const selected = getSelectedRawTagMap();
          engine.eyeSet.forEach((e) => { if (selected.has(e)) setTagActive(selected.get(e) || e, false); });
          engine.mouthSet.forEach((m) => { if (selected.has(m)) setTagActive(selected.get(m) || m, false); });
          state.eye = null;
          state.mouth = null;
          state.brow = null;
          state.mutedSlots.delete("eye");
          state.mutedSlots.delete("mouth");
          state.autoPairChoice = isSameAuto ? null : { eye: ne, mouth: nm };
        } finally {
          state.syncing = false;
        }
        invalidateAutoSnapshot();
        computeAutoExpressionSnapshot();
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
        updateUI();
        return;
      }

      const isAlreadySame = (state.eye === ne || (ne === NORMAL_NONE && !state.eye)) && state.mouth === nm;
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        if (isAlreadySame) {
          if (ne !== NORMAL_NONE && selected.has(ne)) setTagActive(selected.get(ne) || ne, false);
          if (nm !== NORMAL_NONE && selected.has(nm)) setTagActive(selected.get(nm) || nm, false);
          state.eye = null;
          state.mouth = null;
        } else {
          const targetMood = state.mood || (state.moodAutoMode ? state.estimatedMood?.tag : null);
          if (targetMood && targetMood !== state.mood) {
            engine.moodSet.forEach((m) => { if (m !== targetMood && selected.has(m)) setTagActive(selected.get(m) || m, false); });
            setTagActive(targetMood, true);
            state.mood = targetMood;
          }
          engine.eyeSet.forEach((e) => { if (e !== ne && selected.has(e)) setTagActive(selected.get(e) || e, false); });
          engine.mouthSet.forEach((m) => { if (m !== nm && selected.has(m)) setTagActive(selected.get(m) || m, false); });
          if (ne !== NORMAL_NONE) setTagActive(ne, true);
          if (nm !== NORMAL_NONE) setTagActive(nm, true);
          if (CLOSED_EYE_TAGS.has(ne)) {
            EYE_FX_TAGS.forEach((ef) => { if (selected.has(ef)) setTagActive(selected.get(ef) || ef, false); });
          }
          state.eye = ne;
          state.mouth = nm;
          state.brow = null;
        }
      } finally {
        state.syncing = false;
      }
      invalidateAutoSnapshot();
      reconcileAutoEffects(true);
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function setEffectGroupChoice(gKey, nextTag) {
      const next = nextTag ? normTag(nextTag) : null;
      const selected = getSelectedRawTagMap();
      const groupTags = engine.effectGroups[gKey] || [];
      state.syncing = true;
      try {
        groupTags.forEach((other) => {
          if (other === next) return;
          if (selected.has(other)) {
            setTagActive(selected.get(other) || other, false);
            state.autoApplied.delete(other);
          }
          state.mutedAuto.add(other);
        });
        if (next) {
          state.mutedAuto.delete(next);
          setTagActive(next, true);
          state.autoApplied.delete(next);
        }
      } finally {
        state.syncing = false;
      }
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function toggleAutoEffectMute(tag) {
      const n = normTag(tag);
      const isMuted = state.mutedAuto.has(n);
      state.syncing = true;
      try {
        if (isMuted) {
          state.mutedAuto.delete(n);
          if (!state.autoExprEnabled) {
            setTagActive(n, true);
            state.autoApplied.add(n);
          }
        } else {
          state.mutedAuto.add(n);
          setTagActive(n, false);
          state.autoApplied.delete(n);
        }
      } finally {
        state.syncing = false;
      }
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function toggleExtraEffect(tag) {
      const n = normTag(tag);
      const selected = getSelectedRawTagMap();
      const turningOn = !selected.has(n);
      const gKey = engine.effectGroupByTag.get(n);
      state.syncing = true;
      try {
        if (turningOn && gKey && EXCLUSIVE_EFFECT_GROUPS.has(gKey)) {
          (engine.effectGroups[gKey] || []).forEach((other) => {
            if (other !== n) {
              if (selected.has(other)) {
                setTagActive(selected.get(other) || other, false);
                state.autoApplied.delete(other);
              }
              state.mutedAuto.add(other);
            }
          });
        }
        if (turningOn && EYE_FX_TAGS.has(n)) {
          const { effEye } = resolveEffectiveParts();
          if (effEye && CLOSED_EYE_TAGS.has(effEye)) {
            if (state.eye && selected.has(state.eye)) setTagActive(selected.get(state.eye) || state.eye, false);
            state.eye = NORMAL_NONE;
          }
        }
        if (turningOn) state.mutedAuto.delete(n);
        setTagActive(n, turningOn);
        state.autoApplied.delete(n);
      } finally {
        state.syncing = false;
      }
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function clearExpressionMixer() {
      setMoodMenuOpen(false);
      state.syncing = true;
      try {
        const selected = getSelectedRawTagMap();
        engine.moodSet.forEach((t) => { if (selected.has(t)) setTagActive(selected.get(t) || t, false); });
        engine.eyeSet.forEach((t) => { if (selected.has(t)) setTagActive(selected.get(t) || t, false); });
        engine.mouthSet.forEach((t) => { if (selected.has(t)) setTagActive(selected.get(t) || t, false); });
        BROW_TAG_TO_ID.forEach((_, bt) => { if (selected.has(bt)) setTagActive(selected.get(bt) || bt, false); });
        engine.allEffectTags.forEach((t) => { if (selected.has(t)) setTagActive(selected.get(t) || t, false); });
        state.mood = null;
        state.moodAutoMode = true;
        state.autoMoodChoice = null;
        state.autoPairChoice = null;
        state.brow = null;
        state.eye = null;
        state.mouth = null;
        state.autoApplied.clear();
        state.mutedAuto.clear();
        state.mutedSlots.clear();
        state.predictedAuto = [];
      } finally {
        state.syncing = false;
      }
      computeAutoExpressionSnapshot();
      window.__workspaceLayout?.queueDeck?.();
      renderPromptOutputText?.();
      updateUI();
    }

    function syncFromPromptAndUpdate() {
      if (state.syncing) return;
      const selected = getSelectedRawTagMap();
      const est = engine.estimateMoodFromTags(selected);
      state.lastEstimate = est;
      state.estimatedMood = est.best;

      let foundMood = state.mood && selected.has(state.mood) ? state.mood : null;
      if (!foundMood) {
        for (const m of engine.moodSet) { if (selected.has(m)) { foundMood = m; break; } }
      }

      let foundEye = null;
      for (const e of engine.eyeList) {
        if (!selected.has(e)) continue;
        if (!foundEye || (GENERIC_EYE_FALLBACKS.has(foundEye) && !GENERIC_EYE_FALLBACKS.has(e))) {
          foundEye = e;
          if (!GENERIC_EYE_FALLBACKS.has(e)) break;
        }
      }
      let foundMouth = null;
      for (const mo of engine.mouthList) {
        if (!selected.has(mo)) continue;
        if (!foundMouth || (GENERIC_MOUTH_FALLBACKS.has(foundMouth) && !GENERIC_MOUTH_FALLBACKS.has(mo))) {
          foundMouth = mo;
          if (!GENERIC_MOUTH_FALLBACKS.has(mo)) break;
        }
      }
      let foundBrow = null;
      for (const [bt, bid] of BROW_TAG_TO_ID.entries()) { if (selected.has(bt)) { foundBrow = bid; break; } }
      [...state.autoApplied].forEach((t) => { if (!selected.has(t)) state.autoApplied.delete(t); });

      state.mood = foundMood;
      if (foundMood && state.estimatedMood?.tag && foundMood !== state.estimatedMood.tag && !state.autoExprEnabled) {
        state.moodAutoMode = false;
      }
      state.eye = foundEye || (state.eye === NORMAL_NONE ? NORMAL_NONE : null);
      state.mouth = foundMouth || (state.mouth === NORMAL_NONE ? NORMAL_NONE : null);
      if (foundBrow) state.brow = foundBrow;

      reconcileAutoEffects(false);
      if (state.autoExprEnabled) {
        window.__workspaceLayout?.queueDeck?.();
        renderPromptOutputText?.();
      }
      if (state.open) updateUI();
    }

    // =========================================================================
    // Build Minimal Persistent DOM Skeleton ONCE
    // =========================================================================
    drawer.innerHTML = `
      <div class="expr-head">
        <span class="expr-head-title">표정 믹서</span>
        <div class="expr-head-actions">
          <button type="button" class="expr-icon-btn" data-act="clear" title="표정 태그 비우기">↺</button>
          <button type="button" class="expr-icon-btn close" data-act="close" title="닫기 (Esc)">×</button>
        </div>
      </div>

      <div class="expr-body">
        <!-- Top-5 Quick Switcher (First Row) + Main Mood Dropdown -->
        <div class="expr-mood-bar">
          <div class="expr-top5-bar" data-el="top3Bar" role="group" aria-label="추천 분위기 Top 5" hidden></div>
          <div class="expr-mood-picker" data-el="moodPicker">
            <button type="button" class="expr-mood-trigger" data-el="moodTrigger" aria-haspopup="listbox" aria-expanded="false">
              <span class="expr-mood-trigger-main">
                <span class="expr-mood-trigger-label" data-el="moodVal">⚡ 분위기 자동 추정 대기</span>
                <span class="expr-lift-badge" data-el="liftBadge"></span>
              </span>
              <span class="expr-mood-caret">▾</span>
            </button>
            <div class="expr-mood-dropdown" data-el="moodDropdown" role="listbox"></div>
          </div>
          <div class="expr-manual-moods-bar" data-el="manualMoodsBar" hidden></div>
        </div>

        <div class="expr-main-area">
          <!-- Left: Canvas + Unified Eye/Mouth Arrow Steppers + Effect Sliders -->
          <div class="expr-left-stack">
            <div class="expr-hero-center">
              <div class="expr-canvas-wrap" data-el="canvasWrap">
                <div class="expr-canvas-stage" data-el="canvasStage"></div>
              </div>
              <div class="expr-hero-caption" data-el="heroCaption"></div>
            </div>

            <div class="expr-fx-dock">
              <div class="expr-part-steppers" data-el="partSteppers">
                <div class="expr-part-step-row">
                  <span class="expr-slider-name is-part">눈</span>
                  <div class="expr-inline-stepper">
                    <button type="button" class="expr-step-arrow" data-act="eyePrev" title="이전 눈">◀</button>
                    <button type="button" class="expr-step-val" data-el="eyeVal" title="클릭: 다음 눈 / 우클릭: 일반">일반</button>
                    <button type="button" class="expr-step-arrow" data-act="eyeNext" title="다음 눈">▶</button>
                  </div>
                </div>
                <div class="expr-part-step-row">
                  <span class="expr-slider-name is-part">입</span>
                  <div class="expr-inline-stepper">
                    <button type="button" class="expr-step-arrow" data-act="mouthPrev" title="이전 입">◀</button>
                    <button type="button" class="expr-step-val" data-el="mouthVal" title="클릭: 다음 입 / 우클릭: 일반">일반</button>
                    <button type="button" class="expr-step-arrow" data-act="mouthNext" title="다음 입">▶</button>
                  </div>
                </div>
              </div>
              <div class="expr-slider-stack" data-el="sliderStack"></div>
              <details class="expr-extra-details" data-el="extraDetails">
                <summary class="expr-extra-summary">
                  <span class="expr-extra-summary-left">
                    <span class="expr-extra-caret">▶</span>
                    <span>추가 효과 (눈효과 · 보조 · 기호)</span>
                  </span>
                  <span class="expr-extra-count" data-el="extraCount"></span>
                </summary>
                <div class="expr-extra-rows" data-el="extraRows"></div>
              </details>
            </div>
          </div>

          <!-- Right: Tall Full-Face Visual Combos -->
          <div class="expr-right-panel">
            <div class="expr-tab-pane" data-pane="auto">
              <div class="expr-col-head">
                <span class="expr-col-badge">추천 표정</span>
                <span class="expr-col-meta" data-el="pairCountHint">12종 · 클릭 적용</span>
              </div>
              <div class="expr-rec-list" data-el="recList"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    const q = (sel) => drawer.querySelector(sel);
    const el = {
      moodPicker: q('[data-el="moodPicker"]'),
      moodTrigger: q('[data-el="moodTrigger"]'),
      moodVal: q('[data-el="moodVal"]'),
      liftBadge: q('[data-el="liftBadge"]'),
      moodDropdown: q('[data-el="moodDropdown"]'),
      manualMoodsBar: q('[data-el="manualMoodsBar"]'),
      top3Bar: q('[data-el="top3Bar"]'),
      canvasStage: q('[data-el="canvasStage"]'),
      activeFxOverlay: q('[data-el="activeFxOverlay"]'),
      heroCaption: q('[data-el="heroCaption"]'),
      pairCountHint: q('[data-el="pairCountHint"]'),
      recList: q('[data-el="recList"]'),
      eyeVal: q('[data-el="eyeVal"]'),
      mouthVal: q('[data-el="mouthVal"]'),
      sliderStack: q('[data-el="sliderStack"]'),
      extraCount: q('[data-el="extraCount"]'),
      extraRows: q('[data-el="extraRows"]'),
    };

    const canvasCtrl = createPersistentCanvas(el.canvasStage);

    // Build Categorized Mood Dropdown ONCE (9 Named Categories)
    const ddMoodItemBtns = new Map();
    const ddMoodAddBtns = new Map();
    const ddMoodLiftSpans = new Map();
    {
      const famById = new Map(engine.moodFamilies.map((f) => [f.id, f]));
      MOOD_CATEGORIES.forEach((cat) => {
        const fam = famById.get(cat.id);
        if (!fam || !fam.tiers?.length) return;
        const sec = document.createElement("div");
        sec.className = "expr-mood-cat";

        const title = document.createElement("div");
        title.className = "expr-mood-cat-title";
        title.textContent = cat.title;

        const itemsWrap = document.createElement("div");
        itemsWrap.className = "expr-mood-cat-items";
        fam.tiers.forEach((tier) => {
          const nTag = normTag(tier.tag);
          const itemWrap = document.createElement("div");
          itemWrap.className = "expr-mood-item-wrap";

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "expr-mood-item-btn";
          btn.title = `${cat.title} · ${tier.tag} (${engine.korOf(nTag)})`;

          const lbl = document.createElement("span");
          lbl.textContent = `${engine.korOf(nTag)} (${nTag})`;
          const liftSpan = document.createElement("span");
          liftSpan.className = "expr-mood-item-lift";
          btn.append(lbl, liftSpan);

          btn.addEventListener("pointerenter", () => window.__deck?.showHoverForTag?.(btn, nTag));
          btn.addEventListener("pointerleave", () => window.__deck?.hideHover?.());
          btn.addEventListener("click", () => {
            window.__deck?.hideHover?.();
            setMoodTag(nTag, { autoMode: false });
          });

          const addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "expr-mood-add-btn";
          addBtn.textContent = "+";
          addBtn.title = `수동 분위기에 ${nTag} 추가/해제 (복수 선택 가능)`;
          addBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            window.__deck?.hideHover?.();
            toggleManualMood(nTag);
          });

          itemWrap.append(btn, addBtn);
          itemsWrap.appendChild(itemWrap);
          ddMoodItemBtns.set(nTag, btn);
          ddMoodAddBtns.set(nTag, addBtn);
          ddMoodLiftSpans.set(nTag, liftSpan);
        });

        sec.append(title, itemsWrap);
        el.moodDropdown.appendChild(sec);
      });
    }

    // Build 4 Compact Vertically Stacked Inline Sliders ONCE (#3)
    const sliderRefs = new Map();
    FX_SLIDERS.forEach((spec) => {
      const row = document.createElement("div");
      row.className = "expr-slider-row";

      const nm = document.createElement("span");
      nm.className = "expr-slider-name";
      nm.textContent = spec.label;

      const range = document.createElement("input");
      range.type = "range";
      range.className = "expr-range";
      range.min = "0";
      range.max = String(spec.options.length - 1);
      range.step = "1";
      range.value = "0";
      range.setAttribute("aria-label", spec.label);
      range.title = `${spec.label}: ${spec.options.map((o) => o.label).join(" → ")}`;
      range.addEventListener("input", () => {
        const idx = Number(range.value) || 0;
        const opt = spec.options[idx];
        if (opt) setEffectGroupChoice(spec.key, opt.tag);
      });

      const valBtn = document.createElement("button");
      valBtn.type = "button";
      valBtn.className = "expr-slider-val-btn";
      valBtn.textContent = "없음";
      valBtn.title = "클릭: 다음 단계 / 우클릭: 없음";
      valBtn.addEventListener("click", () => {
        const curIdx = Number(range.value) || 0;
        const nextIdx = (curIdx + 1) % spec.options.length;
        setEffectGroupChoice(spec.key, spec.options[nextIdx].tag);
      });
      valBtn.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        setEffectGroupChoice(spec.key, null);
      });

      row.append(nm, range, valBtn);
      el.sliderStack.appendChild(row);
      sliderRefs.set(spec.key, { spec, row, range, valBtn });
    });

    // Build Collapsible Secondary Chips ONCE
    const auxChipRefs = new Map();
    function appendChipGroup(rowEl, labelText, items) {
      const lbl = document.createElement("span");
      lbl.className = "expr-extra-bar-label";
      lbl.textContent = labelText;
      rowEl.appendChild(lbl);
      items.forEach((item) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "expr-mini-chip";
        b.textContent = item.label;
        b.title = `${item.tag} (${engine.korOf(item.tag)})`;
        b.addEventListener("click", () => toggleExtraEffect(item.tag));
        rowEl.appendChild(b);
        auxChipRefs.set(normTag(item.tag), { btn: b, item });
      });
    }
    {
      const r1 = document.createElement("div");
      r1.className = "expr-extra-row";
      appendChipGroup(r1, "눈효과", AUX_EYE_FX);
      const r2 = document.createElement("div");
      r2.className = "expr-extra-row";
      appendChipGroup(r2, "보조", AUX_EXTRA);
      const r3 = document.createElement("div");
      r3.className = "expr-extra-row";
      appendChipGroup(r3, "기호", AUX_SYMBOLS);
      el.extraRows.append(r1, r2, r3);
    }

    // Wire static listeners ONCE (ZERO wheel listeners!)
    q('[data-act="clear"]').addEventListener("click", clearExpressionMixer);
    q('[data-act="close"]').addEventListener("click", () => setOpen(false));

    el.moodTrigger.addEventListener("click", (ev) => {
      ev.stopPropagation();
      setMoodMenuOpen(!state.moodMenuOpen);
    });
    document.addEventListener("click", (ev) => {
      if (state.moodMenuOpen && !el.moodPicker.contains(ev.target)) {
        setMoodMenuOpen(false);
      }
    });

    q('[data-act="eyePrev"]').addEventListener("click", () => stepEye(-1));
    q('[data-act="eyeNext"]').addEventListener("click", () => stepEye(1));
    el.eyeVal.addEventListener("click", () => stepEye(1));
    el.eyeVal.addEventListener("contextmenu", (ev) => { ev.preventDefault(); selectEye(NORMAL_NONE); });

    q('[data-act="mouthPrev"]').addEventListener("click", () => stepMouth(-1));
    q('[data-act="mouthNext"]').addEventListener("click", () => stepMouth(1));
    el.mouthVal.addEventListener("click", () => stepMouth(1));
    el.mouthVal.addEventListener("contextmenu", (ev) => { ev.preventDefault(); selectMouth(NORMAL_NONE); });

    // ---- Lightweight Targeted DOM Patcher ----
    let lastActiveFxSig = "";
    let lastRecSig = "";
    let lastTop5Sig = "";
    let recItemNodes = [];

    function createMiniFacePreview(pair, idx, mood, translate, contextTags = [], activeEffects = new Set()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "expr-rec-card";
      btn.dataset.eye = pair.eye;
      btn.dataset.mouth = pair.mouth;
      const isBaseEye = pair.eye === NORMAL_NONE;
      const isNoMouth = pair.mouth === NORMAL_NONE;
      const eyeForStats = isBaseEye ? null : pair.eye;
      const mouthForStats = isNoMouth ? null : pair.mouth;
      const eyeTitle = isBaseEye ? "기본 눈(태그 없음)" : `${pair.eye} (${engine.korOf(pair.eye)})`;
      const mouthTitle = isNoMouth ? "입 생략(가림)" : `${pair.mouth} (${engine.korOf(pair.mouth)})`;
      btn.title = `${idx + 1}. ${eyeTitle} + ${mouthTitle}`;

      const thumb = document.createElement("div");
      thumb.className = "expr-rec-thumb";

      if (chibiManifest) {
        const fx = chibiManifest.fx || {};
        const has = (t) => activeEffects.has(t);
        const previewEye = isBaseEye ? defaultEyeForMood(mood) : pair.eye;
        const eyesClosed = !!(previewEye && CLOSED_EYE_TAGS.has(previewEye));
        const variant = resolveEyeStateVariant(activeEffects, mood, previewEye);
        const eyeKey =
          (previewEye && chibiManifest.eyeStates?.[previewEye] && previewEye) ||
          (previewEye === "one_third_closed" && chibiManifest.eyeStates?.["half-closed eyes"] && "half-closed eyes") ||
          "__default__";
        const eyeBucket = chibiManifest.eyeStates?.[eyeKey] || chibiManifest.eyeStates?.["__default__"] || {};
        const baseRel = eyeBucket[variant] || eyeBucket.plain || chibiManifest.base;
        const mouthRel = (!isNoMouth && chibiManifest.mouthLayers?.[pair.mouth]) || chibiManifest.defaultMouthLayer;
        const browId = defaultBrowForMood(mood, previewEye);
        const browRel = chibiManifest.browLayers?.[browId] || chibiManifest.defaultBrowLayer;

        const blushRel =
          has("full-face blush") && fx.full_face_blush
            ? fx.full_face_blush
            : has("ear blush") && (fx.ear_blush || fx.blush)
            ? fx.ear_blush || fx.blush
            : has("nose blush") && (fx.nose_blush || fx.blush)
            ? fx.nose_blush || fx.blush
            : (has("blush") || has("blush stickers") || has("body blush")) && fx.blush
            ? fx.blush
            : null;

        const mkLayer = (cls, rel, opacity = 1) => {
          if (!rel) return;
          const im = document.createElement("img");
          im.className = `expr-rec-img ${cls}`;
          if (opacity < 1) im.style.opacity = String(opacity);
          im.alt = "";
          im.decoding = "async";
          im.src = assetUrl(rel);
          thumb.appendChild(im);
        };
        mkLayer("layer-base", baseRel);
        if (has("shaded face") && fx.shaded) mkLayer("layer-skin-shade", fx.shaded, 0.85);
        if (blushRel) mkLayer("layer-blush", blushRel, 1.0);
        mkLayer("layer-mouth", mouthRel);
        mkLayer("layer-brow", browRel);

        const tearRel = resolveTearAlphaRel(chibiManifest, eyeKey, activeEffects);
        if (tearRel) mkLayer("layer-tears", tearRel, 1.0);

        if (has("very sweaty") && fx.very_sweaty) mkLayer("layer-sweat", fx.very_sweaty, 1.0);
        else if (has("sweat") && fx.sweat) mkLayer("layer-sweat", fx.sweat, 1.0);
        else if (has("sweatdrop") && fx.sweatdrop) mkLayer("layer-sweat", fx.sweatdrop, 1.0);

        if (has("heavy breathing") && fx.heavy_breathing) mkLayer("layer-breath", fx.heavy_breathing, 1.0);
        if (has("puff of air") && fx.puff_of_air) mkLayer("layer-breath", fx.puff_of_air, 1.0);
        if (has("twitching") && fx.twitching) mkLayer("layer-motion", fx.twitching, 1.0);
        else if (has("trembling") && fx.trembling) mkLayer("layer-motion", fx.trembling, 1.0);

        const svgInner = buildComicSymbolInner(activeEffects);
        if (svgInner) {
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("class", "expr-chibi-fx-svg");
          svg.setAttribute("viewBox", "0 0 200 200");
          svg.setAttribute("aria-hidden", "true");
          svg.innerHTML = svgInner;
          thumb.appendChild(svg);
        }
      }

      const rank = document.createElement("span");
      rank.className = "expr-rec-rank";
      rank.textContent = String(idx + 1);
      thumb.appendChild(rank);

      const cap = document.createElement("div");
      cap.className = "expr-rec-cap";
      const eLbl = isBaseEye ? "기본 눈" : (translate ? engine.korOf(pair.eye) : pair.eye);
      const mLbl = isNoMouth ? "입 생략" : (translate ? engine.korOf(pair.mouth) : pair.mouth);
      cap.textContent = `${eLbl} · ${mLbl}`;

      btn.append(thumb, cap);
      btn.addEventListener("click", () => applyRecommendedPair(pair.eye, pair.mouth));
      return btn;
    }

    function updateUI() {
      const selected = getSelectedRawTagMap();
      const contextTags = getActiveContextTags(selected);
      const translate = isTranslateOn();

      const { effMood, effEye, effMouth, effBrow, autoSnap } = resolveEffectiveParts();
      const activeEffects = new Set();
      const predictedSet = new Set();

      if (autoSnap) {
        autoSnap.mergedEffects.forEach((t) => activeEffects.add(t));
        autoSnap.autoTags.forEach((t) => { if (engine.allEffectTags.has(t)) predictedSet.add(t); });
      } else {
        state.predictedAuto.forEach((item) => {
          predictedSet.add(item.tag);
          if (!state.mutedAuto.has(item.tag)) activeEffects.add(item.tag);
        });
        selected.forEach((_, n) => {
          if (engine.allEffectTags.has(n)) activeEffects.add(n);
        });
      }

      const eyesClosed = !!(effEye && CLOSED_EYE_TAGS.has(effEye));
      const moodMeta = effMood ? engine.moodFamilyByTag.get(effMood) : null;
      const isLiftAuto = (state.moodAutoMode || state.autoExprEnabled) && !!state.estimatedMood && effMood === state.estimatedMood.tag && !state.mood;

      // 1. Update Persistent Hero Canvas
      canvasCtrl.update(chibiManifest, effMood, effEye, effMouth, effBrow, activeEffects);

      // 2. Hero Caption
      const capParts = [];
      if (effMood) {
        const kor = engine.korOf(effMood);
        capParts.push(`<b>${isLiftAuto ? "⚡ " : ""}${kor}</b> (${effMood})`);
      }
      if (state.eye === NORMAL_NONE) capParts.push("일반 눈");
      else if (effEye && (state.eye || state.autoExprEnabled)) capParts.push(translate ? engine.korOf(effEye) : effEye);
      if (state.mouth === NORMAL_NONE) capParts.push("일반 입");
      else if (effMouth && (state.mouth || state.autoExprEnabled)) capParts.push(translate ? engine.korOf(effMouth) : effMouth);
      el.heroCaption.innerHTML = capParts.length ? capParts.join(" · ") : "분위기나 추천 표정을 고르세요";

      // 3. Top Categorized Mood Bar + Lift Score + Manual Multi-Mood Chips
      const isAutoSlot = state.autoExprEnabled;
      const isAutoTop1 = isAutoSlot && !state.autoMoodChoice;
      if (effMood) {
        const catName = moodMeta ? MOOD_CATEGORY_TITLE.get(moodMeta.family.id) || "" : "";
        const moodKor = engine.korOf(effMood);
        el.moodVal.textContent = isAutoSlot
          ? `${isAutoTop1 ? "⚡ 자동" : "⚡ 메인"}: ${moodKor} (${effMood})`
          : `${catName ? catName.replace(/류 분위기|류$/, "") + " · " : ""}${moodKor} (${effMood})`;
        el.moodTrigger.classList.toggle("active", !isAutoSlot);
        el.moodTrigger.classList.toggle("is-lift", isAutoSlot);
        const rec = state.lastEstimate.byTag.get(effMood);
        el.liftBadge.textContent = isAutoSlot && rec ? `×${rec.lift.toFixed(1)}` : "";
      } else {
        el.moodVal.textContent = state.moodAutoMode ? "⚡ 분위기 자동 추정 (태그 추가 시 지정)" : "분위기 미지정 (자유)";
        el.moodTrigger.classList.remove("active", "is-lift");
        el.liftBadge.textContent = "";
      }

      const manualMoods = [];
      engine.moodSet.forEach((m) => { if (selected.has(m)) manualMoods.push(m); });
      if (el.manualMoodsBar) {
        if (manualMoods.length) {
          el.manualMoodsBar.hidden = false;
          el.manualMoodsBar.replaceChildren();
          const lbl = document.createElement("span");
          lbl.className = "expr-manual-moods-lbl";
          lbl.textContent = `수동 ${manualMoods.length}`;
          el.manualMoodsBar.appendChild(lbl);
          manualMoods.forEach((m) => {
            const chip = document.createElement("span");
            chip.className = "expr-manual-mood-chip" + (!isAutoSlot && m === effMood ? " is-focus" : "");
            const nameBtn = document.createElement("button");
            nameBtn.type = "button";
            nameBtn.className = "expr-manual-mood-name";
            nameBtn.textContent = translate ? engine.korOf(m) : m;
            nameBtn.title = isAutoSlot
              ? `유저 수동 분위기: ${m} (자동 표정과 별도로 유지됨)`
              : `클릭해 ${m} 기준으로 추천 표정 보기`;
            nameBtn.addEventListener("click", () => {
              if (!state.autoExprEnabled) {
                state.mood = m;
                updateUI();
              }
            });
            const rmBtn = document.createElement("button");
            rmBtn.type = "button";
            rmBtn.className = "expr-manual-mood-rm";
            rmBtn.textContent = "×";
            rmBtn.title = `수동 분위기 ${m} 제거`;
            rmBtn.addEventListener("click", () => toggleManualMood(m));
            chip.append(nameBtn, rmBtn);
            el.manualMoodsBar.appendChild(chip);
          });
        } else {
          el.manualMoodsBar.hidden = true;
          el.manualMoodsBar.replaceChildren();
        }
      }

      ddMoodItemBtns.forEach((btn, tag) => btn.classList.toggle("active", tag === effMood));
      ddMoodAddBtns.forEach((btn, tag) => {
        const isManual = selected.has(tag);
        btn.classList.toggle("is-manual", isManual);
        btn.textContent = isManual ? "✓" : "+";
      });
      ddMoodLiftSpans.forEach((span, tag) => {
        const rec = state.lastEstimate.byTag.get(tag);
        const show = !!rec && Number.isFinite(rec.lift);
        span.textContent = show ? `×${rec.lift.toFixed(1)}` : "";
        const zVal = Number.isFinite(rec?.zScore) ? rec.zScore : rec?.score;
        const zStr = show && Number.isFinite(zVal) ? `Z ${zVal >= 0 ? "+" : ""}${zVal.toFixed(2)}σ · ` : "";
        span.title = show ? `${zStr}표준화 ×${rec.lift.toFixed(2)} (원본 Lift ×${rec.rawLift.toFixed(2)})` : "";
      });

      // 3b. Top 5 Recommended Mood Quick Switcher (First Row — memoized DOM)
      const top5 = getTopMoods(5);
      const top5Sig = top5.map((x) => `${x.tag}:${x.active ? 1 : 0}:${x.lift.toFixed(1)}`).join("|") + "|" + String(translate);
      if (el.top3Bar && top5Sig !== lastTop5Sig) {
        lastTop5Sig = top5Sig;
        if (top5.length) {
          el.top3Bar.hidden = false;
          el.top3Bar.replaceChildren(...top5.map((item) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "expr-top3-btn" + (item.active ? " active" : "");
            btn.dataset.mood = item.tag;
            const zVal = Number.isFinite(item.zScore) ? item.zScore : item.score;
            const zStr = Number.isFinite(zVal) ? `Z ${zVal >= 0 ? "+" : ""}${zVal.toFixed(2)}σ · ` : "";
            btn.title = `${item.rank}위 추천: ${item.label} (${item.tag}) · ${zStr}표준화 ×${item.lift.toFixed(1)} (원본 ×${item.rawLift.toFixed(1)})`;
            btn.innerHTML = `<span class="expr-top3-rank">${item.rank}</span><span class="expr-top3-name"></span><span class="expr-top3-score">×${item.lift.toFixed(1)}</span>`;
            btn.querySelector(".expr-top3-name").textContent = item.label;
            btn.addEventListener("pointerenter", () => window.__deck?.showHoverForTag?.(btn, item.tag));
            btn.addEventListener("pointerleave", () => window.__deck?.hideHover?.());
            btn.addEventListener("click", () => {
              window.__deck?.hideHover?.();
              pickTopMood(item.tag);
            });
            return btn;
          }));
        } else {
          el.top3Bar.hidden = true;
          el.top3Bar.replaceChildren();
        }
      }

      // 4. Canvas Top-Left Overlay removed (status is shown cleanly per-slot & in deck rows)

      // 5. Large Full-Face Visual Recommended Combos (#2)
      const sceneSeeds = state.lastEstimate.sceneSeeds || [];
      const recPairs = engine.getRecommendedPairList(effMood, contextTags, sceneSeeds, 12);
      el.pairCountHint.textContent = isLiftAuto ? `Lift 추천 ${recPairs.length}종` : `${recPairs.length}종 · 클릭 적용`;
      const fxSig = [...activeEffects].sort().join(",");
      const recSig = `${effMood || ""}|${contextTags.join(",")}|${sceneSeeds.map((s) => s.tag).join(",")}|${translate}|${fxSig}|${recPairs.map((p) => p.eye + "+" + p.mouth).join(";")}`;
      if (recSig !== lastRecSig) {
        lastRecSig = recSig;
        const frag = document.createDocumentFragment();
        recItemNodes = recPairs.map((pair, idx) => {
          const card = createMiniFacePreview(pair, idx, effMood, translate, contextTags, activeEffects);
          frag.appendChild(card);
          return card;
        });
        el.recList.replaceChildren(frag);
      }
      recItemNodes.forEach((btn) => {
        const curEyeKey = state.eye || (state.autoExprEnabled ? (autoSnap?.autoEyeOut || NORMAL_NONE) : (effEye || NORMAL_NONE));
        const curMouthKey = state.mouth || (state.autoExprEnabled ? autoSnap?.autoMouthOut : effMouth);
        const isMatch = btn.dataset.eye === curEyeKey && btn.dataset.mouth === curMouthKey && (!!state.eye || !!state.mouth || state.autoExprEnabled);
        btn.classList.toggle("active", isMatch);
      });

      // 6. Inline Eye & Mouth Arrow Steppers (Explicit ⚡ Auto vs User State)
      const isAutoEye = !state.eye && !!autoSnap?.autoEyeOut;
      const isUserEye = !!state.eye && state.eye !== NORMAL_NONE;
      const eyeTagShown = isUserEye ? state.eye : isAutoEye ? autoSnap.autoEyeOut : null;
      const eyeDisp = eyeTagShown
        ? (isAutoEye ? "⚡ " : "") + (translate ? engine.korOf(eyeTagShown) : eyeTagShown)
        : "일반";
      el.eyeVal.textContent = eyeDisp;
      el.eyeVal.title = isAutoEye
        ? `⚡ 자동 표정: ${eyeTagShown} (화살표로 변경 · 우클릭: 일반)`
        : isUserEye
        ? `유저 선택: ${eyeTagShown} (우클릭: 일반)`
        : "일반 (태그 없음)";
      el.eyeVal.classList.toggle("is-auto", isAutoEye);
      el.eyeVal.classList.toggle("active", isUserEye);

      const mouthOccluded = engine.isMouthOccluded(contextTags);
      const isAutoMouth = !state.mouth && !mouthOccluded && !!autoSnap?.autoMouthOut;
      const isUserMouth = !!state.mouth && state.mouth !== NORMAL_NONE;
      const mouthTagShown = isUserMouth ? state.mouth : isAutoMouth ? autoSnap.autoMouthOut : null;
      const mouthDisp = mouthTagShown
        ? (isAutoMouth ? "⚡ " : "") + (translate ? engine.korOf(mouthTagShown) : mouthTagShown)
        : mouthOccluded
        ? "입 생략 (가림)"
        : "일반";
      el.mouthVal.textContent = mouthDisp;
      el.mouthVal.title = isAutoMouth
        ? `⚡ 자동 표정: ${mouthTagShown} (화살표로 변경 · 우클릭: 일반)`
        : isUserMouth
        ? `유저 선택: ${mouthTagShown} (우클릭: 일반)`
        : "일반 (태그 없음)";
      el.mouthVal.classList.toggle("is-auto", isAutoMouth);
      el.mouthVal.classList.toggle("active", isUserMouth);

      // 7. Compact Vertically Stacked 4 Sliders (Explicit ⚡ Auto vs User State)
      sliderRefs.forEach(({ spec, range, valBtn }) => {
        let idx = 0;
        let matchedTag = null;
        for (let i = 1; i < spec.options.length; i++) {
          if (activeEffects.has(spec.options[i].tag)) {
            idx = i;
            matchedTag = spec.options[i].tag;
            break;
          }
        }
        const isAutoFx = idx > 0 && !!matchedTag && predictedSet.has(matchedTag) && !selected.has(matchedTag);
        const isUserFx = idx > 0 && !isAutoFx;
        range.value = String(idx);
        range.classList.toggle("is-auto", isAutoFx);
        range.classList.toggle("active", isUserFx);
        valBtn.textContent = (isAutoFx ? "⚡" : "") + spec.options[idx].label;
        valBtn.classList.toggle("is-auto", isAutoFx);
        valBtn.classList.toggle("active", isUserFx);
      });

      // 8. Collapsible Secondary Chips
      let activeAuxCount = 0;
      auxChipRefs.forEach(({ btn, item }, tag) => {
        const disabled = !!(item.requiresOpenEyes && eyesClosed);
        btn.disabled = disabled;
        const isOn = !disabled && activeEffects.has(tag);
        if (isOn) activeAuxCount++;
        const isAuto = predictedSet.has(tag) && !state.mutedAuto.has(tag);
        btn.classList.toggle("auto-on", isOn && isAuto);
        btn.classList.toggle("on", isOn && !isAuto);
      });
      el.extraCount.textContent = activeAuxCount > 0 ? `${activeAuxCount}개` : "";
    }

    function setOpen(nextOpen) {
      state.open = !!nextOpen;
      if (!state.open) setMoodMenuOpen(false);
      drawer.classList.toggle("open", state.open);
      railBtn.classList.toggle("active", state.open);
      if (state.open) {
        syncDrawerWidthToLeftCanvas();
        preloadAllCoreAssets(chibiManifest);
        window.__navigation?.geometry?.();
        syncFromPromptAndUpdate();
      }
    }

    new MutationObserver(() => {
      const domOpen = drawer.classList.contains("open");
      if (domOpen !== state.open) {
        state.open = domOpen;
        if (!domOpen) setMoodMenuOpen(false);
        railBtn.classList.toggle("active", domOpen);
      }
    }).observe(drawer, { attributes: true, attributeFilter: ["class"] });

    railBtn.addEventListener("click", () => setOpen(!state.open));
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && state.open) {
        ev.preventDefault();
        if (state.moodMenuOpen) setMoodMenuOpen(false);
        else setOpen(false);
      }
    });

    const previewEl = document.getElementById("promptPreview");
    if (previewEl) {
      let timer = null;
      new MutationObserver(() => {
        if (state.syncing) return;
        clearTimeout(timer);
        timer = setTimeout(syncFromPromptAndUpdate, 80);
      }).observe(previewEl, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-value"] });
    }
    document.addEventListener("tagger:recommendation-data-loaded", () => {
      syncFromPromptAndUpdate();
    });
    document.getElementById("tagTranslateToggle")?.addEventListener("change", () => {
      if (state.open) updateUI();
      if (state.autoExprEnabled) window.__workspaceLayout?.queueDeck?.();
    });

    updateUI();
    if (state.autoExprEnabled) window.__workspaceLayout?.queueDeck?.();

    window.__expressionMixer = {
      engine,
      open: () => setOpen(true),
      close: () => setOpen(false),
      toggle: () => setOpen(!state.open),
      refresh: syncFromPromptAndUpdate,
    };
  }

  async function init() {
    const [data, chibiManifest] = await Promise.all([loadStatsData(), loadChibiManifest()]);
    if (!data || !Array.isArray(data.tags) || !data.tags.length) return;
    mountExpressionMixer(data, chibiManifest);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
