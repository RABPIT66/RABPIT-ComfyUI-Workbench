#!/usr/bin/env python3
"""Sync edited PNGs from manual_edit_expr_v5 back into assets/expr_chibi_v5/*.webp and bump cache version."""
from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image

WORKBENCH = Path(r"C:\Users\ADMIN\Documents\ChatGPT\Project Tagging Workbench")
EDIT_ROOT = WORKBENCH / "manual_edit_expr_v5"
RUNTIME_JS = WORKBENCH / "system" / "src" / "features" / "workspace" / "expression-mixer-runtime.js"


def main() -> None:
    fmap = json.loads((EDIT_ROOT / "_file_map.json").read_text(encoding="utf-8"))
    updated = 0
    for rel_png, info in fmap.items():
        src = EDIT_ROOT / rel_png
        dst = WORKBENCH / "assets" / info["target"]
        if not src.exists():
            continue
        mode = info.get("mode", "RGBA")
        im = Image.open(src).convert(mode)
        if im.size != (512, 512):
            im = im.resize((512, 512), Image.Resampling.LANCZOS)
        dst.parent.mkdir(parents=True, exist_ok=True)
        im.save(dst, "WEBP", quality=95, method=4)
        updated += 1

    # Auto-bump ASSET_CACHE_VER so browser picks up all manual edits immediately
    js_txt = RUNTIME_JS.read_text(encoding="utf-8")
    m = re.search(r'const ASSET_CACHE_VER = "v(\d+)";', js_txt)
    if m:
        next_v = int(m.group(1)) + 1
        js_txt = js_txt[: m.start()] + f'const ASSET_CACHE_VER = "v{next_v}";' + js_txt[m.end() :]
        RUNTIME_JS.write_text(js_txt, encoding="utf-8")
        print(f"Synced {updated} PNG -> WebP files and bumped ASSET_CACHE_VER to v{next_v}!")
    else:
        print(f"Synced {updated} PNG -> WebP files!")


if __name__ == "__main__":
    main()
