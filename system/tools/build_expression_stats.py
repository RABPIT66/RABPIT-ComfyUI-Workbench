#!/usr/bin/env python3
"""
Build dedicated expression statistics (assets/json/expression_stats.json &
assets/js/expression-stats.js) directly from Danbooru parquet shards.

Computes exact joint co-occurrence counts across all ~8.6M rows for:
  - 9 Mood families x intensity tiers (24 user-defined mood seeds)
  - Structural Eyes / Mouth / Eyebrows slots
  - Auto-mixed physiological & comic reaction effects
  - Scene context tags (orgasm, fellatio, winter, running, etc.)
Also records SFW (g/s) vs NSFW (q/e) split counts per tag.
"""

from __future__ import annotations

import glob
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

PARQUET_DIR = Path(r"C:\Users\ADMIN\Desktop\taging\parquet data")
WORKBENCH_ROOT = Path(r"C:\Users\ADMIN\Documents\ChatGPT\Project Tagging Workbench")
DICT_PATH = WORKBENCH_ROOT / "assets" / "json" / "tag_dictionary.json"
SEARCH_DICT_PATH = WORKBENCH_ROOT / "assets" / "json" / "search_dictionary.json"
OUT_JSON = WORKBENCH_ROOT / "assets" / "json" / "expression_stats.json"
OUT_JS = WORKBENCH_ROOT / "assets" / "js" / "expression-stats.js"

MOOD_FAMILIES = [
    {
        "id": "pleasure",
        "label": "쾌락",
        "accent": "#e879a8",
        "tiers": [
            {"level": "weak", "label": "약함", "tag": "torogao"},
            {"level": "mid", "label": "중간", "tag": "fucked silly"},
            {"level": "strong", "label": "강함", "tag": "ahegao"},
        ],
    },
    {
        "id": "shyness",
        "label": "부끄러움",
        "accent": "#f08a8a",
        "tiers": [
            {"level": "weak", "label": "약화", "tag": "shy"},
            {"level": "mid", "label": "중간", "tag": "embarrassed"},
            {"level": "strong", "label": "강화", "tag": "flustered"},
        ],
    },
    {
        "id": "fatigue",
        "label": "지침/졸림",
        "accent": "#7da7d9",
        "tiers": [
            {"level": "weak", "label": "약화", "tag": "exhausted"},
            {"level": "mid", "label": "중간", "tag": "sleepy"},
            {"level": "strong", "label": "강화", "tag": "sleeping"},
        ],
    },
    {
        "id": "fear",
        "label": "놀람/공포",
        "accent": "#b58ce8",
        "tiers": [
            {"level": "weak", "label": "약화", "tag": "nervous"},
            {"level": "mid", "label": "중간", "tag": "surprised"},
            {"level": "strong", "label": "강화", "tag": "scared"},
        ],
    },
    {
        "id": "teasing",
        "label": "유혹/장난",
        "accent": "#d97fd0",
        "tiers": [
            {"level": "mid", "label": "중간", "tag": "naughty face"},
            {"level": "strong", "label": "강화", "tag": "seductive smile"},
        ],
    },
    {
        "id": "joy",
        "label": "즐거움",
        "accent": "#e6b450",
        "tiers": [
            {"level": "weak", "label": "약화", "tag": "smile"},
            {"level": "mid", "label": "중간", "tag": "happy"},
            {"level": "strong", "label": "강화", "tag": "excited"},
        ],
    },
    {
        "id": "sadness",
        "label": "슬픔",
        "accent": "#6aa8d6",
        "tiers": [
            {"level": "mid", "label": "중간", "tag": "crying"},
            {"level": "strong", "label": "강화", "tag": "sad"},
        ],
    },
    {
        "id": "neutral",
        "label": "무표정",
        "accent": "#94a3b8",
        "tiers": [
            {"level": "mid", "label": "중간", "tag": "expressionless"},
            {"level": "strong", "label": "강화", "tag": "blank stare"},
        ],
    },
    {
        "id": "anger",
        "label": "삐짐/분노",
        "accent": "#e06c65",
        "tiers": [
            {"level": "weak", "label": "약화", "tag": "frown"},
            {"level": "mid", "label": "중간", "tag": "annoyed"},
            {"level": "strong", "label": "강화", "tag": "angry"},
        ],
    },
]

