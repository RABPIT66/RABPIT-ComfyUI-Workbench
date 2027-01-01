# ANIMA Ref / MOSS inputs

The original tagging and inpaint screens remain available. Both new profiles are enabled in workflow/registry.json.

## ANIMA Ref

Select ANIMA Reference in the workflow list (generation settings -> custom workflow).
SnapRef v3 uses two independent image slots with strength and 50 recent selections each. Select Character & Style, Character, Style or MIX. MIX exposes roles per slot. Two Characters requires both images. Fidelity and mode are shared.

The vertical 레퍼런스 button is below the 원본 tab. Its dialog supports image selection,
drag-and-drop, clipboard image paste, the current source and the selected generated image.
Inputs are rasterized to PNG with a longest edge of at most 4096 pixels. The bridge stores
immutable content-addressed files in user_data/reference_images and uploads the selected
reference to ComfyUI's tagger_reference input subfolder when submitting a generation.
No Pillow or other new Python package is required for this path.

## MOSS Layout

Selecting a profile containing MOSS nodes / a moss_image CLIP loader turns on
환경설정 -> 화면 / 검색 -> moss mode. The toggle can be turned off without deleting
saved layout data. Selecting a MOSS profile again enables it automatically. On leaving
MOSS, the normal screen is restored. The toggle may also be used to preview the layout
editor on another workflow; region conditioning is compiled only for MOSS workflows.

Drag blank canvas space to create a region. Drag a region to move it or its bottom-right
handle to resize it. The main / 1 / 2 / ... tabs beside 정렬 share the original selected-tag editor. There are no separate region textareas.
When a region is selected, dictionary/search/recommendation additions target that region;
main and 전체 장면 open a separate prose dialog. Switching into MOSS transfers the existing tag prompt into region 1 rather than the narrative. At least one region always exists and the first is selected on entry.
The 인물 toggle beside 태그 번역 applies to the selected region and maps its object-region number to character_boxes. Overlap is permitted.

텍스트 입력하기 edits the selected region's literal text, or creates a text region if
none is selected. A text: chip in the normal selected-tag list and the complete prompt preview show the literal text.
A separate text: line in a region prompt is also recognized. Commas, punctuation and
Unicode are preserved. The compiler removes that line from the description and places
it in CreateBoundingBoxes.editor_state.__value__[n].metadata.text with type=text.
The whole-scene caption does not receive the UI's region summaries.

Normalized region coordinates are saved per template/profile in user_data/workflow_inputs.json.
Changing output size keeps those ratios and compiles pixel boxes at the final resolution.
The bbox editor, layout prompt and latent share that resolution (multiples of 16).
Stale last_incoming and bboxes initialization are cleared when compiling the edited layout.

Generation snapshots include the input state and reference token. Restoring generation
tags restores these inputs as well when that workflow profile is available.

## Implementation / verification

- workflow-inputs.js: node detection, normalization, field validation and compilation.
- special-workflow-runtime.js / special-workflows.css: scoped UI and persisted inputs.
- /api/reference/upload and /api/reference/image: validated local reference assets.
- reference_assets in /api/comfy/run: upload to the SnapRefSimple reference and reference_2 fields.
- Existing inpaint_assets requests remain independent.

The installed nodes_bounding_boxes.py, nodes_moss_image.py and SnapRefSimple schemas
were inspected for the input contracts. Browser tests use a mock ComfyUI and cover the
actual request graph, reference upload, field values, multiple independent regions,
move/resize, text extraction, size changes, mode switching and disk restoration.
GPU inference is not part of these tests.

Run python system/tests/check_special_workflows.py and python system/tests/check_reference_assets.py.
The browser check requires the development Playwright package and a Chromium executable;
normal application execution does not require them.

## Navigation and shared region editor corrections

File saves have immutable source/content snapshots, per-source pending tasks and a 15-second HTTP timeout. Navigation does not use a global save lock. Pending saves can complete after navigation without changing the current image. The server validates the captured working directory and serializes writes to each target.

MOSS tabs swap complete tag-editor snapshots, including weights, manual order, dependencies and undo history. Region edits are saved in workflow_inputs.json and do not auto-save into the source TXT. Generation captures the main scene and all regions even while a region tab is selected. The inpaint send button is now at the upper-right of the canvas. The example Sseopik style LoRA was removed from the ANIMA Ref package; the targeted compatibility cleanup also removes it from older Ref profiles and reconnects MODEL/CLIP inputs.

