#!/usr/bin/env python3
r"""
Export all active assets/expr_chibi_v5 images as lossless 512x512 PNGs into ONE clean folder:
  C:\Users\ADMIN\Documents\ChatGPT\Project Tagging Workbench\manual_edit_expr_v5\
    - 00_참고_베이스\        (base_mouthless_512, browless_forehead_512, blank_face_512)
    - 01_눈_상태_94장\       (all 15 eyes x 7 variants, clean readable filenames)
    - 02_입_알파_18장\       (all 18 transparent RGBA mouth overlays)
    - 03_눈썹_알파_6장\      (all 6 transparent RGBA eyebrow overlays)
    - 04_효과_알파_11장\     (all 11 transparent RGBA FX overlays)
    - _file_map.json         (exact mapping back to assets/expr_chibi_v5/*.webp)
    - 적용하기_sync_back.bat (1-click sync back to Workbench + auto cache-bust!)
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image

WORKBENCH = Path(r"C:\Users\ADMIN\Documents\ChatGPT\Project Tagging Workbench")
V5_DIR = WORKBENCH / "assets" / "expr_chibi_v5"
MANIFEST_PATH = V5_DIR / "manifest.json"
OUT_ROOT = WORKBENCH / "manual_edit_expr_v5"

NICE_NAMES = {
    "__default__": "01_default",
    "> <": "02_gt_lt",
    "^ ^": "03_caret_caret",
    "half-closed eyes": "04_half_closed",
    "closed eyes": "05_closed_eyes",
    "one eye closed": "06_one_eye_closed",
    "jitome": "07_jitome",
    "rolling eyes": "08_rolling_eyes",
    "o o": "09_o_o",
    "= =": "10_eq_eq",
    "u u": "11_u_u",
    "narrowed eyes": "12_narrowed_eyes",
    "wide-eyed": "13_wide_eyed",
    "uneven eyes": "14_uneven_eyes",
    "wince": "15_wince",
}

NICE_MOUTHS = {
    "closed mouth": "01_closed_mouth",
    "open mouth": "02_open_mouth",
    ":d": "03_colon_d",
    "grin": "04_grin",
    "parted lips": "05_parted_lips",
    "wavy mouth": "06_wavy_mouth",
    "clenched teeth": "07_clenched_teeth",
    "tongue out": "08_tongue_out",
    ":3": "09_colon_3",
    ":o": "10_colon_o",
    ">:(": "11_frown_gt_colon_l",
    ":<": "12_colon_lt",
    ">:)": "13_mischievous_gt_colon_r",
    "pout": "14_pout",
    "smug": "15_smug",
    "screaming": "16_screaming",
    "dot mouth": "17_dot_mouth",
    "biting own lip": "18_biting_own_lip",
}

VARIANT_ORDER = [
    ("plain", "1_plain"),
    ("tearing_up", "2_tearing_up"),
    ("streaming_tears", "3_streaming_tears"),
    ("tearing_up_sweat", "4_tearing_up_sweat"),
    ("streaming_tears_sweat", "5_streaming_tears_sweat"),
    ("empty_eyes", "6_empty_eyes"),
    ("spiral_eyes", "7_spiral_eyes"),
]


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    dir_ref = OUT_ROOT / "00_참고_베이스"
    dir_eyes = OUT_ROOT / "01_눈_상태_94장"
    dir_mouths = OUT_ROOT / "02_입_알파_18장"
    dir_brows = OUT_ROOT / "03_눈썹_알파_6장"
    dir_fx = OUT_ROOT / "04_효과_알파_13장"
    for d in (dir_ref, dir_eyes, dir_mouths, dir_brows, dir_fx):
        d.mkdir(parents=True, exist_ok=True)

    # 0. Reference bases
    for fname in ("base_mouthless_512.png", "browless_forehead_512.png", "blank_face_512.png"):
        src = V5_DIR / fname
        if src.exists():
            shutil.copy2(src, dir_ref / fname)

    file_map: dict[str, dict] = {}

    # 1. All 94 eye_states -> PNG (RGB)
    eye_cnt = 0
    for ek, bucket in manifest["eyeStates"].items():
        prefix = NICE_NAMES.get(ek, ek.replace(" ", "_"))
        for vk, vlabel in VARIANT_ORDER:
            rel = bucket.get(vk)
            if not rel:
                continue
            src = WORKBENCH / "assets" / rel
            dst = dir_eyes / f"{prefix}__{vlabel}.png"
            Image.open(src).convert("RGB").save(dst, "PNG")
            file_map[dst.relative_to(OUT_ROOT).as_posix()] = {"target": rel, "mode": "RGB"}
            eye_cnt += 1

    # 2. All 18 mouth alpha overlays -> PNG (RGBA)
    mouth_cnt = 0
    for mk, rel in manifest["mouthLayers"].items():
        src = WORKBENCH / "assets" / rel
        fname = NICE_MOUTHS.get(mk, mk.replace(" ", "_")) + ".png"
        dst = dir_mouths / fname
        Image.open(src).convert("RGBA").save(dst, "PNG")
        file_map[dst.relative_to(OUT_ROOT).as_posix()] = {"target": rel, "mode": "RGBA"}
        mouth_cnt += 1

    # 3. All 6 brow alpha overlays -> PNG (RGBA)
    brow_cnt = 0
    for bk, rel in manifest.get("browLayers", {}).items():
        src = WORKBENCH / "assets" / rel
        dst = dir_brows / f"{bk}.png"
        Image.open(src).convert("RGBA").save(dst, "PNG")
        file_map[dst.relative_to(OUT_ROOT).as_posix()] = {"target": rel, "mode": "RGBA"}
        brow_cnt += 1

    # 4. All active FX alpha overlays -> PNG (RGBA)
    fx_keys = [
        "blush",
        "full_face_blush",
        "shaded",
        "sweat",
        "very_sweaty",
        "sweatdrop",
        "heart_pupils",
        "constricted_pupils",
        "fang",
        "heavy_breathing",
        "puff_of_air",
        "trembling",
        "twitching",
    ]
    fx_cnt = 0
    for fk in fx_keys:
        rel = manifest.get("fx", {}).get(fk)
        if not rel:
            continue
        src = WORKBENCH / "assets" / rel
        if not src.exists():
            continue
        dst = dir_fx / f"{fk}.png"
        Image.open(src).convert("RGBA").save(dst, "PNG")
        file_map[dst.relative_to(OUT_ROOT).as_posix()] = {"target": rel, "mode": "RGBA"}
        fx_cnt += 1

    (OUT_ROOT / "_file_map.json").write_text(json.dumps(file_map, ensure_ascii=False, indent=2), encoding="utf-8")

    # Write 1-click sync-back Python script & .bat wrapper
    sync_py = WORKBENCH / "system" / "tools" / "sync_manual_edits.py"
    sync_py.write_text(
        '''#!/usr/bin/env python3
"""Sync edited PNGs from manual_edit_expr_v5 back into assets/expr_chibi_v5/*.webp and bump cache version."""
from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image

WORKBENCH = Path(r"C:\\Users\\ADMIN\\Documents\\ChatGPT\\Project Tagging Workbench")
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
    m = re.search(r'const ASSET_CACHE_VER = "v(\\d+)";', js_txt)
    if m:
        next_v = int(m.group(1)) + 1
        js_txt = js_txt[: m.start()] + f'const ASSET_CACHE_VER = "v{next_v}";' + js_txt[m.end() :]
        RUNTIME_JS.write_text(js_txt, encoding="utf-8")
        print(f"Synced {updated} PNG -> WebP files and bumped ASSET_CACHE_VER to v{next_v}!")
    else:
        print(f"Synced {updated} PNG -> WebP files!")


if __name__ == "__main__":
    main()
''',
        encoding="utf-8",
    )

    bat_path = OUT_ROOT / "적용하기_sync_back.bat"
    bat_path.write_text(
        '@echo off\r\nchcp 65001 >nul\r\npython "C:\\Users\\ADMIN\\Documents\\ChatGPT\\Project Tagging Workbench\\system\\tools\\sync_manual_edits.py"\r\npause\r\n',
        encoding="utf-8",
    )

    print(f"Exported to {OUT_ROOT}: {eye_cnt} eyes + {mouth_cnt} mouths + {brow_cnt} brows + {fx_cnt} fx (+ 3 ref bases & 1-click sync .bat)")


if __name__ == "__main__":
    main()
