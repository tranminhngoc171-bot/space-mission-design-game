#!/usr/bin/env python3
"""Build a deploy-shaped folder at <repo>/dist-local/ using stdlib only.

Copies:
  src/*     -> dist-local/
  phase2/*  -> dist-local/phase2/

Excludes:
  - dev-*.js
  - __*-* files
  - src/assets/gen/, src/assets/gen-clean/, src/assets/gen-wm-orig/
  - *.md
  - *.pyc and __pycache__/
  - raw .png sources that have a .webp sibling of the same basename in the same folder
  - _*.wav
"""

from __future__ import annotations

import argparse
import fnmatch
import os
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
DATA_DIR = ROOT / "data"
PHASE2_DIR = ROOT / "phase2"
DIST_DIR = ROOT / "dist-local"

EXCLUDED_ASSET_DIRS = {"gen", "gen-clean", "gen-wm-orig", "gen-icons", "gen-sprites"}


def is_excluded_dir(dir_path: Path, rel_root: Path) -> bool:
    name = dir_path.name
    if name == "__pycache__":
        return True
    if rel_root == SRC_DIR:
        try:
            rel = dir_path.relative_to(SRC_DIR)
            if len(rel.parts) == 2 and rel.parts[0] == "assets" and rel.parts[1] in EXCLUDED_ASSET_DIRS:
                return True
        except ValueError:
            pass
    return False


def is_excluded_file(file_path: Path, webp_stems: set[str] | None = None) -> bool:
    name = file_path.name
    lower_name = name.lower()
    if fnmatch.fnmatch(name, "dev-*.js"):
        return True
    if fnmatch.fnmatch(name, "__*-*"):
        return True
    if lower_name.endswith(".md"):
        return True
    if lower_name.endswith(".pyc"):
        return True
    if fnmatch.fnmatch(lower_name, "_*.wav"):
        return True
    if lower_name == "ambient.mp3" and file_path.parent.name.lower() == "audio":
        return True
    if file_path.suffix.lower() in {".png", ".jpg", ".jpeg"}:
        if webp_stems is not None:
            if file_path.stem.lower() in webp_stems:
                return True
        elif file_path.with_suffix(".webp").exists():
            return True
    return False


def dir_size(path: Path) -> tuple[int, int]:
    total = 0
    count = 0
    if not path.exists():
        return 0, 0
    for dp, _, fns in os.walk(path):
        for fn in fns:
            fp = Path(dp) / fn
            total += fp.stat().st_size
            count += 1
    return total, count


def copy_tree(src_root: Path, dst_root: Path) -> tuple[int, int]:
    copied_bytes = 0
    copied_files = 0
    for dp, dirnames, filenames in os.walk(src_root):
        dp_path = Path(dp)
        # Prune excluded directories in-place
        dirnames[:] = [
            d for d in dirnames
            if not is_excluded_dir(dp_path / d, src_root)
        ]
        webp_stems = {
            Path(fn).stem.lower()
            for fn in filenames
            if fn.lower().endswith(".webp")
        }
        rel_dp = dp_path.relative_to(src_root)
        target_dp = dst_root / rel_dp
        target_dp.mkdir(parents=True, exist_ok=True)
        for fn in filenames:
            fp = dp_path / fn
            if is_excluded_file(fp, webp_stems):
                continue
            out_fp = target_dp / fn
            shutil.copy2(fp, out_fp)
            copied_bytes += out_fp.stat().st_size
            copied_files += 1
    return copied_bytes, copied_files


def fmt_mb(num_bytes: int) -> str:
    return f"{num_bytes / (1024 * 1024):.2f} MB ({num_bytes:,} bytes)"


def fmt_delta(delta_bytes: int) -> str:
    sign = "+" if delta_bytes > 0 else ("-" if delta_bytes < 0 else "")
    abs_b = abs(delta_bytes)
    return f"{sign}{abs_b / (1024 * 1024):.2f} MB ({sign}{abs_b:,} bytes)"


def clean_dir(path: Path) -> None:
    if not path.exists():
        path.mkdir(parents=True, exist_ok=True)
        return
    try:
        shutil.rmtree(path)
        path.mkdir(parents=True, exist_ok=True)
    except PermissionError:
        for child in list(path.iterdir()):
            if child.is_dir() and not child.is_symlink():
                clean_dir(child)
                try:
                    child.rmdir()
                except PermissionError:
                    pass
            else:
                child.unlink()


def main() -> None:
    parser = argparse.ArgumentParser(description="Build deploy-shaped game bundle.")
    parser.add_argument("--out", type=Path, default=DIST_DIR, help="Output directory (default: dist-local)")
    args = parser.parse_args()
    out_dir: Path = args.out.resolve()

    prev_total: int | None = None
    prev_files = 0
    if out_dir.exists():
        prev_total, prev_files = dir_size(out_dir)
    clean_dir(out_dir)

    src_total, src_count = dir_size(SRC_DIR)
    data_total, data_count = dir_size(DATA_DIR)
    p2_total, p2_count = dir_size(PHASE2_DIR)
    full_total = src_total + data_total + p2_total
    full_count = src_count + data_count + p2_count

    copy_tree(SRC_DIR, out_dir)
    if DATA_DIR.exists():
        copy_tree(DATA_DIR, out_dir / "data")
    copy_tree(PHASE2_DIR, out_dir / "phase2")
    dist_total, dist_files = dir_size(out_dir)

    saved = full_total - dist_total
    pct = (saved / full_total * 100.0) if full_total else 0.0

    print(f"Full src + phase2: {fmt_mb(full_total)} across {full_count} files")
    print(f"dist-local built : {fmt_mb(dist_total)} across {dist_files} files")
    print(f"Size delta vs src: {fmt_delta(-saved)} ({pct:.1f}% reduction)")
    if prev_total is not None:
        delta_prev = dist_total - prev_total
        delta_files = dist_files - prev_files
        print(f"Size delta vs prev dist-local: {fmt_delta(delta_prev)} ({delta_files:+d} files)")


if __name__ == "__main__":
    main()