Verification: check_special_workflows.py (held/expired save navigation, late results, retries, shared tabs, weights/undo, main isolation, text, character, reload and button placement), check_save_ownership.py (3 backend cases), check_ref_example_cleanup.cjs, plus existing normal/inpaint generation and library checks.

## Main narrative, quick selection and save policy

The quick ComfyUI panel now has a workflow dropdown in place of the profile-name label. It shares the existing selector and automatically activates MOSS mode.

main opens a source/English prose dialog without replacing the selected region list. The Google web translation request requires no API key, has bounded timeouts, runs only on an explicit button/apply action, and offers a Google Translate website fallback. Only the applied English text is used as MOSSImageLayoutPrompt.prompt. The original tags are imported into the first region; deleting the last region creates a new empty default region. Shift-drag creates more regions even over an existing box.

Saving TXT uses a separate tag-save guard, so a library scan or hash operation cannot hold the tag-save path. Automatic saving is migrated to OFF once (policy version 2), can be explicitly enabled, debounces for 2.5 seconds and pauses after its first failure. It does not keep writing unchanged tags or emitting repeated timeout errors. Manual Save remains available.

Tests: check_save_ownership.py includes a held-library-lock save; check_special_workflows.py covers quick selection, source-to-region-1 transfer, persistent first region, prose translation/apply and reload; check_main_translation.py covers parsing, caching, bounds and offline handling. check_google_translation.py is an optional real-network probe with a public example only.

## Random MOSS seeds and generated overlay

MOSS Layout defaults to a fresh random sampler seed on every submission. Existing builtin MOSS profiles receive this default once (seedPolicyRevision 1); sampler cfg/steps are preserved, and an explicit Fixed choice made afterward remains supported. The API workflow still carries a numeric seed; the application replaces it when building each request.

The layout canvas overlays the selected completed generated image from the current template. The generation-image checkbox and opacity slider control visibility without changing any region coordinates. Image, grid lines and draggable boxes occupy separate layers, so region creation/moving/resizing remain available. Trash, deleted, missing and unavailable results are excluded. Image URLs are derived from current library state rather than persisted in layout inputs.

Run python system/tests/check_moss_overlay_seed.py for migration, distinct request seeds, explicit Fixed persistence, overlay selection/toggle/opacity, region editing and trash exclusion. This uses a mock ComfyUI rather than GPU inference.

## Compact generation settings

The quick ComfyUI/inpaint panels use one horizontal row per setting, with compact controls. The model/profile dropdown and + action share the header; + opens the existing workflow editor. Normal connection status and internal sampler node IDs are hidden. An incomplete connection shows the requested warning below the profile. Estimated generation time appears below resolved resolution.

Generation and inpaint output prefixes, template-name toggles and local output folder settings now live in Preferences -> Files / Save. The default prefix is RABPIT ComfyUI Workbench/0 with template-name appending enabled. Explicit profile path overrides and saved inpaint paths are preserved. Inpaint source-directory saving still takes precedence when enabled. check_settings_layout.py covers defaults, request output, visibility, tab isolation, save persistence and screenshots.

The quick panel is 172px wide (approximately 60% of the prior 284px), with consistent 24px controls. The header close button is hidden; the sidebar settings button and Escape still close the panel. Seed copy actions are removed and native numeric spin buttons are suppressed for both generation and inpaint. Seed values remain directly editable; both copy and random buttons are removed.

## Turbo upscaling

Image Size ends with an upscaling selector (Off / turbo) and an editable 1–8x factor in 0.25 steps. Builtin generation profiles default to turbo at 2x; inpaint and imported custom profiles retain their existing output unless enabled. The original turbo-X2 profile is named turbo and reuses its existing ImageScaleBy node, avoiding a second enlargement. Other enabled profiles receive a collision-safe ImageScaleBy node immediately before their bound image output. The implementation uses the original Lanczos settings; no extra model download or Python dependency is required. Disabling the option bypasses the original X2 output scaler. Generation metadata records final scaled dimensions. The source graph and latent resolution are preserved.

## Model-based upscaling