EYE_TAGS = [
    "> <",
    "^ ^",
    "half-closed eyes",
    "closed eyes",
    "one eye closed",
    "jitome",
    "rolling eyes",
    "o o",
    "= =",
    "u u",
    "narrowed eyes",
    "wide-eyed",
    "uneven eyes",
    "wince",
]

MOUTH_TAGS = [
    "closed mouth",
    "open mouth",
    ":d",
    "grin",
    "parted lips",
    "wavy mouth",
    "clenched teeth",
    "tongue out",
    ":3",
    ":o",
    ">:(",
    ":<",
    ">:)",
    "pout",
    "smug",
    "screaming",
    "dot mouth",
    "biting own lip",
]

EYEBROW_TAGS = [
    "v-shaped eyebrows",
    "furrowed brow",
    "raised eyebrows",
    "raised eyebrow",
]

EFFECT_GROUPS = {
    "blush": ["blush", "light blush", "full-face blush", "nose blush", "ear blush", "body blush", "blush stickers"],
    "sweat": ["sweat", "very sweaty", "sweatdrop"],
    "breath": ["heavy breathing", "puff of air"],
    "tremble": ["trembling", "twitching"],
    "tears": ["tearing up", "tears", "streaming tears", "crying with eyes open"],
    "saliva": ["saliva", "drooling", "saliva trail"],
    "eye_fx": ["heart-shaped pupils", "constricted pupils", "empty eyes", "@ @"],
    "mouth_fx": ["fang"],
    "symbol": ["spoken heart", "spoken anger vein", "spoken ellipsis", "question mark", "exclamation mark", "zzz", "emphasis lines", "shaded face"],
}

CONTEXT_TAGS = [
    "orgasm",
    "female orgasm",
    "sex",
    "vaginal",
    "anal",
    "fellatio",
    "deepthroat",
    "ball gag",
    "bondage",
    "cunnilingus",
    "handjob",
    "paizuri",
    "fingering",
    "after sex",
    "rape",
    "drunk",
    "wet",
    "steaming body",
    "winter",
    "snow",
    "running",
    "pain",
    "laughing",
    "yawning",
]

KOR_FALLBACK = {
    "torogao": "토로가오",
    "fucked silly": "가버린 얼굴",
    "ahegao": "아헤가오",
    "shy": "부끄러움",
    "embarrassed": "민망함",
    "flustered": "당황함",
    "exhausted": "지침",
    "sleepy": "졸림",
    "sleeping": "수면",
    "nervous": "긴장",
    "surprised": "놀람",
    "scared": "공포",
    "naughty face": "장난스러움",
    "seductive smile": "유혹 미소",
    "smile": "미소",
    "happy": "행복",
    "excited": "신남/흥분",
    "crying": "울음",
    "sad": "슬픔",
    "expressionless": "무표정",
    "blank stare": "멍한 시선",
    "frown": "찡그림",
    "annoyed": "짜증남",
    "angry": "분노",
    "> <": "꽉 감은 눈",
    "^ ^": "웃는 눈",
    "half-closed eyes": "반쯤 감은 눈",
    "closed eyes": "감은 눈",
    "one eye closed": "윙크/한쪽 눈",
    "jitome": "지토메(졸눈)",
    "rolling eyes": "눈동자 올라감",
    "empty eyes": "공허한 눈",
    "o o": "동그란 눈(o_o)",
    "= =": "찍찍이 눈(=_=)",
    "u u": "내려감은 눈",
    "narrowed eyes": "가늘게 뜬 눈",
    "constricted pupils": "동공 수축",
    "wide-eyed": "크게 뜬 눈",
    "@ @": "빙글빙글 눈",
    "uneven eyes": "짝짝이 눈",
    "glaring": "노려봄",
    "heart-shaped pupils": "하트 동공",
    "wince": "움찔/찡그림",
    "closed mouth": "다문 입",
    "open mouth": "벌린 입",
    ":d": "활짝 웃는 입",
    "grin": "이빨 미소",
    "parted lips": "살짝 벌린 입술",
    "wavy mouth": "물결 입",
    "clenched teeth": "악문 이빨",
    "tongue out": "혀 내밀기",
    ":3": "고양이 입",
    ":o": "약간 벌린 입",
    ">:(": "입꼬리 내림",
    ":<": "마따끄 입",
    ">:)": "입꼬리 올림",
    "puffy cheeks": "볼 부풀리기",
    "pout": "입 삐죽",
    "smirk": "피식 웃음",
    "smug": "우쭐함",
    "screaming": "비명",
    "dot mouth": "점 입",
    "biting own lip": "입술 깨물기",
    ":p": "메롱(:p)",
    "fang": "송곳니",
    "evil smile": "사악한 미소",
    "light smile": "옅은 미소",
    "light frown": "살짝 찡그림",
    "moaning": "신음",
    "v-shaped eyebrows": "V자 눈썹",
    "furrowed brow": "찡그린 눈썹",
    "raised eyebrows": "치켜올린 눈썹",
    "raised eyebrow": "한쪽 눈썹 올림",
    "blush": "홍조",
    "light blush": "옅은 홍조",
    "full-face blush": "풀페이스 홍조",
    "nose blush": "코 홍조",
    "ear blush": "귀 홍조",
    "body blush": "몸 홍조",
    "blush stickers": "홍조 스티커",
    "sweat": "땀",
    "very sweaty": "흐르는 땀",
    "nervous sweating": "식은땀",
    "flying sweatdrops": "날아가는 땀",
    "sweatdrop": "땀방울 기호",
    "heavy breathing": "거친 숨결",
    "puff of air": "입김",
    "trembling": "떨림",
    "twitching": "경련",
    "tearing up": "눈물 고임",
    "tears": "눈물",
    "streaming tears": "흐르는 눈물",
    "crying with eyes open": "눈 뜨고 울기",
    "saliva": "침",
    "drooling": "침 흘리기",
    "saliva trail": "침 자국",
    "spoken heart": "하트 말풍선",
    "spoken anger vein": "분노 말풍선",
    "spoken ellipsis": "... 말풍선",
    "question mark": "물음표",
    "exclamation mark": "느낌표",
    "zzz": "수면 기호",
    "emphasis lines": "집중선",
    "shaded face": "얼굴 그림자",
}


