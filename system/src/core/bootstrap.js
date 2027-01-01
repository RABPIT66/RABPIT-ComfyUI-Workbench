
    window.__taggerCoreReady = false;

    // 태그 데이터와 외형 프리셋은 외부 JSON에서만 읽습니다.
    const IS_STANDALONE_HTML = TaggerPlatform.browser;

    const TAG_DICTIONARY_SCHEMA_ID = "image-tagger-tag-dictionary";

    

    // Canonical names apply before taxonomy indexing and at every import boundary.
    const TAG_RENAMES=Object.freeze({"bird's-eye view":"bird's eye view","arm at sides":"arm at side","standing doggy style":"standing doggystyle","hand between legs":"hand between own legs","presenting":"presenting own body","legnth markings":"length markings"});
    
    
    
    

    

    

    const TAG_DICTIONARY = loadTagDictionary();
    if(TAG_DICTIONARY.assembly?.blocks?.basic)TAG_DICTIONARY.assembly.blocks.basic.label='자세/앵글';
    if(TAG_DICTIONARY.assembly?.blocks?.animal)TAG_DICTIONARY.assembly.blocks.animal.label='케모노미미';
    const TAG_GROUPS = TAG_DICTIONARY.groups || [];

    let tagImageGradeSource = null;
    let tagImageGradeIndex = new Map();
    

    

    

    const TAG_PROMPT_ALIAS_TO_UI_TAG = new Map();
    const TAG_UI_TO_PROMPT_TAG = new Map();
    const TAG_LEGACY_ALIAS_TO_UI_TAG = new Map();

    

    const TAG_KOR_TRANSLATIONS = Object.create(null);

    /* ========================================================================= */

    const poseFreeText = document.getElementById("poseFreeText");
    const promptPreview = document.getElementById("promptPreview");
    const recognizedPromptPreview = document.getElementById("recognizedPromptPreview");
    let currentCombinedPromptValue = "";
    let autoSaveTimer = null;
    let suppressAutoSave = false;
    let saveInProgress = false;
    const tagTranslateToggle = document.getElementById("tagTranslateToggle");

    const DEFAULT_USER_SETTINGS = Object.freeze({
      mossMode: false,
      displayUnderscores: false,
      translateTags: false,
      tagImageVisibility: "all",
      tagImageSafetyGrade: 1,
      promptOutputStyle: "single",
      fontSize: "normal",
      assemblyDensity: "normal",
      showKeypoints: true,
      keypointScale: 1,
      showKeypointLegend: true,
      showExampleMeta: true,
      hideEmptyAssembly: false,
      confirmTagDelete: false,
      assemblySort: "taxonomy",
      showRecommendationScores: "show",
      extendedDictionaryEnabled: true,
      extendedDictionaryMode: null,
      tagDeleteMode: "right-hold",
      wildcardDeleteMode: "right-hold",
      examplePreload: "current",
      sourcePreloadCount: 2,
      imageCacheSize: 48,
      seVolume: 100,
      txtSaveFormat: "comma",
      saveTokenFormat: "space",
      overwriteExisting: true,
      autoSave: false,
      autoAdvanceAfterSave: false,
      autoOpenLastDirectory: true,
      devMode: false,
      noDepth: false,
      comfyuiAddress: "http://127.0.0.1:8188",
      inpaintAutoCrop: false,
      inpaintAutoScale: true,
      inpaintLargeImageWarning: "show",
      inpaintSmallMaskWarning: "show",
      comfySeedMode: "random",
      comfyFixedSeed: 18727037021153,
      comfyCfg: 1.2,
      comfySteps: 12,
      comfySizePreset: "1024x1024",
      comfySizeScale: 100,
      comfyAutoOpenOnResult: true,
      comfyLivePreview: true,
      comfyBatchCount: 1,
      comfySavePath: "image_temp/0",
      comfyDiffusionModel: "",
      comfyClipName: "",
      comfyVaeName: "",
      comfyLora1Name: "anima-turbo-lora-v0.2.safetensors",
      comfyLora1Weight: 1,
      comfyLora1Active: true,
      comfyLora2Name: "",
      comfyLora2Weight: 1,
      comfyLora2Active: false,
      comfyLora3Name: "",
      comfyLora3Weight: 1,
      comfyLora3Active: false,
      comfyLora4Name: "",
      comfyLora4Weight: 1,
      comfyLora4Active: false,
      comfyLora5Name: "",
      comfyLora5Weight: 1,
      comfyLora5Active: false,
      comfyLora6Name: "",
      comfyLora6Weight: 1,
      comfyLora6Active: false,
      generationFavorites: [],
      characterFavorites: [],
      generationGalleryCollapsed: false,
      enableAdvancedTags: false,
      wdTagRecognition: "internal",
      promptCategoryLineBreaks: false,
      dictionaryCardMetadata: {},
      customPromptNegative: "",
      customPromptTop: "",
      customPromptCharacter: "",
      customPromptExtra: "",
      customPromptBottom: "",
    });

    const COMFY_WORKFLOW_DEFAULTS = Object.freeze({
      diffusionModel: "WAI-ANIMAInt8Mxfp8.safetensors",
      clipName: "qwen_3_06b_base.safetensors",
      vaeName: "qwen_image_vae.safetensors",
      savePath: "image_temp/0",
      turboLora: "anima-turbo-lora-v0.2.safetensors",
    });

    const COMFY_API_WORKFLOW_TEMPLATE = window.TaggerWorkflowCatalog.profile("example-anima-int8-turbo").graph;
    const COMFY_UI_WORKFLOW_TEMPLATE = window.TaggerWorkflowCatalog.profile("example-anima-int8-turbo").ui;

    

    let userSettings = loadUserSettings();
    const ADVANCED_TAGS=new Set();
    (function visit(value){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object'){if(value.advanced&&value.tag)ADVANCED_TAGS.add(normalizeTag(value.tag));Object.values(value).forEach(visit);}})(TAG_GROUPS);
    
    


    
    let customPromptPresets = loadCustomPromptPresets();

    let SettingsSaveTimer = null;
    let PresetSaveTimer = null;
    let LastImagePath = "";
    let BridgeWorkingDirectoryActive = false;
    let WorkingDirectoryName = "";
    let WorkingDirectoryPath = "";

    

    

    

    

    // 폼 컨트롤을 나중에 값 세팅/조회하기 위해 모아둠
    const checkboxRegistry = []; // { key, groupId, tag, getTag?, getPossibleTags?, el }
    const radioGroups = {};      // groupId -> [{tag, el}]
    const freeInputs = {};       // groupId -> input element (checkbox_free)
    const customRows = [];       // { checkboxEl, tagInputEl, descInputEl }
    let customEditableHost = null;
    let detachedCustomEditableHost = null;
    const armVariantRegistry = {}; // groupId -> { getMode, setMode }
    const characterCountRegistry = {}; // girls/boys -> {get,set}, creature -> {get,set}
    const characterCountState={girls:0,boys:0};
    ["girls","boys"].forEach((kind)=>{
      characterCountRegistry[kind]={
        get:()=>characterCountState[kind],
        set:(value)=>{
          characterCountState[kind]=Math.max(0,Math.min(5,Number(value)||0));
        }
      };
    });

    const interactionMetaRegistry = { getMode: () => "", setMode: () => { }, modeTags: [], getPromptTags: () => [], getState: () => ({ mode: "", modes: [], flags: {} }), setState: () => { }, deriveStateFromNormalizedSet: () => ({ mode: "", modes: [], flags: {} }), hasFlag: () => false, activatePromptTag: () => false, deactivatePromptTag: () => false, getConflictTags: () => new Set(), refreshConflicts: () => { }, getSelectedActualTags: () => [] };
    const structuredMetaRegistries = Object.create(null);
    const tagUiMap = new Map();

    

    

    

    (function overlayDictionaryTranslations(){
      const visit = (obj) => {
        if (!obj) return;
        if (Array.isArray(obj)) {
          obj.forEach(visit);
          return;
        }
        if (typeof obj !== "object") return;
        if (typeof obj.tag === "string" && typeof obj.kor_label === "string" && obj.kor_label.trim()) {
          const raw = obj.tag.trim();
          TAG_KOR_TRANSLATIONS[raw] = obj.kor_label.trim();
          TAG_KOR_TRANSLATIONS[normalizeTag(raw)] = obj.kor_label.trim();
        }
        Object.values(obj).forEach(visit);
      };
      visit(TAG_GROUPS);
    })();

    

    

    

    


    


    

    

    // Literal tag parentheses must not become prompt emphasis syntax.
    

    

    

    // Full tag-dictionary drawer was removed in workbench.
    // Prompt status helpers stay lightweight; selection comes from cards/search/custom rows.
    
    
    
    
    

    poseFreeText.addEventListener("input", renderPrompt);


    /* workbench: dependency parent tags are independent selectable main tags in the dictionary. */

    /* =========================================================================
       태그 추천: 자세/앵글/체위 -> 나머지 태그의 baseline-corrected table
       -------------------------------------------------------------------------
       JSON(version 4/5)은 build_tag_recommendations.py 계열 생성기가 생성합니다.
       단순 P(B|A)만 사용하면 원래부터 흔한 범용 태그가 상단을 차지하므로,
       후보 태그 B의 전체 등장률 P(B)를 분모에 둔 lift = P(B|A) / P(B)를 주지표로 사용합니다.
       여러 기준 태그가 선택되면 weighted log-lift 합계를 전체 seed weight의 N^0.9로
       부분 정규화하여, 완전 평균(N^1)보다 강한 증거가 천천히 희석되도록 계산합니다.
       ========================================================================= */
    // HTTP 모드에서는 프로젝트 루트가 서버 루트와 1:1로 고정된다.
    // 따라서 JSON/아이콘 경로를 현재 HTML 파일명이나 선택 경로에 의존시키지 않는다.
    //   http://localhost:8000/assets/json/foo.json
    // -> <BAT가 있는 프로젝트 폴더>\asset\json\foo.json
    const PROJECT_ASSET_BASE_URL = new URL("./assets/",document.baseURI);

    const RECOMMEND_JSON_NAME = "tag_recommendations.json";
    const RECOMMEND_JSON_RELATIVE_URL = "./assets/json/" + RECOMMEND_JSON_NAME;
    const RECOMMEND_TOP_N = 24;
    const RECOMMEND_WEIGHT_NORMALIZATION_EXPONENT = 0.9; // 1.0=완전 평균, 0.0=완전 합산
    const RECOMMEND_LIFT_THRESHOLD = 10.0;     // baseline보다 10배 이상이면 추천
    const DISCOURAGE_LIFT_THRESHOLD = 1.0;     // baseline 이하(1배 이하)이면 비추천
    const MIN_SEED_SUPPORT = 50;
    const MIN_CANDIDATE_SUPPORT = 30;
    const RECOMMENDATION_SCHEMA = TAG_DICTIONARY?.recommendation || {};
    const SEED_GROUP_CONFIG = {
      ...Object.fromEntries(TAG_GROUPS.map((group) => [group.id, {weight:1, bucket:group.id}])),
      ...(RECOMMENDATION_SCHEMA.seedGroups || {})
    };
    const SEED_GROUP_IDS = new Set(Object.keys(SEED_GROUP_CONFIG));
    const SEED_GROUP_WEIGHTS = Object.freeze(
      Object.fromEntries(
        Object.entries(SEED_GROUP_CONFIG).map(([groupId, cfg]) => [groupId, Number(cfg?.weight) || 0])
      )
    );
    const SEED_GROUP_BUCKETS = Object.freeze(
      Object.fromEntries(
        Object.entries(SEED_GROUP_CONFIG).map(([groupId, cfg]) => [groupId, String(cfg?.bucket || groupId)])
      )
    );
    const SEED_BUCKET_WEIGHTS = Object.freeze(
      Object.fromEntries(
        Object.entries(RECOMMENDATION_SCHEMA.bucketWeights || {}).map(([bucket, weight]) => [bucket, Number(weight) || 0])
      )
    );
    const RECOMMEND_EXCLUDED_GROUP_IDS = new Set(
      Array.isArray(RECOMMENDATION_SCHEMA.excludedGroups) ? RECOMMENDATION_SCHEMA.excludedGroups.map(String) : []
    );

    let categoryRecommendationFilters = []; // workbench: normally one whole-block filter

    const ASSEMBLY_BLOCK_RECOMMENDATION_CONFIG = Object.freeze(
      Object.fromEntries(
        Object.entries(TAG_DICTIONARY?.assembly?.blocks || {}).map(([blockKey, schema]) => [
          blockKey,
          {
            label:String(schema?.label || blockKey),
            accent:String(schema?.accent || "95,179,163"),
            groups:(schema?.rows || [])
              .filter((row) => row?.matcher)
              .map((row, index) => ({
                key:String(row.key || row.label || index),
                label:String(row.label || row.key || "태그"),
                matchers:[row.matcher],
                secondary:Boolean(row.secondary),
                separatorBefore:Boolean(row.separatorBefore),
                tagOrder:Array.isArray(row.matcher?.tags)?row.matcher.tags:[],
              })),
          }
        ])
      )
    );

    

    

    

    

    

    

    


    let latestRecommendationEstimates = [];
    let latestSelectedCandidateNorms = new Set();
    let latestExistingPromptCandidateNorms = new Set();

    

    

    

    

    

    


    


    


    

    

    


    let recommendationData = null;
    let recommendationTimer = null;
    let recommendationRequestId = 0;
    let recommendationSeedMap = new Map();
    let recommendationCandidateMap = new Map();

    // workbench: recommendation JSON (long keys) +  compact-keyed schema compatibility.
    // The compact file declares alias -> long-name mappings once in top-level schema,
    // so the rest of the recommendation engine can read either representation without
    // inflating the compact JSON into a second full in-memory copy.
    let recommendationFieldAliases = { candidate: {}, seed: {}, pair: {} };

    const RECOMMEND_BUILTIN_COMPACT_ALIASES = Object.freeze({
      candidate: Object.freeze({ count: "n", baseline_probability: "bp" }),
      seed: Object.freeze({ count: "n", probability: "p", candidates: "r" }),
      pair: Object.freeze({
        joint_count: "jc",
        joint_probability: "jp",
        conditional_probability: "cp",
        covariance: "cv",
        effect: "ef",
        phi: "ph",
        lift: "lf",
        relative_gain: "rg",
        log_lift: "ll",
      }),
    });

    

    

    

    

    

    

    

    

    

    
    const RECOMMEND_GROUP_PALETTE = [
      "104,194,194", "114,161,255", "238,168,103", "221,128,178",
      "157,127,215", "103,174,116", "218,184,90", "104,176,207",
      "205,126,108", "132,176,122", "188,137,207", "105,177,158"
    ];
    let activeTriStateTagBox = null;
    let assemblyMasonryRaf = 0;

    

    

    

    

    

    

    


    

    let acceptedRecommendationTags = new Set(); // 추천 칩을 눌러 채택한 태그(normalized)

    

    

    

    


    const INTERACTION_FAMILY_RULES = {
      penetrative: {
        boost: ["vaginal", "anal", "double penetration"],
        discourage: ["frottage", "fingering", "handjob", "penis grab", "double handjob", "nursing handjob", "paizuri", "cooperative paizuri", "footjob", "fellatio", "69", "cooperative fellatio", "licking penis", "irrumatio", "deepthroat", "cum in nose", "gokkun", "cunnilingus", "clitoral stimulation", "anilingus"],
      },
      non_penetrative: {
        boost: ["frottage", "fingering", "handjob", "penis grab", "double handjob", "nursing handjob", "paizuri", "cooperative paizuri", "footjob"],
        discourage: ["vaginal", "anal", "double penetration", "fellatio", "69", "cooperative fellatio", "licking penis", "irrumatio", "deepthroat", "cum in nose", "gokkun", "cunnilingus", "clitoral stimulation", "anilingus"],
      },
      oral: {
        boost: ["fellatio", "69", "cooperative fellatio", "licking penis", "irrumatio", "deepthroat", "cum in nose", "gokkun", "cunnilingus", "clitoral stimulation", "anilingus"],
        discourage: ["vaginal", "anal", "double penetration", "frottage", "fingering", "handjob", "penis grab", "double handjob", "nursing handjob", "paizuri", "cooperative paizuri", "footjob"],
      },
    };
    const INTERACTION_BOOST_LOG2 = 4;
    const INTERACTION_PENALTY_LOG2 = -4;

    

    


    


    

    

    

    

    // workbench: normalize each seed's relation keys once, rather than scanning
    // its entire candidate list for every score. Weak keys release old datasets.
    const recommendationRelationIndex = new WeakMap();
    

    

    

    

    

    

    

    let lastActivatedTagNorm = "";

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    
    
    

    


    

    

    

    

    let displayEstimateCache = new Map();
    let displayEstimateSeedsCache = null;

    

    

    

    

    

    

    
    const preparedSearchItems = new WeakMap();
    let lastSearchQuery = null, lastPreparedQuery = null;
    
    
    

    let dictionarySearchSource = null;
    let dictionarySearchIndex = new Map();
    

    let allSearchableTagsCache = null;

    

    


    

    


    

    

    

    

    


    const EXAMPLE_POINT_DEFS = [
      { key:"face_center", label:"머리", legendKey:"head", legendLabel:"머리", color:"#32D8FF", category:{ blockKey:"expression_view" }, categoryLabel:"얼굴" },
      { key:"chest", label:"가슴", legendKey:"chest", legendLabel:"가슴", color:"#E85D5D", category:{ blockKey:"torso", groupKey:"chest" }, categoryLabel:"가슴" },
      { key:"navel", label:"배꼽", legendKey:"navel", legendLabel:"배", color:"#65B96E", category:{ groupId:"body_torso", bundleKey:"abdomen" }, categoryLabel:"복부" },
      { key:"perineum", label:"회음부", legendKey:"perineum", legendLabel:"회음부", color:"#ff4fc3", category:{ groupId:"genital_parts",bundleKeys:["female_genital","anal","clitoris","urethra"] }, categoryLabel:"성기" },
      { key:"buttock_center", label:"애널", legendKey:"anal", legendLabel:"애널", color:"#ad65ff", category:{ groupId:"genital_parts", bundleKey:"anal" }, categoryLabel:"애널" },
      { key:"right_elbow", label:"오른팔", legendKey:"arms", legendLabel:"팔", color:"#4D8FE8", category:{ groupId:"arm_pose" }, categoryLabel:"팔 형태" },
      { key:"left_elbow", label:"왼팔", legendKey:"arms", legendLabel:"팔", color:"#4D8FE8", category:{ groupId:"arm_pose" }, categoryLabel:"팔 형태" },
      { key:"right_knee", label:"오른다리", legendKey:"legs", legendLabel:"다리", color:"#425FA8", category:{ groupId:"leg_pose" }, categoryLabel:"다리 형태" },
      { key:"left_knee", label:"왼다리", legendKey:"legs", legendLabel:"다리", color:"#425FA8", category:{ groupId:"leg_pose" }, categoryLabel:"다리 형태" },
    ];

    

    

    

    

    let currentExamplePoints = {};
    let currentExampleBase = "";
    let currentExampleCoordinateSpace = { width: 0, height: 0 };
    let exampleLoadSerial = 0;

    const EXAMPLE_ANGLE_CODES = ["A11","A12","A13","A21","A22","A23","A31","A32","A33","A41","A42","A43"];
    const exampleTextContentCache = new Map();
    const exampleImageFileByBase = new Map(); // key = mode:base
    const exampleTextFileByBase = new Map();
    const exampleImageObjectUrlByBase = new Map(); // key = mode:base
    const exampleImageWarmPromiseByBase = new Map(); // key = mode:base
    const exampleResolvedUrlByBase = new Map(); // key = mode:base

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    



    const EXAMPLE_CODE_META = {"S110_A11":{"p":"standing","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S110_A12":{"p":"standing","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S110_A13":{"p":"standing","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S110_A21":{"p":"standing","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S110_A22":{"p":"standing","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S110_A23":{"p":"standing","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S110_A31":{"p":"standing","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S110_A32":{"p":"standing","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S110_A33":{"p":"standing","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S110_A41":{"p":"standing","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S110_A42":{"p":"standing","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S110_A43":{"p":"standing","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S120_A11":{"p":"sitting","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S120_A12":{"p":"sitting","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S120_A13":{"p":"sitting","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S120_A21":{"p":"sitting","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S120_A22":{"p":"sitting","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S120_A23":{"p":"sitting","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S120_A31":{"p":"sitting","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S120_A32":{"p":"sitting","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S120_A33":{"p":"sitting","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S120_A41":{"p":"sitting","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S120_A42":{"p":"sitting","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S120_A43":{"p":"sitting","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S130_A11":{"p":"kneeling","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S130_A12":{"p":"kneeling","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S130_A13":{"p":"kneeling","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S130_A21":{"p":"kneeling","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S130_A22":{"p":"kneeling","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S130_A23":{"p":"kneeling","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S130_A31":{"p":"kneeling","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S130_A32":{"p":"kneeling","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S130_A33":{"p":"kneeling","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S130_A41":{"p":"kneeling","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S130_A42":{"p":"kneeling","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S130_A43":{"p":"kneeling","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S140_A11":{"p":"squatting","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S140_A12":{"p":"squatting","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S140_A13":{"p":"squatting","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S140_A21":{"p":"squatting","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S140_A22":{"p":"squatting","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S140_A23":{"p":"squatting","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S140_A31":{"p":"squatting","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S140_A32":{"p":"squatting","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S140_A33":{"p":"squatting","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S140_A41":{"p":"squatting","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S140_A42":{"p":"squatting","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S140_A43":{"p":"squatting","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S210_A11":{"p":"all fours","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S210_A12":{"p":"all fours","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S210_A13":{"p":"all fours","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S210_A21":{"p":"all fours","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S210_A22":{"p":"all fours","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S210_A23":{"p":"all fours","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S210_A31":{"p":"all fours","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S210_A32":{"p":"all fours","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S210_A33":{"p":"all fours","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S210_A41":{"p":"all fours","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S210_A42":{"p":"all fours","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S210_A43":{"p":"all fours","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S220_A11":{"p":"bent over","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S220_A12":{"p":"bent over","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S220_A13":{"p":"bent over","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S220_A21":{"p":"bent over","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S220_A22":{"p":"bent over","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S220_A23":{"p":"bent over","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S220_A31":{"p":"bent over","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S220_A32":{"p":"bent over","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S220_A33":{"p":"bent over","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S220_A41":{"p":"bent over","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S220_A42":{"p":"bent over","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S220_A43":{"p":"bent over","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S230_A11":{"p":"top-down bottom-up","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S230_A12":{"p":"top-down bottom-up","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S230_A13":{"p":"top-down bottom-up","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S230_A21":{"p":"top-down bottom-up","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S230_A22":{"p":"top-down bottom-up","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S230_A23":{"p":"top-down bottom-up","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S230_A31":{"p":"top-down bottom-up","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S230_A32":{"p":"top-down bottom-up","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S230_A33":{"p":"top-down bottom-up","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S230_A41":{"p":"top-down bottom-up","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S230_A42":{"p":"top-down bottom-up","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S230_A43":{"p":"top-down bottom-up","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S310_A11":{"p":"on back","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S310_A12":{"p":"on back","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S310_A13":{"p":"on back","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S310_A21":{"p":"on back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S310_A22":{"p":"on back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S310_A23":{"p":"on back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S310_A31":{"p":"on back","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S310_A32":{"p":"on back","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S310_A33":{"p":"on back","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S310_A41":{"p":"on back","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S310_A42":{"p":"on back","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S310_A43":{"p":"on back","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S320_A11":{"p":"on side","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S320_A12":{"p":"on side","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S320_A13":{"p":"on side","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S320_A21":{"p":"on side","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S320_A22":{"p":"on side","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S320_A23":{"p":"on side","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S320_A31":{"p":"on side","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S320_A32":{"p":"on side","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S320_A33":{"p":"on side","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S320_A41":{"p":"on side","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S320_A42":{"p":"on side","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S320_A43":{"p":"on side","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S330_A11":{"p":"on stomach","h":"straight-on","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S330_A12":{"p":"on stomach","h":"straight-on","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S330_A13":{"p":"on stomach","h":"straight-on","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S330_A21":{"p":"on stomach","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A22":{"p":"on stomach","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A23":{"p":"on stomach","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A31":{"p":"on stomach","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A32":{"p":"on stomach","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A33":{"p":"on stomach","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A41":{"p":"on stomach","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A42":{"p":"on stomach","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S330_A43":{"p":"on stomach","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S420_A11":{"p":"spread eagle position","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S420_A12":{"p":"spread eagle position","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S420_A13":{"p":"spread eagle position","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S420_A21":{"p":"spread eagle position","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S420_A22":{"p":"spread eagle position","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S420_A23":{"p":"spread eagle position","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S420_A31":{"p":"spread eagle position","h":"from side","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S420_A32":{"p":"spread eagle position","h":"from side","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S420_A33":{"p":"spread eagle position","h":"from side","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S420_A41":{"p":"spread eagle position","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S420_A42":{"p":"spread eagle position","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S420_A43":{"p":"spread eagle position","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S440_A11":{"p":"hogtie","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S440_A12":{"p":"hogtie","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S440_A13":{"p":"hogtie","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S440_A21":{"p":"hogtie","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S440_A22":{"p":"hogtie","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S440_A23":{"p":"hogtie","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S440_A31":{"p":"hogtie","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S440_A32":{"p":"hogtie","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S440_A33":{"p":"hogtie","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S440_A41":{"p":"hogtie","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S440_A42":{"p":"hogtie","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S440_A43":{"p":"hogtie","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S111_A11":{"p":"standing + standing on one leg","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S111_A12":{"p":"standing + standing on one leg","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S111_A13":{"p":"standing + standing on one leg","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S111_A21":{"p":"standing + standing on one leg","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S111_A22":{"p":"standing + standing on one leg","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S111_A23":{"p":"standing + standing on one leg","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S111_A31":{"p":"standing + standing on one leg","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S111_A32":{"p":"standing + standing on one leg","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S111_A33":{"p":"standing + standing on one leg","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S111_A41":{"p":"standing + standing on one leg","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S111_A42":{"p":"standing + standing on one leg","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S111_A43":{"p":"standing + standing on one leg","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S112_A11":{"p":"standing + contrapposto","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S112_A12":{"p":"standing + contrapposto","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S112_A13":{"p":"standing + contrapposto","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S112_A21":{"p":"standing + contrapposto","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S112_A22":{"p":"standing + contrapposto","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S112_A23":{"p":"standing + contrapposto","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S112_A31":{"p":"standing + contrapposto","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S112_A32":{"p":"standing + contrapposto","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S112_A33":{"p":"standing + contrapposto","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S112_A41":{"p":"standing + contrapposto","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S112_A42":{"p":"standing + contrapposto","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S112_A43":{"p":"standing + contrapposto","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S114_A11":{"p":"standing + standing split","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S114_A12":{"p":"standing + standing split","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S114_A13":{"p":"standing + standing split","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S114_A21":{"p":"standing + standing split","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S114_A22":{"p":"standing + standing split","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S114_A23":{"p":"standing + standing split","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S114_A31":{"p":"standing + standing split","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S114_A32":{"p":"standing + standing split","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S114_A33":{"p":"standing + standing split","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S114_A41":{"p":"standing + standing split","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S114_A42":{"p":"standing + standing split","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S114_A43":{"p":"standing + standing split","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S115_A11":{"p":"standing + twisted torso","h":"straight-on","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S115_A12":{"p":"standing + twisted torso","h":"straight-on","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S115_A13":{"p":"standing + twisted torso","h":"straight-on","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S115_A21":{"p":"standing + twisted torso","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A22":{"p":"standing + twisted torso","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A23":{"p":"standing + twisted torso","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A31":{"p":"standing + twisted torso","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A32":{"p":"standing + twisted torso","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A33":{"p":"standing + twisted torso","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A41":{"p":"standing + twisted torso","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A42":{"p":"standing + twisted torso","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S115_A43":{"p":"standing + twisted torso","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S430_A11":{"p":"strappado","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S430_A12":{"p":"strappado","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S430_A13":{"p":"strappado","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S430_A21":{"p":"strappado","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S430_A22":{"p":"strappado","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S430_A23":{"p":"strappado","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S430_A31":{"p":"strappado","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S430_A32":{"p":"strappado","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S430_A33":{"p":"strappado","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S430_A41":{"p":"strappado","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S430_A42":{"p":"strappado","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S430_A43":{"p":"strappado","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S121_A11":{"p":"sitting + on chair","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S121_A12":{"p":"sitting + on chair","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S121_A13":{"p":"sitting + on chair","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S121_A21":{"p":"sitting + on chair","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S121_A22":{"p":"sitting + on chair","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S121_A23":{"p":"sitting + on chair","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S121_A31":{"p":"sitting + on chair","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S121_A32":{"p":"sitting + on chair","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S121_A33":{"p":"sitting + on chair","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S121_A41":{"p":"sitting + on chair","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S121_A42":{"p":"sitting + on chair","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S121_A43":{"p":"sitting + on chair","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S123_A11":{"p":"sitting + on ground","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S123_A12":{"p":"sitting + on ground","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S123_A13":{"p":"sitting + on ground","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S123_A21":{"p":"sitting + on ground","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S123_A22":{"p":"sitting + on ground","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S123_A23":{"p":"sitting + on ground","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S123_A31":{"p":"sitting + on ground","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S123_A32":{"p":"sitting + on ground","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S123_A33":{"p":"sitting + on ground","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S123_A41":{"p":"sitting + on ground","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S123_A42":{"p":"sitting + on ground","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S123_A43":{"p":"sitting + on ground","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S124_A11":{"p":"sitting + sitting on person","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S124_A12":{"p":"sitting + sitting on person","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S124_A13":{"p":"sitting + sitting on person","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S124_A21":{"p":"sitting + sitting on person","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S124_A22":{"p":"sitting + sitting on person","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S124_A23":{"p":"sitting + sitting on person","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S124_A31":{"p":"sitting + sitting on person","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S124_A32":{"p":"sitting + sitting on person","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S124_A33":{"p":"sitting + sitting on person","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S124_A41":{"p":"sitting + sitting on person","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S124_A42":{"p":"sitting + sitting on person","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S124_A43":{"p":"sitting + sitting on person","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S125_A11":{"p":"sitting + leaning forward","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A12":{"p":"sitting + leaning forward","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A13":{"p":"sitting + leaning forward","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A21":{"p":"sitting + leaning forward","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A22":{"p":"sitting + leaning forward","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A23":{"p":"sitting + leaning forward","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A31":{"p":"sitting + leaning forward","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A32":{"p":"sitting + leaning forward","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A33":{"p":"sitting + leaning forward","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A41":{"p":"sitting + leaning forward","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A42":{"p":"sitting + leaning forward","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S125_A43":{"p":"sitting + leaning forward","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A11":{"p":"sitting + leaning back","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A12":{"p":"sitting + leaning back","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A13":{"p":"sitting + leaning back","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A21":{"p":"sitting + leaning back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S126_A22":{"p":"sitting + leaning back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S126_A23":{"p":"sitting + leaning back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S126_A31":{"p":"sitting + leaning back","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A32":{"p":"sitting + leaning back","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A33":{"p":"sitting + leaning back","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A41":{"p":"sitting + leaning back","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A42":{"p":"sitting + leaning back","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S126_A43":{"p":"sitting + leaning back","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A11":{"p":"sitting + yokozuwari","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A12":{"p":"sitting + yokozuwari","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A13":{"p":"sitting + yokozuwari","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A21":{"p":"sitting + yokozuwari","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A22":{"p":"sitting + yokozuwari","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A23":{"p":"sitting + yokozuwari","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A31":{"p":"sitting + yokozuwari","h":"from side","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S127_A32":{"p":"sitting + yokozuwari","h":"from side","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S127_A33":{"p":"sitting + yokozuwari","h":"from side","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S127_A41":{"p":"sitting + yokozuwari","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A42":{"p":"sitting + yokozuwari","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S127_A43":{"p":"sitting + yokozuwari","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A11":{"p":"sitting + sitting backwards","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A12":{"p":"sitting + sitting backwards","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A13":{"p":"sitting + sitting backwards","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A21":{"p":"sitting + sitting backwards","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A22":{"p":"sitting + sitting backwards","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A23":{"p":"sitting + sitting backwards","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A31":{"p":"sitting + sitting backwards","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A32":{"p":"sitting + sitting backwards","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A33":{"p":"sitting + sitting backwards","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A41":{"p":"sitting + sitting backwards","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A42":{"p":"sitting + sitting backwards","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S129_A43":{"p":"sitting + sitting backwards","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S131_A11":{"p":"kneeling + seiza","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S131_A12":{"p":"kneeling + seiza","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S131_A13":{"p":"kneeling + seiza","h":"straight-on","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S131_A21":{"p":"kneeling + seiza","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S131_A22":{"p":"kneeling + seiza","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S131_A23":{"p":"kneeling + seiza","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S131_A31":{"p":"kneeling + seiza","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S131_A32":{"p":"kneeling + seiza","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S131_A33":{"p":"kneeling + seiza","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S131_A41":{"p":"kneeling + seiza","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S131_A42":{"p":"kneeling + seiza","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S131_A43":{"p":"kneeling + seiza","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S132_A11":{"p":"kneeling + wariza","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S132_A12":{"p":"kneeling + wariza","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S132_A13":{"p":"kneeling + wariza","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S132_A21":{"p":"kneeling + wariza","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S132_A22":{"p":"kneeling + wariza","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S132_A23":{"p":"kneeling + wariza","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S132_A31":{"p":"kneeling + wariza","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S132_A32":{"p":"kneeling + wariza","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S132_A33":{"p":"kneeling + wariza","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S132_A41":{"p":"kneeling + wariza","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S132_A42":{"p":"kneeling + wariza","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S132_A43":{"p":"kneeling + wariza","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S133_A11":{"p":"kneeling + on one knee","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S133_A12":{"p":"kneeling + on one knee","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S133_A13":{"p":"kneeling + on one knee","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S133_A21":{"p":"kneeling + on one knee","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S133_A22":{"p":"kneeling + on one knee","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S133_A23":{"p":"kneeling + on one knee","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S133_A31":{"p":"kneeling + on one knee","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S133_A32":{"p":"kneeling + on one knee","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S133_A33":{"p":"kneeling + on one knee","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S133_A41":{"p":"kneeling + on one knee","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S133_A42":{"p":"kneeling + on one knee","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S133_A43":{"p":"kneeling + on one knee","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S134_A11":{"p":"kneeling + dogeza","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S134_A12":{"p":"kneeling + dogeza","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S134_A13":{"p":"kneeling + dogeza","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S134_A21":{"p":"kneeling + dogeza","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S134_A22":{"p":"kneeling + dogeza","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S134_A23":{"p":"kneeling + dogeza","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S134_A31":{"p":"kneeling + dogeza","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S134_A32":{"p":"kneeling + dogeza","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S134_A33":{"p":"kneeling + dogeza","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S134_A41":{"p":"kneeling + dogeza","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S134_A42":{"p":"kneeling + dogeza","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S134_A43":{"p":"kneeling + dogeza","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S135_A11":{"p":"kneeling + leaning forward","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A12":{"p":"kneeling + leaning forward","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A13":{"p":"kneeling + leaning forward","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A21":{"p":"kneeling + leaning forward","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A22":{"p":"kneeling + leaning forward","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A23":{"p":"kneeling + leaning forward","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A31":{"p":"kneeling + leaning forward","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A32":{"p":"kneeling + leaning forward","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A33":{"p":"kneeling + leaning forward","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A41":{"p":"kneeling + leaning forward","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A42":{"p":"kneeling + leaning forward","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S135_A43":{"p":"kneeling + leaning forward","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A11":{"p":"kneeling + leaning back","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A12":{"p":"kneeling + leaning back","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A13":{"p":"kneeling + leaning back","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A21":{"p":"kneeling + leaning back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S136_A22":{"p":"kneeling + leaning back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S136_A23":{"p":"kneeling + leaning back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S136_A31":{"p":"kneeling + leaning back","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A32":{"p":"kneeling + leaning back","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A33":{"p":"kneeling + leaning back","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A41":{"p":"kneeling + leaning back","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A42":{"p":"kneeling + leaning back","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S136_A43":{"p":"kneeling + leaning back","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S141_A11":{"p":"squatting + frogtie","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S141_A12":{"p":"squatting + frogtie","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S141_A13":{"p":"squatting + frogtie","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S141_A21":{"p":"squatting + frogtie","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S141_A22":{"p":"squatting + frogtie","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S141_A23":{"p":"squatting + frogtie","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S141_A31":{"p":"squatting + frogtie","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S141_A32":{"p":"squatting + frogtie","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S141_A33":{"p":"squatting + frogtie","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S141_A41":{"p":"squatting + frogtie","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S141_A42":{"p":"squatting + frogtie","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S141_A43":{"p":"squatting + frogtie","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S142_A11":{"p":"squatting + leaning forward","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A12":{"p":"squatting + leaning forward","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A13":{"p":"squatting + leaning forward","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A21":{"p":"squatting + leaning forward","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A22":{"p":"squatting + leaning forward","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A23":{"p":"squatting + leaning forward","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A31":{"p":"squatting + leaning forward","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A32":{"p":"squatting + leaning forward","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A33":{"p":"squatting + leaning forward","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A41":{"p":"squatting + leaning forward","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A42":{"p":"squatting + leaning forward","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S142_A43":{"p":"squatting + leaning forward","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A11":{"p":"squatting + leaning back","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A12":{"p":"squatting + leaning back","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A13":{"p":"squatting + leaning back","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A21":{"p":"squatting + leaning back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S143_A22":{"p":"squatting + leaning back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S143_A23":{"p":"squatting + leaning back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S143_A31":{"p":"squatting + leaning back","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A32":{"p":"squatting + leaning back","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A33":{"p":"squatting + leaning back","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A41":{"p":"squatting + leaning back","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A42":{"p":"squatting + leaning back","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S143_A43":{"p":"squatting + leaning back","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S240_A11":{"p":"arched back","h":"straight-on","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A12":{"p":"arched back","h":"straight-on","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A13":{"p":"arched back","h":"straight-on","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A21":{"p":"arched back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A22":{"p":"arched back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A23":{"p":"arched back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S240_A31":{"p":"arched back","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S240_A32":{"p":"arched back","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S240_A33":{"p":"arched back","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S240_A41":{"p":"arched back","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S240_A42":{"p":"arched back","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S240_A43":{"p":"arched back","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S311_A11":{"p":"on back + folded","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S311_A12":{"p":"on back + folded","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S311_A13":{"p":"on back + folded","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S311_A21":{"p":"on back + folded","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S311_A22":{"p":"on back + folded","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S311_A23":{"p":"on back + folded","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S311_A31":{"p":"on back + folded","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S311_A32":{"p":"on back + folded","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S311_A33":{"p":"on back + folded","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S311_A41":{"p":"on back + folded","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S311_A42":{"p":"on back + folded","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S311_A43":{"p":"on back + folded","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S312_A11":{"p":"on back + reclining","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S312_A12":{"p":"on back + reclining","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S312_A13":{"p":"on back + reclining","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S312_A21":{"p":"on back + reclining","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S312_A22":{"p":"on back + reclining","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S312_A23":{"p":"on back + reclining","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S312_A31":{"p":"on back + reclining","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S312_A32":{"p":"on back + reclining","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S312_A33":{"p":"on back + reclining","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S312_A41":{"p":"on back + reclining","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S312_A42":{"p":"on back + reclining","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S312_A43":{"p":"on back + reclining","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S331_A11":{"p":"on stomach + the pose","h":"straight-on","v":"eye angle","c":"unreviewed","n":"","verdict":""},"S331_A12":{"p":"on stomach + the pose","h":"straight-on","v":"from above","c":"unreviewed","n":"","verdict":""},"S331_A13":{"p":"on stomach + the pose","h":"straight-on","v":"from below","c":"unreviewed","n":"","verdict":""},"S331_A21":{"p":"on stomach + the pose","h":"from behind","v":"eye angle","c":"unreviewed","n":"","verdict":""},"S331_A22":{"p":"on stomach + the pose","h":"from behind","v":"from above","c":"unreviewed","n":"","verdict":""},"S331_A23":{"p":"on stomach + the pose","h":"from behind","v":"from below","c":"unreviewed","n":"","verdict":""},"S331_A31":{"p":"on stomach + the pose","h":"from side","v":"eye angle","c":"unreviewed","n":"","verdict":""},"S331_A32":{"p":"on stomach + the pose","h":"from side","v":"from above","c":"unreviewed","n":"","verdict":""},"S331_A33":{"p":"on stomach + the pose","h":"from side","v":"from below","c":"unreviewed","n":"","verdict":""},"S331_A41":{"p":"on stomach + the pose","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"","verdict":""},"S331_A42":{"p":"on stomach + the pose","h":"three quarter view","v":"from above","c":"unreviewed","n":"","verdict":""},"S331_A43":{"p":"on stomach + the pose","h":"three quarter view","v":"from below","c":"unreviewed","n":"","verdict":""},"S321_A11":{"p":"on side + fetal position","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S321_A12":{"p":"on side + fetal position","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S321_A13":{"p":"on side + fetal position","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S321_A21":{"p":"on side + fetal position","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S321_A22":{"p":"on side + fetal position","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S321_A23":{"p":"on side + fetal position","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S321_A31":{"p":"on side + fetal position","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S321_A32":{"p":"on side + fetal position","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S321_A33":{"p":"on side + fetal position","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S321_A41":{"p":"on side + fetal position","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S321_A42":{"p":"on side + fetal position","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S321_A43":{"p":"on side + fetal position","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S322_A11":{"p":"on side + knees to chest","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S322_A12":{"p":"on side + knees to chest","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S322_A13":{"p":"on side + knees to chest","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S322_A21":{"p":"on side + knees to chest","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S322_A22":{"p":"on side + knees to chest","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S322_A23":{"p":"on side + knees to chest","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S322_A31":{"p":"on side + knees to chest","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S322_A32":{"p":"on side + knees to chest","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S322_A33":{"p":"on side + knees to chest","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S322_A41":{"p":"on side + knees to chest","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S322_A42":{"p":"on side + knees to chest","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S322_A43":{"p":"on side + knees to chest","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S410_A11":{"p":"suspension","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"S410_A12":{"p":"suspension","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"S410_A13":{"p":"suspension","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"S410_A21":{"p":"suspension","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"S410_A22":{"p":"suspension","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"S410_A23":{"p":"suspension","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"S410_A31":{"p":"suspension","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"S410_A32":{"p":"suspension","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"S410_A33":{"p":"suspension","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"S410_A41":{"p":"suspension","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"S410_A42":{"p":"suspension","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"S410_A43":{"p":"suspension","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"S510_A11":{"p":"shoulder carry","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A12":{"p":"shoulder carry","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A13":{"p":"shoulder carry","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A21":{"p":"shoulder carry","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A22":{"p":"shoulder carry","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A23":{"p":"shoulder carry","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A31":{"p":"shoulder carry","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A32":{"p":"shoulder carry","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A33":{"p":"shoulder carry","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A41":{"p":"shoulder carry","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A42":{"p":"shoulder carry","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S510_A43":{"p":"shoulder carry","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A11":{"p":"piggyback","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A12":{"p":"piggyback","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A13":{"p":"piggyback","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A21":{"p":"piggyback","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A22":{"p":"piggyback","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A23":{"p":"piggyback","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A31":{"p":"piggyback","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A32":{"p":"piggyback","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A33":{"p":"piggyback","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A41":{"p":"piggyback","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A42":{"p":"piggyback","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S520_A43":{"p":"piggyback","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A11":{"p":"princess carry","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A12":{"p":"princess carry","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A13":{"p":"princess carry","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A21":{"p":"princess carry","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S530_A22":{"p":"princess carry","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S530_A23":{"p":"princess carry","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S530_A31":{"p":"princess carry","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A32":{"p":"princess carry","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A33":{"p":"princess carry","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A41":{"p":"princess carry","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A42":{"p":"princess carry","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S530_A43":{"p":"princess carry","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A11":{"p":"carrying person","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A12":{"p":"carrying person","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A13":{"p":"carrying person","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A21":{"p":"carrying person","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A22":{"p":"carrying person","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A23":{"p":"carrying person","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A31":{"p":"carrying person","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A32":{"p":"carrying person","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A33":{"p":"carrying person","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A41":{"p":"carrying person","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A42":{"p":"carrying person","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S540_A43":{"p":"carrying person","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A11":{"p":"hanging","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A12":{"p":"hanging","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A13":{"p":"hanging","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A21":{"p":"hanging","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A22":{"p":"hanging","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A23":{"p":"hanging","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A31":{"p":"hanging","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A32":{"p":"hanging","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A33":{"p":"hanging","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A41":{"p":"hanging","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A42":{"p":"hanging","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S550_A43":{"p":"hanging","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A11":{"p":"lifting person","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A12":{"p":"lifting person","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A13":{"p":"lifting person","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A21":{"p":"lifting person","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A22":{"p":"lifting person","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A23":{"p":"lifting person","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A31":{"p":"lifting person","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A32":{"p":"lifting person","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A33":{"p":"lifting person","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A41":{"p":"lifting person","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A42":{"p":"lifting person","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S560_A43":{"p":"lifting person","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A11":{"p":"full nelson","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A12":{"p":"full nelson","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A13":{"p":"full nelson","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A21":{"p":"full nelson","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"S570_A22":{"p":"full nelson","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"S570_A23":{"p":"full nelson","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"S570_A31":{"p":"full nelson","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A32":{"p":"full nelson","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A33":{"p":"full nelson","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A41":{"p":"full nelson","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A42":{"p":"full nelson","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"S570_A43":{"p":"full nelson","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X250_A11":{"p":"suspended congress","h":"straight-on","v":"eye angle","c":"ok","n":"pov필요","verdict":"p"},"X250_A12":{"p":"suspended congress","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X250_A13":{"p":"suspended congress","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X250_A21":{"p":"suspended congress","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X250_A22":{"p":"suspended congress","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X250_A23":{"p":"suspended congress","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X250_A31":{"p":"suspended congress","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X250_A32":{"p":"suspended congress","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X250_A33":{"p":"suspended congress","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X250_A41":{"p":"suspended congress","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X250_A42":{"p":"suspended congress","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X250_A43":{"p":"suspended congress","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X260_A11":{"p":"reverse suspended congress","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X260_A12":{"p":"reverse suspended congress","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X260_A13":{"p":"reverse suspended congress","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X260_A21":{"p":"reverse suspended congress","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"X260_A22":{"p":"reverse suspended congress","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"X260_A23":{"p":"reverse suspended congress","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"X260_A31":{"p":"reverse suspended congress","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X260_A32":{"p":"reverse suspended congress","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X260_A33":{"p":"reverse suspended congress","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X260_A41":{"p":"reverse suspended congress","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X260_A42":{"p":"reverse suspended congress","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X260_A43":{"p":"reverse suspended congress","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X110_A11":{"p":"standing doggystyle","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X110_A12":{"p":"standing doggystyle","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X110_A13":{"p":"standing doggystyle","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X110_A21":{"p":"standing doggystyle","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X110_A22":{"p":"standing doggystyle","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X110_A23":{"p":"standing doggystyle","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X110_A31":{"p":"standing doggystyle","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X110_A32":{"p":"standing doggystyle","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X110_A33":{"p":"standing doggystyle","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X110_A41":{"p":"standing doggystyle","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X110_A42":{"p":"standing doggystyle","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X110_A43":{"p":"standing doggystyle","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X130_A11":{"p":"standing sex","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X130_A12":{"p":"standing sex","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X130_A13":{"p":"standing sex","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X130_A21":{"p":"standing sex","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X130_A22":{"p":"standing sex","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X130_A23":{"p":"standing sex","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X130_A31":{"p":"standing sex","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X130_A32":{"p":"standing sex","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X130_A33":{"p":"standing sex","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X130_A41":{"p":"standing sex","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X130_A42":{"p":"standing sex","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X130_A43":{"p":"standing sex","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X210_A11":{"p":"cowgirl position","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X210_A12":{"p":"cowgirl position","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X210_A13":{"p":"cowgirl position","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X210_A21":{"p":"cowgirl position","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X210_A22":{"p":"cowgirl position","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X210_A23":{"p":"cowgirl position","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X210_A31":{"p":"cowgirl position","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X210_A32":{"p":"cowgirl position","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X210_A33":{"p":"cowgirl position","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X210_A41":{"p":"cowgirl position","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X210_A42":{"p":"cowgirl position","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X210_A43":{"p":"cowgirl position","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X211_A11":{"p":"cowgirl position + leaning forward","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A12":{"p":"cowgirl position + leaning forward","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A13":{"p":"cowgirl position + leaning forward","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A21":{"p":"cowgirl position + leaning forward","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A22":{"p":"cowgirl position + leaning forward","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A23":{"p":"cowgirl position + leaning forward","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A31":{"p":"cowgirl position + leaning forward","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A32":{"p":"cowgirl position + leaning forward","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A33":{"p":"cowgirl position + leaning forward","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A41":{"p":"cowgirl position + leaning forward","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A42":{"p":"cowgirl position + leaning forward","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X211_A43":{"p":"cowgirl position + leaning forward","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A11":{"p":"cowgirl position + leaning back","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A12":{"p":"cowgirl position + leaning back","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A13":{"p":"cowgirl position + leaning back","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A21":{"p":"cowgirl position + leaning back","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"X212_A22":{"p":"cowgirl position + leaning back","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"X212_A23":{"p":"cowgirl position + leaning back","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"X212_A31":{"p":"cowgirl position + leaning back","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A32":{"p":"cowgirl position + leaning back","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A33":{"p":"cowgirl position + leaning back","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A41":{"p":"cowgirl position + leaning back","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A42":{"p":"cowgirl position + leaning back","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X212_A43":{"p":"cowgirl position + leaning back","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X220_A11":{"p":"reverse cowgirl position","h":"straight-on","v":"eye angle","c":"ok","n":"grabbing from behind 필요","verdict":"p"},"X220_A12":{"p":"reverse cowgirl position","h":"straight-on","v":"from above","c":"ok","n":"grabbing from behind 필요","verdict":"p"},"X220_A13":{"p":"reverse cowgirl position","h":"straight-on","v":"from below","c":"ok","n":"grabbing from behind 필요","verdict":"p"},"X220_A21":{"p":"reverse cowgirl position","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X220_A22":{"p":"reverse cowgirl position","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X220_A23":{"p":"reverse cowgirl position","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X220_A31":{"p":"reverse cowgirl position","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X220_A32":{"p":"reverse cowgirl position","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X220_A33":{"p":"reverse cowgirl position","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X220_A41":{"p":"reverse cowgirl position","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X220_A42":{"p":"reverse cowgirl position","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X220_A43":{"p":"reverse cowgirl position","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X221_A11":{"p":"reverse cowgirl position + leaning forward","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A12":{"p":"reverse cowgirl position + leaning forward","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A13":{"p":"reverse cowgirl position + leaning forward","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A21":{"p":"reverse cowgirl position + leaning forward","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A22":{"p":"reverse cowgirl position + leaning forward","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A23":{"p":"reverse cowgirl position + leaning forward","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A31":{"p":"reverse cowgirl position + leaning forward","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A32":{"p":"reverse cowgirl position + leaning forward","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A33":{"p":"reverse cowgirl position + leaning forward","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A41":{"p":"reverse cowgirl position + leaning forward","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A42":{"p":"reverse cowgirl position + leaning forward","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X221_A43":{"p":"reverse cowgirl position + leaning forward","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A11":{"p":"reverse cowgirl position + leaning back","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A12":{"p":"reverse cowgirl position + leaning back","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A13":{"p":"reverse cowgirl position + leaning back","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A21":{"p":"reverse cowgirl position + leaning back","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A22":{"p":"reverse cowgirl position + leaning back","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A23":{"p":"reverse cowgirl position + leaning back","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A31":{"p":"reverse cowgirl position + leaning back","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A32":{"p":"reverse cowgirl position + leaning back","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A33":{"p":"reverse cowgirl position + leaning back","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A41":{"p":"reverse cowgirl position + leaning back","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A42":{"p":"reverse cowgirl position + leaning back","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X222_A43":{"p":"reverse cowgirl position + leaning back","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X230_A11":{"p":"squatting cowgirl position","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X230_A12":{"p":"squatting cowgirl position","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X230_A13":{"p":"squatting cowgirl position","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X230_A21":{"p":"squatting cowgirl position","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X230_A22":{"p":"squatting cowgirl position","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X230_A23":{"p":"squatting cowgirl position","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X230_A31":{"p":"squatting cowgirl position","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X230_A32":{"p":"squatting cowgirl position","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X230_A33":{"p":"squatting cowgirl position","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X230_A41":{"p":"squatting cowgirl position","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X230_A42":{"p":"squatting cowgirl position","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X230_A43":{"p":"squatting cowgirl position","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X240_A11":{"p":"dildo riding","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X240_A12":{"p":"dildo riding","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X240_A13":{"p":"dildo riding","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X240_A21":{"p":"dildo riding","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X240_A22":{"p":"dildo riding","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X240_A23":{"p":"dildo riding","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X240_A31":{"p":"dildo riding","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X240_A32":{"p":"dildo riding","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X240_A33":{"p":"dildo riding","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X240_A41":{"p":"dildo riding","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X240_A42":{"p":"dildo riding","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X240_A43":{"p":"dildo riding","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X270_A11":{"p":"upright straddle","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X270_A12":{"p":"upright straddle","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X270_A13":{"p":"upright straddle","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X270_A21":{"p":"upright straddle","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X270_A22":{"p":"upright straddle","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X270_A23":{"p":"upright straddle","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X270_A31":{"p":"upright straddle","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X270_A32":{"p":"upright straddle","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X270_A33":{"p":"upright straddle","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X270_A41":{"p":"upright straddle","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X270_A42":{"p":"upright straddle","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X270_A43":{"p":"upright straddle","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X280_A11":{"p":"reverse upright straddle","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X280_A12":{"p":"reverse upright straddle","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X280_A13":{"p":"reverse upright straddle","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X280_A21":{"p":"reverse upright straddle","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X280_A22":{"p":"reverse upright straddle","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X280_A23":{"p":"reverse upright straddle","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X280_A31":{"p":"reverse upright straddle","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X280_A32":{"p":"reverse upright straddle","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X280_A33":{"p":"reverse upright straddle","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X280_A41":{"p":"reverse upright straddle","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X280_A42":{"p":"reverse upright straddle","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X280_A43":{"p":"reverse upright straddle","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X310_A11":{"p":"doggystyle","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X310_A12":{"p":"doggystyle","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X310_A13":{"p":"doggystyle","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X310_A21":{"p":"doggystyle","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X310_A22":{"p":"doggystyle","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X310_A23":{"p":"doggystyle","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X310_A31":{"p":"doggystyle","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X310_A32":{"p":"doggystyle","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X310_A33":{"p":"doggystyle","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X310_A41":{"p":"doggystyle","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X310_A42":{"p":"doggystyle","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X310_A43":{"p":"doggystyle","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X320_A11":{"p":"prone bone","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X320_A12":{"p":"prone bone","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X320_A13":{"p":"prone bone","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X320_A21":{"p":"prone bone","h":"from behind","v":"eye angle","c":"ok","n":"","verdict":"p"},"X320_A22":{"p":"prone bone","h":"from behind","v":"from above","c":"ok","n":"","verdict":"p"},"X320_A23":{"p":"prone bone","h":"from behind","v":"from below","c":"ok","n":"","verdict":"p"},"X320_A31":{"p":"prone bone","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X320_A32":{"p":"prone bone","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X320_A33":{"p":"prone bone","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X320_A41":{"p":"prone bone","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X320_A42":{"p":"prone bone","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X320_A43":{"p":"prone bone","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X330_A11":{"p":"69","h":"straight-on","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A12":{"p":"69","h":"straight-on","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A13":{"p":"69","h":"straight-on","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A21":{"p":"69","h":"from behind","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A22":{"p":"69","h":"from behind","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A23":{"p":"69","h":"from behind","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A31":{"p":"69","h":"from side","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A32":{"p":"69","h":"from side","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A33":{"p":"69","h":"from side","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A41":{"p":"69","h":"three quarter view","v":"eye angle","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A42":{"p":"69","h":"three quarter view","v":"from above","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X330_A43":{"p":"69","h":"three quarter view","v":"from below","c":"unreviewed","n":"신규 · 미검증","verdict":""},"X410_A11":{"p":"missionary","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X410_A12":{"p":"missionary","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X410_A13":{"p":"missionary","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X410_A21":{"p":"missionary","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"X410_A22":{"p":"missionary","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"X410_A23":{"p":"missionary","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"X410_A31":{"p":"missionary","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X410_A32":{"p":"missionary","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X410_A33":{"p":"missionary","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X410_A41":{"p":"missionary","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X410_A42":{"p":"missionary","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X410_A43":{"p":"missionary","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X420_A11":{"p":"mating press","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X420_A12":{"p":"mating press","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X420_A13":{"p":"mating press","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X420_A21":{"p":"mating press","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"X420_A22":{"p":"mating press","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"X420_A23":{"p":"mating press","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"X420_A31":{"p":"mating press","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X420_A32":{"p":"mating press","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X420_A33":{"p":"mating press","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X420_A41":{"p":"mating press","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X420_A42":{"p":"mating press","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X420_A43":{"p":"mating press","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"},"X430_A11":{"p":"spooning","h":"straight-on","v":"eye angle","c":"ok","n":"","verdict":"p"},"X430_A12":{"p":"spooning","h":"straight-on","v":"from above","c":"ok","n":"","verdict":"p"},"X430_A13":{"p":"spooning","h":"straight-on","v":"from below","c":"ok","n":"","verdict":"p"},"X430_A21":{"p":"spooning","h":"from behind","v":"eye angle","c":"incompatible","n":"호환불가","verdict":"x"},"X430_A22":{"p":"spooning","h":"from behind","v":"from above","c":"incompatible","n":"호환불가","verdict":"x"},"X430_A23":{"p":"spooning","h":"from behind","v":"from below","c":"incompatible","n":"호환불가","verdict":"x"},"X430_A31":{"p":"spooning","h":"from side","v":"eye angle","c":"ok","n":"","verdict":"p"},"X430_A32":{"p":"spooning","h":"from side","v":"from above","c":"ok","n":"","verdict":"p"},"X430_A33":{"p":"spooning","h":"from side","v":"from below","c":"ok","n":"","verdict":"p"},"X430_A41":{"p":"spooning","h":"three quarter view","v":"eye angle","c":"ok","n":"","verdict":"p"},"X430_A42":{"p":"spooning","h":"three quarter view","v":"from above","c":"ok","n":"","verdict":"p"},"X430_A43":{"p":"spooning","h":"three quarter view","v":"from below","c":"ok","n":"","verdict":"p"}};

    const EXAMPLE_POSE_DATA = JSON.parse(document.getElementById("poseCatalogData").textContent);
    const EXAMPLE_POSE_CATALOG = EXAMPLE_POSE_DATA.poses;
    const EXAMPLE_POSE_GROUPS = EXAMPLE_POSE_DATA.groups;
    const EXAMPLE_POSE_ALIASES = EXAMPLE_POSE_DATA.aliases;

    const EXAMPLE_STANDALONE_BASE_CODES = {"standing": "S110", "sitting": "S120", "kneeling": "S130", "squatting": "S140", "all fours": "S210", "bent over": "S220", "top-down bottom-up": "S230", "on back": "S310", "on side": "S320", "on stomach": "S330", "spread eagle position": "S420", "hogtie": "S440", "strappado": "S430", "arched back": "S240", "suspension": "S410", "shoulder carry": "S510", "piggyback": "S520", "princess carry": "S530", "carrying person": "S540", "hanging": "S550", "lifting person": "S560", "full nelson": "S570"};

    const EXAMPLE_DETAIL_CODES = {"standing": {"standing on one leg": "S111", "contrapposto": "S112", "standing split": "S114", "twisted torso": "S115"}, "sitting": {"on chair": "S121", "on ground": "S123", "sitting on person": "S124", "leaning forward": "S125", "leaning back": "S126", "yokozuwari": "S127", "sitting backwards": "S129"}, "kneeling": {"seiza": "S131", "wariza": "S132", "on one knee": "S133", "dogeza": "S134", "leaning forward": "S135", "leaning back": "S136"}, "squatting": {"frogtie": "S141", "leaning forward": "S142", "leaning back": "S143"}, "on back": {"folded": "S311", "reclining": "S312"}, "on stomach": {"the pose": "S331"}, "on side": {"fetal position": "S321", "knees to chest": "S322"}};

    const EXAMPLE_POSITION_CODES = {"suspended congress": "X250", "reverse suspended congress": "X260", "standing doggystyle": "X110", "standing sex": "X130", "cowgirl position": "X210", "reverse cowgirl position": "X220", "squatting cowgirl position": "X230", "dildo riding": "X240", "upright straddle": "X270", "reverse upright straddle": "X280", "doggystyle": "X310", "prone bone": "X320", "69": "X330", "missionary": "X410", "mating press": "X420", "spooning": "X430"};

    const EXAMPLE_HORIZONTAL_ANGLE_CODES = {"three quarter view":4,"from behind":2,"from side":3,"straight-on":1};

    const EXAMPLE_VERTICAL_ANGLE_CODES = {
      "from above": 2,
      "from below": 3,
    };

    const EXAMPLE_BASIC_POSE_TAGS = Object.keys(EXAMPLE_STANDALONE_BASE_CODES);
    const EXAMPLE_DETAIL_PARENT_BY_TAG = {};
    Object.entries(EXAMPLE_DETAIL_CODES).forEach(([parentTag, children]) => {
      Object.keys(children).forEach((childTag) => {
        EXAMPLE_DETAIL_PARENT_BY_TAG[normalizeTag(childTag)] = parentTag;
      });
    });

    

    

    

    

    

    

    

    

    let exampleAnchorSyncTimer = null;

    

    

    

    

    

    

    

    

    

    

    

    
    

    

    

    

    

    document.querySelectorAll("[data-setting-key]").forEach((el) => {
      el.addEventListener("change", () => {
        const key = el.dataset.settingKey;
        let value = el.type === "checkbox" ? el.checked : el.value;
        if (["keypointScale","sourcePreloadCount","imageCacheSize","seVolume","comfyFixedSeed","comfyCfg","comfySteps","comfySizeScale","comfyBatchCount",
          "comfyLora1Weight","comfyLora2Weight","comfyLora3Weight","comfyLora4Weight","comfyLora5Weight","comfyLora6Weight"].includes(key)) value = Number(value);
        setUserSetting(key, value);
      });
    });

    tagTranslateToggle?.addEventListener("change", () => setUserSetting("translateTags", tagTranslateToggle.checked));

    refreshTagTextNodes();
    scheduleRecommendations();

    /* =========================================================================
       이미지 폴더 로드 / 좌우 전환 / 이미지별 상태 저장
       ========================================================================= */
    const folderInput = document.getElementById("folderInput");
    const openFolderBtn = document.getElementById("openFolderBtn");
    const previewImg = document.getElementById("previewImg");
    const emptyHint = document.getElementById("emptyHint");
    const navRow = document.getElementById("navRow");
    const idxLabel = document.getElementById("idxLabel");
    const navSliderRow = document.getElementById("navSliderRow");
    const imageSeek = document.getElementById("imageSeek");
    const seekHint = document.getElementById("seekHint");
    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");
    const filenameTag = document.getElementById("filenameTag");
    const saveBtn = document.getElementById("saveBtn");
    const comfyRunBtn = document.getElementById("comfyRunBtn");
    const workflowExportBtn = document.getElementById("workflowExportBtn");
    const autoCopyBtn = document.getElementById("autoCopyBtn");
    const globalRecommendSearchInput = document.getElementById("globalRecommendSearchInput");
    const categoryRecommendSearchInput = document.getElementById("categoryRecommendSearchInput");
    const categoryRecommendTags = document.getElementById("categoryRecommendTags");
    const categoryRecommendStatus = document.getElementById("categoryRecommendStatus");
    const characterRecommendControls = document.getElementById("characterRecommendControls");
    const characterRecommendControlsBody = document.getElementById("characterRecommendControlsBody");
    const categoryFilterButtons = document.getElementById("categoryFilterButtons");
    const imageSidebar = document.getElementById("imageSidebar");
    const customTagsSidebar = document.getElementById("customTagsSidebar");
    const imageSidebarToggle = document.getElementById("imageSidebarToggle");
    const customTagsOpenBtn = document.getElementById("customTagsOpenBtn");
    const allCardsOpenBtn = document.getElementById("allCardsOpenBtn");
    const allCardsSidebar = document.getElementById("allCardsSidebar");
    const exampleImg = document.getElementById("exampleImg");
    const exampleAnchorCanvas = document.getElementById("exampleAnchorCanvas");
    const exampleStage = document.getElementById("exampleStage");
    const exampleEmpty = document.getElementById("exampleEmpty");
    const exampleCode = document.getElementById("exampleCode");
    const exampleMetaBox = document.getElementById("exampleMetaBox");
    const exampleMetaPose = document.getElementById("exampleMetaPose");
    const exampleMetaHorizontal = document.getElementById("exampleMetaHorizontal");
    const exampleMetaVertical = document.getElementById("exampleMetaVertical");
    const exampleMetaHorizontalRow = document.getElementById("exampleMetaHorizontalRow");
    const exampleMetaVerticalRow = document.getElementById("exampleMetaVerticalRow");
    const exampleAnchorLegend = document.getElementById("exampleAnchorLegend");
    const exampleAnchorHint = document.getElementById("exampleAnchorHint");
    const noDepthToggleWrap = document.getElementById("noDepthToggleWrap");
    const noDepthToggle = document.getElementById("noDepthToggle");
    const settingsOpenBtn = document.getElementById("settingsOpenBtn");
    const settingsBackdrop = document.getElementById("settingsBackdrop");
    const settingsCloseBtn = document.getElementById("settingsCloseBtn");
    const settingsResetBtn = document.getElementById("settingsResetBtn");
    const comfySettingsOpenBtn = document.getElementById("comfySettingsOpenBtn");
    const imageGenRailBtn = document.getElementById("imageGenRailBtn");
    const comfySettingsBackdrop = document.getElementById("comfySettingsBackdrop");
    const comfySettingsCloseBtn = document.getElementById("comfySettingsCloseBtn");
    const comfyBridgeStatus = document.getElementById("comfyBridgeStatus");
    const generationPreviewPanel = document.getElementById("generationPreviewPanel");
    const customPromptTopEl = document.getElementById("customPromptTop");
    const customPromptCharacterEl = document.getElementById("customPromptCharacter");
    const customPromptExtraEl = document.getElementById("customPromptExtra");
    const customPromptBottomEl = document.getElementById("customPromptBottom");
    const customPresetSelect = document.getElementById("customPresetSelect");
    const customPresetNameInput = document.getElementById("customPresetNameInput");
    const customPresetSaveBtn = document.getElementById("customPresetSaveBtn");
    const customPresetLoadBtn = document.getElementById("customPresetLoadBtn");
    const customPresetDeleteBtn = document.getElementById("customPresetDeleteBtn");
    const generationPreviewStatus = document.getElementById("generationPreviewStatus");
    const generationPreviewMain = document.getElementById("generationPreviewMain");
    const generationPreviewThumbs = document.getElementById("generationPreviewThumbs");
    const imageWorkspace = document.getElementById("imageWorkspace");
    const exampleFocusToggle = document.getElementById("exampleFocusToggle");
    const assemblyViewBtn = document.getElementById("assemblyViewBtn");
    const autoPromptViewBtn = document.getElementById("autoPromptViewBtn");
    const assemblyViewPanel = document.getElementById("assemblyViewPanel");
    const autoPromptViewPanel = document.getElementById("autoPromptViewPanel");
    const assemblyAutoActions = document.getElementById("assemblyAutoActions");

    let exampleFocusMode = false;
    let workbenchViewMode = "assembly";
    let exampleLayoutObserver = null;

    

    

    

    let imageFiles = [];
    let textFilesByPath = {};
    let recognizedTagsByFilename = {};
    let currentRecognizedTags = [];
    let currentAutoPromptItems = [];
    let currentIndex = -1;
    let currentFilename = null;
    let currentObjectUrl = null;
    const sourcePreviewUrlCache = new Map();
    const sourcePreviewWarmCache = new Map();
    
    let selectedDirectoryHandle = null;
    let fileRelativePathMap = new WeakMap();
    let fileHandleByPath = new Map();
    const stateByFilename = {}; // filename -> saved form state
    const LAST_DIRECTORY_PICKER_ID = "image-tagger-last-directory";

    

    

    

    

    

    

    

    

    

    

    openFolderBtn.addEventListener("click", async () => {
      if (!IS_STANDALONE_HTML && typeof window._SelectWorkingDirectory === "function" && await window._SelectWorkingDirectory()) return;
      // Invoke the native picker directly inside the click's user activation.
      if (typeof window.showDirectoryPicker === "function") {
        try {
          const directoryHandle = await window.showDirectoryPicker({ mode:"readwrite", id:LAST_DIRECTORY_PICKER_ID });
          const options = {mode:"readwrite"};
          if (directoryHandle.queryPermission &&
              await directoryHandle.queryPermission(options) !== "granted" &&
              (!directoryHandle.requestPermission || await directoryHandle.requestPermission(options) !== "granted")) {
            alert("태그를 저장하려면 선택한 폴더의 파일 수정 권한을 허용해 주세요.");
            return;
          }
          BridgeWorkingDirectoryActive=false;
          WorkingDirectoryName=directoryHandle.name||"";
          WorkingDirectoryPath="";
          selectedDirectoryHandle=directoryHandle;
          fileRelativePathMap=new WeakMap();
          fileHandleByPath=new Map();
          const files=await collectDirectoryFiles(directoryHandle);
          await loadSelectedFolderFiles(files);
        } catch(err) {
          if (err?.name !== "AbortError") {
            console.error("이미지 폴더 열기 실패:",err);
            alert("이미지 폴더를 열지 못했습니다.\n"+(err?.message||String(err)));
          }
        }
        return;
      }
      if (typeof window._SelectWorkingDirectory === "function" && await window._SelectWorkingDirectory()) return;
      
      folderInput.value="";
      folderInput.click();
    });

    // 숨겨진 input은 기존 HTML 호환용으로 남겨두되, 직접 저장 모드에서는 사용하지 않습니다.
    folderInput.addEventListener("change", async (e) => {
      BridgeWorkingDirectoryActive=false;
      WorkingDirectoryName="";
      WorkingDirectoryPath="";
      selectedDirectoryHandle = null;
      fileRelativePathMap = new WeakMap();
      fileHandleByPath = new Map();
      const files = Array.from(e.target.files || []);
      files.forEach((file) => {
        const relativePath = file.webkitRelativePath || file.name;
        fileRelativePathMap.set(file, relativePath);
      });
      await loadSelectedFolderFiles(files);
    });

    

    

    

    

    

    collectTagAliases();

    

    


    const TAG_GROUP_BY_NORM = new Map();
    TAG_GROUPS.forEach((group) => {
      forEachGroupTagItem(group, (item) => {
        if (item.variant && item.base) {
          const plural = item.plural || ((item.prefixPlural || "arms") + " " + item.base);
          const singular = item.singular || ((item.prefixSingular || "arm") + " " + item.base);
          TAG_GROUP_BY_NORM.set(normalizeTag(plural), group.id);
          TAG_GROUP_BY_NORM.set(normalizeTag(singular), group.id);
        } else if (item.tag) {
          TAG_GROUP_BY_NORM.set(normalizeTag(item.tag), group.id);
        }
      });
    });

    const TAG_META_BY_NORM = new Map();
    TAG_GROUPS.forEach((group) => {
      forEachGroupTagItem(group, (item) => {
        if (item.variant && item.base) {
          const plural = item.plural || ((item.prefixPlural || "arms") + " " + item.base);
          const singular = item.singular || ((item.prefixSingular || "arm") + " " + item.base);
          TAG_META_BY_NORM.set(normalizeTag(plural), item);
          TAG_META_BY_NORM.set(normalizeTag(singular), item);
        } else if (item.tag) {
          TAG_META_BY_NORM.set(normalizeTag(item.tag), item);
        }
      });
    });
    const TAG_CONTEXTS_BY_NORM = new Map();
    TAG_GROUPS.forEach((group) => {
      forEachGroupTagItem(group, (item, _group, context = {}) => {
        const candidates = [];
        if (item.variant && item.base) {
          candidates.push(
            item.plural || ((item.prefixPlural || "arms") + " " + item.base),
            item.singular || ((item.prefixSingular || "arm") + " " + item.base)
          );
        } else if (item.tag) {
          candidates.push(item.tag);
        }
        candidates.forEach((tag) => {
          const norm = normalizeTag(tag);
          if (!norm) return;
          const arr = TAG_CONTEXTS_BY_NORM.get(norm) || [];
          arr.push({ groupId: group.id, groupTitle: group.title || "", ...context });
          for (const oldContext of getTagCompatibility(tag)?.contexts || []) {
            if (!arr.some(value => value.groupId === oldContext.groupId && value.sectionKey === oldContext.sectionKey && value.bundleKey === oldContext.bundleKey && value.subgroupKey === oldContext.subgroupKey)) arr.push(oldContext);
          }
          TAG_CONTEXTS_BY_NORM.set(norm, arr);
        });
      });
    });


    for (const [singular, plural] of [['girl','girls'],['boy','boys']]) {
      const korean = singular === 'girl' ? '여성' : '남성';
      for (let n=1;n<=5;n++) {
        const tag = n===1 ? `1${singular}` : `${n}${plural}`;
        if (!TAG_META_BY_NORM.has(normalizeTag(tag))) TAG_META_BY_NORM.set(normalizeTag(tag), {tag,eng_label:tag,kor_label:`${korean} ${n}명`,desc:`${korean} 등장 인원 ${n}명`,desc_detail:`이미지에 등장하는 ${korean} 인원 수가 ${n}명임을 나타냅니다.`});
        if (!TAG_CONTEXTS_BY_NORM.has(normalizeTag(tag))) TAG_CONTEXTS_BY_NORM.set(normalizeTag(tag), [{groupId:'character',groupTitle:'인물'}]);
      }
    }

    TAG_META_BY_NORM.set('uncensored',{tag:'uncensored',eng_label:'uncensored',kor_label:'무검열',desc:'해당 성기 태그 선택 시 자동으로 포함되는 태그',desc_detail:'성기 분류의 대상 태그가 선택되어 있으면 자동 포함됩니다. 제외 태그에는 적용되지 않습니다.'});
    TAG_GROUP_BY_NORM.set('uncensored','genital_parts');
    
    

    
    

    

    

    let visibleTagLabelGroups = null;
    let visibleTagLabelIndex = new Map();
    

    

    

    

    

    

    

    let assemblyRenderItemsSnapshot = null;

    

    



    

    const ASSEMBLY_INFO_TEXT = {
      "여성":"여성 인원 수와 나이 표시값을 설정합니다. 나이는 현재 UI용 값입니다.",
      "남성":"남성 인원 수와 나이 표시값을 설정합니다. 나이는 현재 UI용 값입니다.",
      "기타 생물":"여성이나 남성 등 인간형 생물이 아닌 생물을 뜻합니다.",
      "인물간 관계":"등장인물의 상호적 관계를 표현합니다.",
      "성적 관계":"이성적 관계, 동성적 관계, 다중 인물의 관계를 표현합니다.",
      "외형 관계":"겉으로 드러나는 인물 간의 차이성을 표현합니다.",
      "기본자세":"캐릭터의 가장 베이스 자세입니다.\n지지점의 접촉면에 따라 기본형이 결정됩니다.",
      "세부자세":"기본자세 태그로 설명하기 어려운 디테일을 표현하는 자세입니다.",
      "체위":"등장인물들간의 성적 자세입니다.\n항상 성적인 목적으로 사용되며, 비성적인 자세의 경우 사용하면 안됩니다.",
      "앵글":"좌우 방향을 기준으로 한 카메라 시점입니다.",
      "상하 앵글":"캐릭터를 위에서 바라보는지, 아래에서 바라보는지를 뜻하는 태그입니다.\n별도의 지시가 없으면 기본 수평 시점으로 처리됩니다.\n특수 앵글 태그가 있다면 특수앵글이 우선적으로 처리됩니다.",
      "특수 앵글":"일반적인 시점으로 보기 어려운 특수한 앵글입니다.",
      "시선":"등장인물이 바라보는 시점을 표현합니다.\n절대시선과 상대시선을 동시 지정할 수도 있지만, 일반적으로 하나의 시선만 지정합니다.",
      "프레임":"화면에 인물이 어느 범위까지 들어오는지 지정합니다.",
      "클로즈업":"특정 부위를 크게 잡는 근접 프레이밍입니다.",
      "포커싱":"특정 신체부위나 요소를 화면 중심으로 강조합니다.",
      "행위":"현재 장면에서 진행 중인 주요 행위를 지정합니다.",
      "세부행위":"주요 행위를 더 구체화하는 세부 동작입니다.",
      "팔 형태":"팔의 위치와 형태를 지정합니다.\n다른 자세 태그와 충돌되면 무시될 수 있습니다.",
      "다리 형태":"다리의 위치와 형태를 지정합니다.\n자세의 세부적인 부분을 지정하는데 사용되나,\n자세태그가 자유도가 없는 경우가 많아 큰 의미가 없을 수 있습니다.",
      "기타 신체":"이미지에서 그 신체부위가 두드러지게 보일 경우에만 사용합니다.\n가려져서 보이지 않거나 눈에 띄지 않는 경우 사용하지 않습니다.",
      "표정 분위기":"표정의 전체 정서나 분위기를 지정합니다.",
      "눈 모양":"눈의 기본 형태를 지정합니다.",
      "눈 효과":"동공·눈매·눈물 등 눈에 추가되는 효과입니다.",
      "입 모양":"입의 기본 형태를 지정합니다.",
      "입 효과":"혀·침·물결입 등 입에 추가되는 효과입니다.",
      "기타 효과":"표정과 함께 쓰이는 땀·송곳니·강조선 등의 효과입니다.",
      "입 구속":"재갈 계열 구속 태그를 모아 봅니다.",
      "손 구속":"손·손목을 묶는 구속 태그입니다.",
      "발 구속":"발·발목을 묶는 구속 태그입니다.",
      "기타 구속태그":"도구·온몸·고정형 구속 등 나머지 구속 항목입니다.",
      "구속 도구":"로프·테이프 등 구속에 쓰이는 도구 계열입니다.",
      "온몸 구속":"몸 전체 움직임을 크게 제한하는 구속입니다.",
      "고정형 구속구":"벽·의자·형틀처럼 위치까지 고정하는 구속입니다.",
      "성기/클리용":"여성기·남성기·요도·클리토리스용 장난감입니다.",
      "애널용":"애널 삽입·자극용 장난감입니다.",
      "유두용":"유두 자극용 장난감입니다.",
      "동물귀":"동물귀 계열 코스프레 태그입니다.",
      "손발":"동물 손발·발바닥 계열 코스프레 태그입니다.",
      "꼬리":"가짜 꼬리 계열 코스프레 태그입니다.",
      "목걸이":"동물형 목걸이·목줄 계열 태그입니다."
    };

    

    

    

    

    

    

    

    

    // Convenience: clicking anywhere outside an opened manual closes it.
    document.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest?.(".assembly-info-wrap")) return;
      document.querySelectorAll(".assembly-info-popover:not([hidden])").forEach((el) => {
        el.hidden = true;
      });
    });

    



    

    



    



    

    

    


    




    window.addEventListener("resize", () => scheduleAssemblyMasonryLayout());

    


    

    
    
    

    const tagSelectionOrder = new Map();
    let tagSelectionOrderCounter = 0;

    

    


    

    

    const preserveUnmatchedSavedTagFiles = new Set();

    

    

    

    let loadRequestId = 0;
    let tagLoadFailed = false;
    let tagLoadPending = false;

    

    

    let imageSeekTimer = null;
    imageSeek.addEventListener("input", () => {
      const target = Number(imageSeek.value) - 1;
      seekHint.textContent = (target + 1) + " / " + imageFiles.length;
      clearTimeout(imageSeekTimer);
      imageSeekTimer = setTimeout(() => loadIndex(target), 60);
    });
    imageSeek.addEventListener("change", () => {
      clearTimeout(imageSeekTimer);
      loadIndex(Number(imageSeek.value) - 1);
    });

    prevBtn.addEventListener("click", () => loadIndex(currentIndex - 1));
    nextBtn.addEventListener("click", () => loadIndex(currentIndex + 1));

    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") loadIndex(currentIndex - 1);
      if (e.key === "ArrowRight") loadIndex(currentIndex + 1);
    });

    

    

    

    

    

    


    

    

    

    

    

    

    

    

    

    

    

    

    

    

    

    let comfyBridgeAvailable = false;
    let comfyBridgeCheckPromise = null;

    

    const generationPreviewItems = [];
    
    const GENERATION_IMAGE_LIMIT = 35;

    
    let selectedGenerationPreviewId = null;
    let comfyGenerationRunning = false;

    

    

    

    

    

    

    

    

    

    

    

    saveBtn.addEventListener("click", () => window.__workspaceCommands.save());

    

    autoCopyBtn.addEventListener("click", () => copyPromptText(autoCopyBtn, getPromptOutputText()));
    comfyRunBtn?.addEventListener("click", () => runPromptInComfyUI(comfyRunBtn));
    workflowExportBtn?.addEventListener("click", exportWorkflowJson);
    globalRecommendSearchInput?.addEventListener("input", () => {
      const container=document.getElementById("recommendTags");
      if(!renderSearchResultsInto(container,globalRecommendSearchInput,null) && container){
        renderEstimateList(container,latestRecommendationEstimates,null);
      }
    });
    globalRecommendSearchInput?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      handleRecommendSearchSubmit(globalRecommendSearchInput, null);
    });
    categoryRecommendSearchInput?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      handleRecommendSearchSubmit(categoryRecommendSearchInput, null);
    });
    assemblyViewBtn?.addEventListener("click", () => setWorkbenchViewMode("assembly"));
    autoPromptViewBtn?.addEventListener("click", () => setWorkbenchViewMode("auto"));
    exampleFocusToggle?.addEventListener("click", () => {
      exampleFocusMode = !exampleFocusMode;
      updateImageWorkspaceLayout();
    });

    noDepthToggle?.addEventListener("change", () => {
      userSettings.noDepth = !!noDepthToggle.checked;
      persistUserSettings();
      syncSettingsControls();
      forceReloadExampleImage();
    });

    [
      [customPromptTopEl, "customPromptTop"],
      [customPromptCharacterEl, "customPromptCharacter"],
      [customPromptExtraEl, "customPromptExtra"],
      [customPromptBottomEl, "customPromptBottom"],
    ].forEach(([el, key]) => {
      el?.addEventListener("input", () => {
        setUserSetting(key, el.value);
        renderPromptOutputText();
        updateCombinedPrompt();
      });
    });
    customPresetSaveBtn?.addEventListener("click", () => {
      let name = String(customPresetNameInput?.value || "").trim();
      if (!name) {
        let index = 1;
        while (Object.prototype.hasOwnProperty.call(customPromptPresets, `undefined_${index}`)) index += 1;
        name = `undefined_${index}`;
      }
      customPromptPresets[name] = {
        top: String(userSettings.customPromptTop || ""),
        character: String(userSettings.customPromptCharacter || ""),
        bottom: String(userSettings.customPromptBottom || ""),
        negative: String(userSettings.customPromptNegative || ""),
      };
      persistCustomPromptPresets();
      renderCustomPromptPresetOptions();
      if (customPresetSelect) customPresetSelect.value = name;
      if (customPresetNameInput) customPresetNameInput.value = name;
    });
    customPresetLoadBtn?.addEventListener("click", () => {
      const name = String(customPresetSelect?.value || customPresetNameInput?.value || "").trim();
      const preset = customPromptPresets[name];
      if (!preset) { alert("불러올 프리셋을 선택해주세요."); return; }
      userSettings.customPromptTop = String(preset.top || "");
      userSettings.customPromptCharacter = String(preset.character || "");
      userSettings.customPromptExtra = "";
      userSettings.customPromptBottom = String(preset.bottom || "");
      userSettings.customPromptNegative = String(preset.negative || "");
      persistUserSettings();
      syncCustomPromptSidebarFromSettings();
      renderPromptOutputText();
      updateCombinedPrompt();
    });
    customPresetDeleteBtn?.addEventListener("click", () => {
      const name = String(customPresetSelect?.value || customPresetNameInput?.value || "").trim();
      if (!name || !customPromptPresets[name]) { alert("삭제할 프리셋을 선택해주세요."); return; }
      if (!confirm(`프리셋 '${name}' 을(를) 삭제할까요?`)) return;
      delete customPromptPresets[name];
      persistCustomPromptPresets();
      renderCustomPromptPresetOptions();
      if (customPresetNameInput) customPresetNameInput.value = "";
    });

    
    
    settingsOpenBtn?.addEventListener("click", () => setSettingsOpen(true));
    settingsCloseBtn?.addEventListener("click", () => setSettingsOpen(false));
    settingsBackdrop?.addEventListener("pointerdown", (ev) => {
      if (ev.target === settingsBackdrop) setSettingsOpen(false);
    });
    comfySettingsOpenBtn?.addEventListener("click", () => setComfySettingsOpen(true));
    comfySettingsCloseBtn?.addEventListener("click", () => setComfySettingsOpen(false));
    comfySettingsBackdrop?.addEventListener("pointerdown", (ev) => {
      if (ev.target === comfySettingsBackdrop) setComfySettingsOpen(false);
    });
    settingsResetBtn?.addEventListener("click", () => {
      if (!confirm("환경설정을 기본값으로 초기화할까요?")) return;
      const previousNoDepth = !!userSettings.noDepth;
      userSettings = { ...DEFAULT_USER_SETTINGS };
      persistUserSettings();
      applySettingsVisualState();
      refreshAssemblyTranslationLabels();
      renderExampleAnchorLegend();
      renderExampleMetaBox(getExamplePoseCode());
      trimSourcePreviewCacheToSetting();
      if (previousNoDepth) forceReloadExampleImage();
    });
    previewImg?.addEventListener("load", updateImageWorkspaceLayout);
    imageWorkspace?.addEventListener("transitionend", scheduleExampleAnchorSync);
    exampleStage?.addEventListener("transitionend", scheduleExampleAnchorSync);
    installExampleLayoutObserver();
    imageSidebarToggle?.addEventListener("click", () => toggleSidebar("image"));
    customTagsOpenBtn?.addEventListener("click", () => toggleSidebar("custom"));
    allCardsOpenBtn?.addEventListener("click", () => {
      if (!userSettings.devMode) return;
      toggleSidebar("allcards");
      if (allCardsSidebar?.classList.contains("open")) {
        window.__autoRecommend?.renderAllCards?.();
      }
    });
    document.querySelectorAll("[data-drawer-close]").forEach((btn) => btn.addEventListener("click", () => setSidebarOpen(btn.dataset.drawerClose, false)));
    exampleAnchorCanvas?.addEventListener("click", handleExampleAnchorClick);
    window.addEventListener("resize", scheduleExampleAnchorSync);
    document.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      if (comfySettingsBackdrop && !comfySettingsBackdrop.hidden) setComfySettingsOpen(false);
      else if (settingsBackdrop && !settingsBackdrop.hidden) setSettingsOpen(false);
    });
    applySettingsVisualState();
    setComfyBridgeAvailability(false, "Python 브리지 확인 중...");
    checkComfyBridgeAvailability();
    window.addEventListener("focus", () => checkComfyBridgeAvailability());
    updateCategoryFilterButtons();
    setWorkbenchViewMode("assembly");
    updateImageWorkspaceLayout();
    updateExamplePosePreview();
  

    /* ========================= workbench assembly optional blocks ========================= */
    const OPTIONAL_ASSEMBLY_CATEGORY_DEFS = Object.entries(TAG_DICTIONARY?.assembly?.blocks || {})
      .filter(([key]) => !["people","basic","misc"].includes(key))
      .map(([key, schema]) => ({ key, label:String(schema?.label || key) }));
    const OPTIONAL_ASSEMBLY_CATEGORY_KEYS = OPTIONAL_ASSEMBLY_CATEGORY_DEFS.map((cfg) => cfg.key);
    let assemblyOptionalBlockOrder = [];

    

    




    



    

    

    



    




  

    /* ========================= workbench arm per-tag variants ========================= */
    

    



    

    const OPTIONAL_ASSEMBLY_CATEGORY_ICONS = Object.freeze({
      expression_view:"👁",
      interaction:"♡",
      limbs:"↔",
      special:"▣",
      effects:"💧",
      creatures:"🐾",
      tentacles:"〰",
      bondage:"⛓",
      toys:"◇",
      animal:"🐱",
    });


  

    

  

    let assemblyBlockSuppressedAutoKey = "";

    

    

  

    /* Framing and expanded taxonomy are provided by the external dictionary. */
    /* ========================= workbench category rail + visual identity ========================= */
    const ASSEMBLY_CATEGORY_ICONS = Object.freeze({
      people:resolveProjectAssetUrl("icons/people.png"),
      basic:resolveProjectAssetUrl("icons/basic.png"),
      expression_view:resolveProjectAssetUrl("icons/expression.png"),
      interaction:resolveProjectAssetUrl("icons/interaction.png"),
      limbs:resolveProjectAssetUrl("icons/limbs.png"),
      torso:resolveProjectAssetUrl("icons/torso.png"),
      genitals:resolveProjectAssetUrl("icons/genitals.png"),
      clothing:resolveProjectAssetUrl("icons/cloth.png"),
      special:resolveProjectAssetUrl("icons/framing.png"),
      effects:resolveProjectAssetUrl("icons/effects.png"),
      tentacles:resolveProjectAssetUrl("icons/tentacles.png"),
      bondage:resolveProjectAssetUrl("icons/bondage.png"),
      toys:resolveProjectAssetUrl("icons/toys.png"),
      animal:resolveProjectAssetUrl("icons/creatures.png"),
    });

    

    

    

    


    



    



    const originalRenderPrompt = renderPrompt;
    renderPrompt = function(...args){
      const result = originalRenderPrompt.apply(this,args);
      renderAssemblyCategorySidebar();
      return result;
    };

    requestAnimationFrame(() => renderAssemblyCategorySidebar());

  
    window.__taggerCoreReady = true;