The upscale selector is labeled lanczos(default) for the built-in scaler. All model choices come directly from filenames in C:/Users/ADMIN/ComfyUI/ComfyUI_windows_portable/ComfyUI/models/upscale_models, including relative subdirectory paths and excluding placeholder files. ComfyUI object-info is never queried for this list. The directory is reread when opening quick settings or interacting with the selector. Model contents are never loaded by the bridge.

For a selected model the submitted graph is source image -> ImageUpscaleWithModel (UpscaleModelLoader) -> ImageScale (Lanczos, exact base dimensions times the chosen factor) -> saved output. Thus a 4x model with 1.5x selected is resized to 1.5x the original generated dimensions, rather than multiplied by 1.5 again. The original turbo-X2 scale is bypassed before this chain. The final dimensions are included in generation metadata.

Seed mode template is labeled Default in both normal/inpaint panels. Seed random/copy actions are removed. Compact buttons use content-based widths, smaller symbol actions and a common right edge rather than a universal square size. check_upscale_models.py tests listing/fallback and check_settings_layout.py covers model graph, actual mock submission, target dimensions and saved model/ratio.

## Output prefix and compact resolution correction

Default save prefix is RABPIT ComfyUI Workbench/0. Template appending uses an underscore rather than a slash: template moss becomes RABPIT ComfyUI Workbench/0_moss, with no extra template directory. ComfyUI adds its image counter to this filename prefix. Previous managed defaults ending in /image migrate once to /0; explicit custom paths remain intact. Inpaint uses the same default and suffix convention.

Resolution is displayed as base dimensions on line one, then the arrow and execution dimensions with estimated seconds on line two. The automatic-selection label is removed. The factor label is 최종 비율. Seed inputs use the same right-aligned control width as cfg/steps.

## Retired turbo profile and standard file settings

The builtin turbo/X2 workflow package was removed from the registry and browser bundle, and its package files are retained only in the task backup. Saved builtin copies are pruned on load; selecting the retired builtin falls back to the normal ANIMA profile. Custom user workflows are retained. Lanczos scaling and user-selected model scaling remain independent image-size options, with no dependency on the removed package.

File/save controls now reuse standard settings-row markup, ui-switch controls and settings-action-btn buttons. The separate sampler-style output cards and custom colors are removed. Generation/inpaint paths, template-name toggles, source-directory toggle and local output/LoRA paths retain their existing handlers.

## MOSS canvas HUD

The canvas title, dimension label and generated-result filename are removed from the MOSS workspace. The existing UI switch style is used for preview visibility in a bottom-right dock beside opacity. Text entry, whole-scene editing and region deletion are directly above that row. The dock is independent of region coordinates and canvas pointer handling.

MOSS default negative text is restored in the package CLIPTextEncode node 18:5. negativePolicyRevision 1 migrates stored builtin MOSS profiles once without replacing layout, seed or sampler preferences. User-added negative tags retain their existing merge behavior. The MOSS browser regression covers old-profile migration, bottom-right positioning, preview toggling, opacity and region editing.

## Region tools and main canvas editor

The top 20% of the MOSS workspace displays an editable main prompt. Direct edits update the applied narrative immediately; the top-right text button opens the existing main/translation dialog. Each region has an underlined T action for literal text and a red X delete action in its top-right corner. Deleting the final region leaves a fresh empty default region. Footer text/delete actions are no longer shown.

Region numbers and captions are enlarged by 20%. Description tags are white with black outline shadows; literal text and its selected-tag chip are orange with black outline shadows. Region tool pointer events are separate from moving/drawing/resizing. Regression checks cover these actions, color/size, direct narrative state, grid and overlay behavior.

## Docked main area, crossfade and save reliability audit

The main prompt docks to the upper-right 80% of the workspace width. Its height is 70% of the earlier 20% area (14% of the workspace) and text is 80% of its previous size. The dialog action is labeled 번역. The opacity slider sets generated image alpha p and grid/region HUD alpha 1 - 0.7p; without a visible image the HUD stays at full opacity.

Save audit corrections: numbered _tag_NNN.txt sidecars are read alongside _tag.txt using modification time and numeric suffix; relative paths isolate duplicate basenames; serialized save content, permission handles and overwrite options remain frozen across async work. A failed automatic TXT save may retry on the next changed edit. JSON writes have a 15-second timeout, preserve pending data and retry at most three times (1/3/8 seconds). Inpaint and MOSS saves report failed durable writes as failures. User-store JSON reads/writes use a lock separate from library operations. Known ResizeObserver delivery warnings no longer prevent boot readiness, and MOSS grid resize work is frame-coalesced.

