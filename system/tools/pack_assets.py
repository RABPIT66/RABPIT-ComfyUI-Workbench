#!/usr/bin/env python3
"""Pack distribution images and pose keypoints without changing their URLs."""
import argparse
from pathlib import Path
from tempfile import NamedTemporaryFile
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bridge"))
from asset_pak import write_pack

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def pack(root):
    assets = root / "assets"
    jobs = {}
    for folder in ("tag_img", "pose_img"):
        source = assets / folder
        entries = []
        for path in sorted(source.rglob("*")):
            if not path.is_file():
                continue
            key = path.relative_to(assets)
            suffix = path.suffix.lower()
            if suffix not in IMAGE_EXTENSIONS and not (
                folder == "pose_img" and suffix == ".txt"
                and not path.stem.lower().startswith("readme")
            ):
                continue
            if folder == "pose_img" and suffix == ".txt" and len(key.parts) == 2:
                key = key.parent / "Original" / key.name
                if (assets / key).is_file():
                    continue
            entries.append((path, key.as_posix()))
        if entries:
            jobs[folder] = entries
    if not jobs:
        raise SystemExit(f"패킹할 이미지나 좌표가 없습니다: {assets}")
    for name, entries in jobs.items():
        destination = assets / f"{name}.pak"
        with NamedTemporaryFile(dir=assets, delete=False) as temp:
            temporary = Path(temp.name)
        try:
            write_pack(temporary, entries)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)
        print(f"{destination}: {len(entries)}개, {destination.stat().st_size:,} bytes")
    return jobs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2],
                        help="태깅 툴 루트 (assets 폴더의 상위)")
    pack(parser.parse_args().root.resolve())
