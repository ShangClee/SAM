#!/usr/bin/env python3
"""Publish ko-sam directly under http://localhost:8080/SAM/ko-sam/ via `hangler update`.

Matches the flat layout used by `SAM/next/` (`index.html`, `styles.css`, `app.js`,
`dist/*.js`, `docs/*`) so the simulator opens immediately at `/SAM/ko-sam/`.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

KOSAM_ROOT = Path(__file__).resolve().parents[1]
PREFIX = "SAM/ko-sam"


def publish_file(remote_path: str, local_path: Path) -> None:
    subprocess.run(
        ["hangler", "update", remote_path, "-f", str(local_path)],
        check=True,
    )


def publish_text(remote_path: str, content: str) -> None:
    subprocess.run(
        ["hangler", "update", remote_path, "--stdin"],
        input=content.encode("utf-8"),
        check=True,
    )


def main() -> None:
    web_dir = KOSAM_ROOT / "web"
    dist_dir = KOSAM_ROOT / "dist"
    doc_path = KOSAM_ROOT / "docs" / "KO_SAM_ARCHITECTURE_AND_THEORY.md"

    # 1. Flat web assets at SAM/ko-sam/{index.html, styles.css, app.js}
    publish_file(f"{PREFIX}/index.html", web_dir / "index.html")
    publish_file(f"{PREFIX}/styles.css", web_dir / "styles.css")

    app_js = (web_dir / "app.js").read_text(encoding="utf-8")
    rewritten_js = app_js.replace('from "../dist/index.js"', 'from "./dist/index.js"')
    assert 'from "./dist/index.js"' in rewritten_js, "Expected rewritten dist import in app.js"
    publish_text(f"{PREFIX}/app.js", rewritten_js)

    # 2. Runtime ES modules at SAM/ko-sam/dist/*.js (excluding cli.js)
    for js_file in sorted(dist_dir.glob("*.js")):
        if js_file.name == "cli.js":
            continue
        publish_file(f"{PREFIX}/dist/{js_file.name}", js_file)

    # 3. Comprehensive architecture & theory doc
    if doc_path.is_file():
        publish_file(f"{PREFIX}/docs/{doc_path.name}", doc_path)

    print("Published SAM/ko-sam to http://localhost:8080/SAM/ko-sam/")


if __name__ == "__main__":
    main()
