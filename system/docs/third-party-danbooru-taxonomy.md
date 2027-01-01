# Danbooru 태그 분류 데이터 출처

The bundled `assets/json/wd_tag_taxonomy.json` is derived from **Mexes — Danbooru Tag Taxonomy (2026)**.

- Source: https://huggingface.co/datasets/Mexes/danbooru-tag-taxonomy
- Pinned revision: 60652e06f1b50af7ab3ab0f13c63e7082fdfd9e3
- Classification license: Creative Commons Attribution 4.0 International (CC BY 4.0)
- License: https://creativecommons.org/licenses/by/4.0/
- Tag names and aliases originate from **Danbooru**: https://danbooru.donmai.us/

Workbench changes: tag/alias keys are normalized; unused columns are removed; approved category/slot assignments and needs_review flags are retained; display group and Korean labels are supplied by Workbench. Project classifications take priority for tags in the project dictionary. Mexes needs_review rows and unknown tags remain visible in an unclassified table rather than receiving invented labels.

This is a community classification dataset, partly model-labelled, and is not an official Danbooru semantic taxonomy. Incorrect or incomplete classifications may exist. No images are included.

The build tool `system/tools/build_wd_taxonomy.py` verifies the upstream CSV blob hash before producing the bundled JSON. Applications do not contact Hugging Face to classify an image's tags at runtime.