def load_korean_labels() -> dict[str, str]:
    labels = dict(KOR_FALLBACK)
    if SEARCH_DICT_PATH.exists():
        try:
            with SEARCH_DICT_PATH.open("r", encoding="utf-8") as f:
                sd = json.load(f)
            for it in sd:
                name = str(it.get("english_name") or "").strip().lower().replace("_", " ")
                kor = str(it.get("korean_name") or "").strip()
                if name and kor and name not in labels:
                    labels[name] = kor
        except Exception as exc:
            print(f"[warn] search_dictionary load failed: {exc}", file=sys.stderr)
    if DICT_PATH.exists():
        try:
            with DICT_PATH.open("r", encoding="utf-8") as f:
                td = json.load(f)
            for g in td.get("groups", []):
                for sg in g.get("subgroups", []):
                    for t in sg.get("tags", []):
                        name = str(t.get("tag") or "").strip().lower().replace("_", " ")
                        kor = str(t.get("kor_label") or "").strip()
                        if name and kor:
                            labels[name] = kor
        except Exception as exc:
            print(f"[warn] tag_dictionary load failed: {exc}", file=sys.stderr)
    return labels


def build_vocab() -> list[str]:
    ordered: list[str] = []
    seen: set[str] = set()

    def add(tag: str) -> None:
        norm = tag.strip().lower().replace("_", " ")
        if norm and norm not in seen:
            seen.add(norm)
            ordered.append(norm)

    for fam in MOOD_FAMILIES:
        for tier in fam["tiers"]:
            add(tier["tag"])
    for t in EYE_TAGS:
        add(t)
    for t in MOUTH_TAGS:
        add(t)
    for t in EYEBROW_TAGS:
        add(t)
    for grp_tags in EFFECT_GROUPS.values():
        for t in grp_tags:
            add(t)
    for t in CONTEXT_TAGS:
        add(t)
    return ordered


