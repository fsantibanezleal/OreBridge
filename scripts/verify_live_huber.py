"""Verify browser reference cases against the Python TASC implementation."""
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.reconciliation import tasc  # noqa: E402


def main():
    cases = json.loads((ROOT / "tests/fixtures/live_huber.json").read_text(encoding="utf-8"))
    for case in cases:
        result = tasc(case["measured"], case["sigma"], [[1, -1, -1]], [0])
        estimates = result["state"].tolist()
        if not all(math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-8)
                   for a, b in zip(estimates, case["estimates"], strict=True)):
            raise ValueError("Python TASC reference mismatch")
        if all(v >= 0 for v in estimates) != case["admissible"]:
            raise ValueError("Domain mismatch")
    print(f"Verified {len(cases)} Python TASC reference cases")


if __name__ == "__main__":
    main()