check_save_reliability.py covers numbered sidecar reload, duplicate filenames, auto-save recovery, MOSS and inpaint fault/retry paths; check_save_ownership.py includes held-library-lock TXT and workflow-JSON writes. MOSS browser checks verify docking dimensions and both crossfade endpoints. Existing save navigation, Ref/MOSS, settings, generation and library checks are also exercised.

## Canvas layout undo and read-only narrative

Ctrl+Z in the MOSS workspace restores deleted regions with their coordinates, tags, text and character flags. Ctrl+Shift+Z redoes layout changes. Creation and drag/resize operations also enter context-scoped layout history; ordinary tag editing keeps its existing undo path. Region actions are 14px (approximately 60% of 23px). The narrative panel is flush with the top and right edges and read-only; 수정 opens the existing popup for edits and translation.

Library thumbnails use a new 1mp-v1 cache at approximately 1,000,000 pixels, preserving aspect ratio and Lanczos downsampling. Images at or below 1MP, or installations without Pillow, use originals. The prior 384px cache is bypassed. A Windows exclusive listener prevents duplicate project servers on the same port. Background history writes now catch errors and only mark their signature saved after the write succeeds.

## Main popup, human actions and selected-tag reset

The main popup title is 메인 프롬프트. Only the red top-right close action and blue bottom Apply remain; the English translation action sits to the right of the English prompt heading. The Google website action and explanatory disclosure line are removed.

The sidebar person switch is replaced by an H button beside each region T action. Blue means enabled, gray means disabled, and text regions retain their prior character-conditioning restriction. The original tag-translation control is no longer displaced by a person switch. Region tabs show numbers only, with approximately 20% less width and 30% less height and the same height as Sort.

초기화 sits immediately left of Sort and confirms 모든 태그를 제거합니다.\n정말 진행하시겠습니까? before clearing the current selected tag editor. In MOSS it clears the selected region tags and literal text while preserving its box, the narrative and other regions; normal prompt editing clears its character-slot/custom/wildcard tag state. Model configuration remains independent. Tests cover confirmation cancellation/acceptance, human conditioning, popup translation and persistence.

## Unsaved template navigation and Save All

Unsaved TXT changes are retained as immutable per-template snapshots, including source directory/handle, relative path, serialized content and editor state. Template/folder navigation does not prompt or discard these snapshots. Returning to a template restores its pending editor state. Template labels are prefixed with * while dirty; saving clears the prefix only when the saved content matches the latest edit.

The Save button and Ctrl+S save all changed templates without switching the visible template. Inactive files use their captured content and directory. Failed files stay dirty; edits made during a write remain pending. MOSS and inpaint retain their separate JSON save paths. Exit/reload warns if unsaved templates, pending TXT writes or a JSON storage error remain. Existing user-controlled automatic save stays available and is scoped to the edited template.

Each change-log record starts with three visible lines and an expand/collapse action when necessary. Bulk save records belong to their original template rather than the currently visible template. check_bulk_template_save.py covers same-name templates across folders, navigation, labels, exit warnings, partial failures, concurrent edits and three-line history.

## Tag weight lifecycle and slideshow seek

Removing a selected tag clears its weight override and closes its stale weight popover without committing. A new plain activation/custom tag starts at 1.0, including previously removed tags and old orphan weight records. Explicit weighted input, imported state, template restoration and undo retain their captured weights. Weight reset occurs on edit actions, not during intermediate render/capture work. check_weight_lifecycle.py covers deletion/re-addition, stale popover, explicit imports, undo and template isolation.

The slideshow header has a top-right image seek range and position counter. Seeking can fetch additional library pages and coalesces rapid input to the latest requested position. Autoplay timing pauses while seeking and resumes according to the existing play/pause state; deletion updates the range. check_slideshow_seek.py covers unloaded pages, fast consecutive seeks, pause preservation and deletion.

## MOSS Yume 0.1 and builtin graph cleanup

The shipped MOSS profile is labeled MOSS Yume 0.1; its stable moss-layout ID and saved region keys remain intact. The read-only main prompt docks at the top center at 80% width, with a blue 수정 action.

