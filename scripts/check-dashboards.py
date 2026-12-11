"""Render every example dashboard to make sure templates and example data still fit together.

    python scripts/check-dashboards.py

Imports serve.generate_html directly, so nothing is written or opened.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DASH = ROOT / "skills" / "eval-guide" / "dashboard"
sys.path.insert(0, str(DASH))

import serve  # noqa: E402

FILE_TO_STAGE = {
    "stage-orient-data.json": "orient",
    "stage-0-data.json": "discover",
    "stage-1-data.json": "plan",
    "stage-2-data.json": "generate",
    "stage-4-data.json": "interpret",
}

failures = 0
for example in sorted((DASH / "examples").glob("*.json")):
    stage = FILE_TO_STAGE.get(example.name)
    if stage is None or stage not in serve.STAGES:
        print(f"SKIP  {example.name} (no matching stage)")
        continue
    try:
        html = serve.generate_html(stage, json.loads(example.read_text(encoding="utf-8")))
        if "<!--__STAGE_CONTENT__-->" in html or len(html) < 1000:
            raise ValueError("template was not composed")
        print(f"OK    {example.name} -> {stage} ({len(html):,} bytes)")
    except Exception as e:  # noqa: BLE001
        failures += 1
        print(f"FAIL  {example.name} -> {stage}: {e}")

sys.exit(1 if failures else 0)
