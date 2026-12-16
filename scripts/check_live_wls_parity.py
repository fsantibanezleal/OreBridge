"""Check the browser's live WLS reference cases against the Python solver."""
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.reconciliation import weighted_reconcile  # noqa: E402


def main():
    fixture = json.loads((ROOT / "tests/fixtures/live_wls.json").read_text(encoding="utf-8"))
    for case in fixture["cases"]:
        projected = weighted_reconcile(case["measured"], [1, 1, 1], [[1, -1, -1]], [0])["state"]
        if not all(math.isclose(a, b, rel_tol=1e-12, abs_tol=1e-9)
                   for a, b in zip(projected, case["projected"], strict=True)):
            raise ValueError(f"Projection mismatch: {case['measured']}")
        if bool(all(value >= 0 for value in projected)) != case["admissible"]:
            raise ValueError(f"Domain mismatch: {case['measured']}")
    print(f"Verified {len(fixture['cases'])} Python WLS reference cases")


if __name__ == "__main__":
    main()
