#!/usr/bin/env python3
"""Sync compiled ko-sam simulator assets into Formants/dist/ko-sam/."""

from __future__ import annotations

import shutil
from pathlib import Path

KOSAM_ROOT = Path("/Users/shang/Prj2604/SAM/ko-sam")
FORMANTS_DIST = Path("/Users/shang/Prj2604/Formants/dist")


def sync_kosam_to_dist(dist_root: Path = FORMANTS_DIST, inject_portal_nav: bool = True) -> list[Path]:
    target = dist_root / "ko-sam"
    if target.exists():
        shutil.rmtree(target)
    (target / "dist").mkdir(parents=True, exist_ok=True)
    (target / "web").mkdir(parents=True, exist_ok=True)

    copied: list[Path] = []
    # index.html
    dst_idx = target / "index.html"
    shutil.copy2(KOSAM_ROOT / "index.html", dst_idx)
    copied.append(dst_idx)

    # dist/*.js (runtime ES modules only, excluding cli.js)
    for js_file in sorted((KOSAM_ROOT / "dist").glob("*.js")):
        if js_file.name == "cli.js":
            continue
        dst = target / "dist" / js_file.name
        shutil.copy2(js_file, dst)
        copied.append(dst)

    # web/*
    for web_file in sorted((KOSAM_ROOT / "web").iterdir()):
        if not web_file.is_file():
            continue
        dst = target / "web" / web_file.name
        if web_file.name == "index.html" and inject_portal_nav:
            html_text = web_file.read_text(encoding="utf-8")
            breadcrumb = (
                '<nav class="portal-nav" aria-label="포털 이동" '
                'style="max-width:1440px;margin:0 auto 8px;display:flex;gap:8px;flex-wrap:wrap;font-size:.8rem;">'
                '<a href="/" style="color:var(--muted);text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:2px 10px;background:var(--sub);">← UPA 포털</a>'
                '<a href="/locusXMX/" style="color:var(--sam);text-decoration:none;border:1px solid var(--sam);border-radius:999px;padding:2px 10px;background:var(--sam-hl);">🔀 locusXMX 비교 연구</a>'
                "</nav>\n"
            )
            html_text = html_text.replace(
                '<div class="topbar-inner">',
                breadcrumb + '    <div class="topbar-inner">',
                1,
            )
            dst.write_text(html_text, encoding="utf-8")
        else:
            shutil.copy2(web_file, dst)
        copied.append(dst)

    return copied


if __name__ == "__main__":
    files = sync_kosam_to_dist()
    print(f"Synced {len(files)} files to {FORMANTS_DIST / 'ko-sam'}")