ANIMA T2I writes its positive text directly into CLIPTextEncode and no longer includes the unused Text Multiline / RegexExtract chain. MOSS bypasses PreviewAny, string relay and constant switch nodes; its disabled TextGenerate expansion branch and system-prompt string are removed. Active SkipLayerGuidance remains connected. Ref and inpaint graphs retain all functional inputs and crop branches. The standalone UI graph and file-mode bundle match the cleaned API graphs.

Saved shipped profiles receive the same targeted cleanup while retaining sampler/run/seed settings. Custom imported profiles are excluded, and an explicitly enabled expansion branch in an edited shipped profile remains reachable. Verification: check_builtin_graph_cleanup.cjs, check_moss_overlay_seed.py, check_boot_workflows.py, check_special_workflows.py and package/bundle integrity.

## Advanced workflow type contracts and ComfyUI export

The advanced connection heading offers exclusive 일반 모델 / REF모델 / MOSS choices per profile. Imported graphs infer their initial choice from actual node classes. REF requires a selected SnapRefSimple below KSampler. MOSS requires selected MOSSImageLayoutPrompt and CreateBoundingBoxes nodes; its positive prompt targets the selected layout prompt field. Suggestions follow the sampler path rather than fixed example IDs. Explicitly cleared connections stay empty across reload, and the execution check rejects disconnected Ref/model/image and MOSS/conditioning paths. Numeric settings and caption editing remain possible while completing connections. Imported custom graphs are retained.

Advanced Export now downloads a ComfyUI API node dictionary instead of the application profile envelope. It incorporates configured size/path/sampler and Ref Adapter overrides without requiring a reference image upload or launching a generation. Legacy application profile-envelope imports remain supported. The file is intended for ComfyUI API JSON loading; it does not preserve a visual node arrangement from the advanced settings screen.

Verification: check_advanced_workflow_types.py covers exclusive choices, required rows, arbitrary imported node IDs, missing connection persistence, disconnected adapters, mode switches, export/download and API conversion roundtrip. Standard Ref/MOSS, normal/inpaint generation, SnapRef v3 and legacy import regressions also run against the mock bridge.

## Unified MOSS layout binding and latent resolution

MOSS uses a single positive binding, labeled MOSS 레이아웃 in advanced settings, targeting MOSSImageLayoutPrompt.prompt. The former duplicate mossLayout role migrates to this binding and is removed. CreateBoundingBoxes remains a separate required binding; its elements output stays connected to the selected layout. Explicitly clearing the unified layout binding stays cleared across reload.

The shipped graph no longer includes ResolutionSelector. Width/height bind to EmptyFlux2LatentImage, preserving the MOSS-compatible latent type. The bridge-side request compiler synchronizes the selected layout, bbox editor and latent dimensions to the same execution size; advanced API JSON export does the same. Legacy selector links for these nodes become scalar dimensions, and an unreferenced selector is removed. Saved run/sampler/seed settings survive migration.

Verification: check_moss_resolution_contract.cjs covers package defaults, legacy duplicate-binding migration, selector removal, pixel dimensions, required bbox, retained settings and explicit unbinding. check_advanced_workflow_types.py checks the single layout row, custom node IDs, latent dimension bindings and exported size consistency. check_moss_overlay_seed.py checks matching dimensions and the retained #34-to-#36 element link in submitted requests.

## Workflow model download notes

Advanced settings has a 모델 다운로드 action immediately before Export. It opens a scrollable Markdown note scoped to the current profile. Each shipped package stores its own modelNote string in config.json; saved builtin profiles read the current catalog note so existing installations receive guide updates. The inpaint-default alias uses the anima-inpaint package. Notes include source links, ComfyUI model-folder trees and required custom-node repositories.

Custom profile modelNote takes priority, followed by MarkdownNote/Note content retained in the imported UI workflow. API-only imports without notes derive filenames and destination directories from recognized model-loader inputs; no download URL is invented for unknown files. No models are downloaded automatically. Notes render through text DOM nodes and http(s)-only links, without executing HTML or external Markdown assets.

Verification: check_model_download_notes.py covers header placement, all builtin guides, inpaint alias, real UI workflow note import and persistence, HTML/protocol handling, API-only directory fallback, Escape isolation and responsive layout. File-mode boot and package/browser-bundle integrity remain covered by existing checks.