def main() -> None:
    t0 = time.time()
    vocab = build_vocab()
    n = len(vocab)
    tag_to_idx = {t: i for i, t in enumerate(vocab)}
    print(f"Vocab size: {n} tags")

    parquet_files = sorted(glob.glob(str(PARQUET_DIR / "*.parquet")))
    if not parquet_files:
        raise SystemExit(f"No parquet files found in {PARQUET_DIR}")
    print(f"Scanning {len(parquet_files)} parquet files...")

    total_rows = 0
    sfw_rows = 0
    nsfw_rows = 0
    counts = [0] * n
    sfw_counts = [0] * n
    nsfw_counts = [0] * n
    joint = [[0] * n for _ in range(n)]

    # Local bindings for inner-loop speed
    lookup = tag_to_idx.get
    for fi, path in enumerate(parquet_files):
        ft = time.time()
        pf = pq.ParquetFile(path)
        file_rows = 0
        for batch in pf.iter_batches(batch_size=131072, columns=["general", "rating"]):
            gen_list = batch.column(0).to_pylist()
            rat_list = batch.column(1).to_pylist()
            rows_in_batch = len(gen_list)
            total_rows += rows_in_batch
            file_rows += rows_in_batch

            for gen, rat in zip(gen_list, rat_list):
                is_nsfw = rat == "q" or rat == "e"
                if is_nsfw:
                    nsfw_rows += 1
                else:
                    sfw_rows += 1
                if not gen:
                    continue
                hits = []
                for raw in gen.split(", "):
                    idx = lookup(raw)
                    if idx is not None:
                        hits.append(idx)
                m = len(hits)
                if m == 0:
                    continue
                if m == 1:
                    h0 = hits[0]
                    counts[h0] += 1
                    if is_nsfw:
                        nsfw_counts[h0] += 1
                    else:
                        sfw_counts[h0] += 1
                    joint[h0][h0] += 1
                else:
                    if m > 2:
                        hits = sorted(set(hits))
                        m = len(hits)
                    elif hits[0] == hits[1]:
                        h0 = hits[0]
                        counts[h0] += 1
                        if is_nsfw:
                            nsfw_counts[h0] += 1
                        else:
                            sfw_counts[h0] += 1
                        joint[h0][h0] += 1
                        continue
                    for a in range(m):
                        ia = hits[a]
                        counts[ia] += 1
                        if is_nsfw:
                            nsfw_counts[ia] += 1
                        else:
                            sfw_counts[ia] += 1
                        row_a = joint[ia]
                        row_a[ia] += 1
                        for b in range(a + 1, m):
                            ib = hits[b]
                            row_a[ib] += 1
                            joint[ib][ia] += 1

        print(f"  [{fi + 1:2d}/{len(parquet_files)}] {os.path.basename(path)}: {file_rows:,} rows ({time.time() - ft:.1f}s)")

    elapsed = time.time() - t0
    print(f"Done scanning {total_rows:,} rows (SFW={sfw_rows:,}, NSFW={nsfw_rows:,}) in {elapsed:.1f}s")

    # Sanity check: print all 24 mood seed counts
    print("\n=== MOOD SEED COUNTS ===")
    for fam in MOOD_FAMILIES:
        parts = []
        for tier in fam["tiers"]:
            i = tag_to_idx[tier["tag"]]
            parts.append(f"{tier['label']}:{tier['tag']}={counts[i]:,} (SFW {sfw_counts[i]:,}/NSFW {nsfw_counts[i]:,})")
        print(f"  [{fam['label']}] " + " | ".join(parts))

    labels = load_korean_labels()

    # Store upper-triangular flat joint array to keep file compact (~90KB)
    # Index for i <= j: i * n - (i * (i - 1)) // 2 + (j - i)
    upper = []
    for i in range(n):
        row = joint[i]
        for j in range(i, n):
            upper.append(int(row[j]))

    payload = {
        "schemaVersion": 1,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "source": "danbooru-parquet-12shards",
        "totalRows": int(total_rows),
        "sfwRows": int(sfw_rows),
        "nsfwRows": int(nsfw_rows),
        "moodFamilies": MOOD_FAMILIES,
        "slots": {
            "eyes": [t.lower() for t in EYE_TAGS],
            "mouth": [t.lower() for t in MOUTH_TAGS],
            "eyebrows": [t.lower() for t in EYEBROW_TAGS],
            "effects": EFFECT_GROUPS,
            "context": [t.lower() for t in CONTEXT_TAGS],
        },
        "tags": vocab,
        "labels": {t: labels.get(t, t) for t in vocab},
        "counts": [int(c) for c in counts],
        "sfwCounts": [int(c) for c in sfw_counts],
        "nsfwCounts": [int(c) for c in nsfw_counts],
        "jointUpper": upper,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JS.parent.mkdir(parents=True, exist_ok=True)
    json_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT_JSON.write_text(json_text, encoding="utf-8")
    OUT_JS.write_text("window.TaggerExpressionStats=" + json_text + ";\n", encoding="utf-8")
    print(f"Wrote {OUT_JSON} ({len(json_text):,} bytes) and {OUT_JS}")


if __name__ == "__main__":
    main()
