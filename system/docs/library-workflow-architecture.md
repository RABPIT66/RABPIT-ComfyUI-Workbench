# Library and workflow architecture

The UI and its existing endpoints are retained. Start with start.bat/start.sh.

## Library

- user_data/library/library.sqlite3 is the authoritative store, using SQLite WAL and full synchronous transactions. Python sqlite3 is built in.
- sqlite-migration.json prevents replay if an initialized database is missing; restore the database from backup rather than silently importing stale JSON.
- image_hash_index.json is a one-time migration source. It is preserved but is no longer read or written after database initialization. Editing/deleting it no longer changes membership. Use the existing library controls instead.
- Back up user_data with the bridge stopped. If copying a running database, use SQLite's backup API rather than copying only the .sqlite3 file (WAL may contain committed data).
- Existing library keys, source IDs, file locations, favorites, trash manifests, snapshots and tombstones are retained. Each output additionally receives an independent assetId. Newly registered templates use random UUID identities instead of content hashes. Legacy opaque keys remain API aliases for compatibility.
- MD5 remains content verification, not new asset identity. File fingerprints are cached. Same-filesystem moves reuse hashes when filesystem identity/size/mtime match. Copies remain separate assets.
- Generated snapshots are stored once in the registry. Browser history uploads cannot overwrite an accepted snapshot or reactivate trash/purged records. Legacy tag-change journals remain supported; new generation history is in SQLite instead of repeatedly rewriting all previous snapshots into JSON.
- Indexed SQL queries select a page before projecting metadata/checking file health. Cursor paging is used by the existing generated-image gallery; offset remains supported for older callers. Ties use output index, record ID and key for deterministic ordering.
- Old active image URLs cannot read trash. Every image/thumbnail request validates membership, state and content first. Lookup never substitutes a different registered file with a matching name/hash.
- Explicit reconciliation scans configured roots once, matches only missing registered files, keeps trash separate, and leaves ambiguous equal-content copies disconnected. It never enrolls discovered images.
- Pillow is optional. When installed, gallery thumbnails are bounded to 384 px and cached under user_data/library/thumbnails. Without it the original is served. It is not required for SQLite or basic execution.
- This change retains the bridge's in-memory compatibility model. It does not introduce a filesystem watcher or a complete frontend entity-store rewrite. External changes are reconciled through the existing recovery action. Use one bridge process per project.

## Workflow packages

workflow/ sits alongside index.html. registry.json declares packages; each directory owns workflow.api.json and config.json. An optional workflow.ui.json preserves a ComfyUI editor document.

- schemaVersion: configuration protocol version.
- id: stable package/profile ID; do not rename to change the display name.
- enabled: registry/config can disable a package.
- editor/adapter: input mode and registered application behavior. JSON is data, never executable code.
- bindings: semantic roles mapped to node/input, checked against expectedClass.
- run/seedModes: initial profile defaults. User overrides stay under user_data.
- builtinGraphRevision: increase explicitly when replacing an already-installed builtin graph/mapping. Existing edited builtins are preserved during the first migration; later package updates preserve run and seed overrides. User-imported profiles are not replaced.

ANIMA basic, upscale and inpaint run through the current screens. ANIMA Ref and MOSS are enabled with reference upload / bbox editing adapters. See special-workflows.md for UI behavior and input contracts.

HTTP mode reads package JSON directly at boot. After editing JSON, restart/reload the app. file:// browser-only mode uses workflow/browser-bundle.js, generated with:

    node system/tools/build_workflow_bundle.cjs

Node is only needed to regenerate this standalone fallback and to run developer checks; normal local-bridge execution reads JSON without Node. Old inpaint graph copies have been removed; system/defaults/anima-inpaint.js is a compatibility shim only.

## Validation

- python system/tests/check_library_scale.py: 600 outputs, bounded projection, cursor behavior during deletion, identity-preserving moves, stale registration, URL invalidation, ambiguous copies, restart, legacy migration and SQLite rollback.
- python system/tests/check_completed_images.py: completion filename reuse, missing/replaced outputs, multiple outputs and restart.
- python system/tests/check_history_page_and_lora.py: 2,000-row query/focus and LoRA configuration.
- node system/tools/check_sources.cjs: source references and syntax.
- node system/tests/check_library_paging_cache.cjs: gallery paging/cache race checks.
- node system/tests/check_workflow_compat.cjs: existing exported profile compatibility.
- system/tests/check_generation.cjs and check_library.cjs: actual browser tests against isolated data and a mock ComfyUI, using Playwright/Chromium. GPU inference is not covered.
