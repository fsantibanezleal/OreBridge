"""Export the audited, compact browser summary of the frozen experiment."""

import argparse
import json
from pathlib import Path
import re

from verify_discriminative_transition import audit

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "docs/research/results/discriminative-transition-20261227.json"
OUTPUT = ROOT / "frontend/src/content/discriminative-transition.json"


def summary(commit):
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("a full source commit is required")
    verified = audit(REPORT)
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    return {
        "report": f"https://github.com/fsantibanezleal/OreBridge/blob/{commit}/docs/research/results/{REPORT.name}",
        "sha256": verified["sha256"], "accepted": report["accepted"], "cases": verified["cases_per_arm"],
        "rows": [{"id": name, "recall": report["aggregate"][name]["recall"],
                  "fpr": report["aggregate"][name]["false_positive_rate"],
                  "eventF1": report["aggregate"][name]["event_f1"]}
                 for name in ("transition", "conditional", "facd", "hgb")],
        "recallCI": report["paired"]["conditional"]["ci95"],
        "p95": report["resources"]["p95_ms"],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-commit", required=True)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = summary(args.source_commit)
    if args.check:
        if json.loads(OUTPUT.read_text(encoding="utf-8")) != result:
            raise SystemExit("browser summary differs from verified report")
    else:
        OUTPUT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
