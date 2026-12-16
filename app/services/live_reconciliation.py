"""Execute the reference WLS solver on one admitted OPC observation snapshot."""
from datetime import UTC, datetime
import hashlib
import math
from pathlib import Path

from ..config import VERSION
from pipeline.model.observations import utc_time, validate_observation

ROOT = Path(__file__).resolve().parents[2]
SOLVER = ROOT / "data-pipeline/pipeline/model/reconciliation.py"
TAGS = ("FL1.feed", "FL1.concentrate", "FL1.tailings")
MAX_SKEW_SECONDS = 5


def flotation_wls(records, now=None):
    """Return estimates bound to this snapshot, or a reason for abstention."""
    now = now or datetime.now(UTC).isoformat()
    result = {"schema": "orebridge.live-wls/v1", "engine": {
        "id": "orebridge.reference.weighted_reconcile", "version": VERSION,
        "source_sha256": hashlib.sha256(SOLVER.read_bytes()).hexdigest()},
        "state": "unavailable", "reason": "missing", "unit": "t/h", "tag_ids": list(TAGS),
        "sequence": None, "times": [], "measured": [], "estimates": []}
    selected = []
    for tag in TAGS:
        matches = [r for r in records if r.get("tag_id") == tag]
        if not matches:
            return result
        if len(matches) != 1:
            return {**result, "reason": "invalid"}
        row = matches[0]
        binding = {"tag_id": tag, "asset_id": "FL1", "unit": "t/h", "minimum": 0}
        verdict = validate_observation(row, binding, now)
        if not verdict.accepted or row.get("unit") != "t/h":
            return {**result, "reason": "invalid"}
        selected.append(row)
    if len({r["sequence"] for r in selected}) != 1 or len({r["freshness_basis"] for r in selected}) != 1:
        return {**result, "reason": "invalid"}
    times = [r["server_time"] if r["freshness_basis"] == "server" else r["source_time"] for r in selected]
    stamps = [utc_time(t).timestamp() for t in times]
    if max(stamps) - min(stamps) > MAX_SKEW_SECONDS:
        return {**result, "reason": "skew"}
    measured = [float(r["value"]) for r in selected]
    try:
        from pipeline.model.reconciliation import weighted_reconcile
        estimates = weighted_reconcile(measured, [1, 1, 1], [[1, -1, -1]], [0])["state"].tolist()
    except (ImportError, ValueError, ArithmeticError):
        return {**result, "reason": "solver-unavailable"}
    if any(not math.isfinite(v) or v < 0 for v in estimates):
        return {**result, "reason": "outside-domain"}
    return {**result, "state": "available", "reason": None, "sequence": selected[0]["sequence"],
            "times": times, "measured": measured, "estimates": estimates}
