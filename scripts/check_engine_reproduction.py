"""Reproduce bound CAOS outputs locally without changing release artifacts."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.io.engines import execute_packages, fetch_artifacts  # noqa: E402


def compare_record(actual: dict, expected: dict) -> dict:
    """Compare published metrics after the export's seven-decimal rounding."""
    for key in ("id", "asset_id", "version", "lane", "source_url", "license"):
        if actual[key] != expected[key]:
            raise ValueError(f"{actual['id']}: changed {key}")
    for key in ("result_sha256", "source_sha256", "commit"):
        if actual.get(key) != expected.get(key):
            raise ValueError(f"{actual['id']}: changed {key}")
    if len(actual["metrics"]) != len(expected["metrics"]):
        raise ValueError(f"{actual['id']}: changed metric count")
    largest = 0.0
    for a, b in zip(actual["metrics"], expected["metrics"], strict=True):
        if {k: v for k, v in a.items() if k != "value"} != {k: v for k, v in b.items() if k != "value"}:
            raise ValueError(f"{actual['id']}: changed metric identity")
        difference = abs(a["value"] - b["value"])
        if not math.isclose(a["value"], b["value"], rel_tol=1e-14, abs_tol=5.1e-8):
            raise ValueError(f"{actual['id']}: changed metric value")
        largest = max(largest, difference)
    return {"id": actual["id"], "version": actual["version"], "lane": actual["lane"],
            "metrics": len(actual["metrics"]), "max_absolute_export_difference": largest,
            "result_sha256": actual.get("result_sha256"), "source_sha256": actual.get("source_sha256")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-root", type=Path, help="External cache for immutable upstream JSON")
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.offline and not args.cache_root:
        parser.error("--offline requires an external --cache-root")
    if args.cache_root and args.cache_root.resolve().is_relative_to(ROOT):
        parser.error("the source cache must be outside the repository")
    evidence = (ROOT / "data/derived/engine-evidence.json").read_bytes()
    reference = json.loads(evidence)
    lock = json.loads((ROOT / "data/sources/engines.lock.json").read_text(encoding="utf-8"))
    start = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="orebridge-engine-audit-") as temporary:
        cache = args.cache_root or Path(temporary)
        actual = fetch_artifacts(lock, cache, offline=args.offline) + execute_packages(7)
    expected = {r["id"]: r for r in reference["records"]}
    if len(expected) != len(reference["records"]) or {r["id"] for r in actual} != set(expected):
        raise ValueError("engine identity coverage mismatch")
    results = [compare_record(row, expected[row["id"]]) for row in actual]
    report = {
        "schema": "orebridge.engine-reproduction/v1",
        "evidence_sha256": hashlib.sha256(evidence).hexdigest(),
        "seed": 7, "records": results, "elapsed_seconds": time.perf_counter() - start,
        "scope": "Pinned reference artifacts and package executions; no site calibration or field validation.",
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Reproduced {len(results)} bound engine records.")


if __name__ == "__main__":
    main()
