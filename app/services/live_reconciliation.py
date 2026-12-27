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
DEFAULT_SIGMA = (10.0, 2.0, 10.0)


def parse_sigma(value):
    if value is not None and (not isinstance(value, str) or len(value) > 100):
        raise ValueError("invalid_uncertainty")
    try:
        sigma = tuple(float(v) for v in value.split(",")) if value is not None else DEFAULT_SIGMA
    except (TypeError, ValueError):
        raise ValueError("invalid_uncertainty") from None
    if len(sigma) != 3 or any(not math.isfinite(v) or not 1e-6 <= v <= 1e6 for v in sigma):
        raise ValueError("invalid_uncertainty")
    return sigma


def flotation_inputs(records, now, asset="FL1"):
    if asset not in ("FL1", "FL2"):
        raise ValueError("invalid_asset")
    tags = tuple(f"{asset}.{name}" for name in ("feed", "concentrate", "tailings"))
    selected = []
    for tag in tags:
        matches = [r for r in records if r.get("tag_id") == tag]
        if not matches:
            return "missing", [], []
        if len(matches) != 1:
            return "invalid", [], []
        row = matches[0]
        basis = row.get("freshness_basis")
        if basis not in ("source", "server"):
            return "invalid", [], []
        binding = {"tag_id": tag, "asset_id": asset, "unit": "t/h", "minimum": 0,
                   "freshness_basis": basis}
        if not validate_observation(row, binding, now).accepted or row.get("unit") != "t/h":
            return "invalid", [], []
        selected.append(row)
    if len({r["sequence"] for r in selected}) != 1 or len({r["freshness_basis"] for r in selected}) != 1:
        return "invalid", [], []
    times = [r["server_time"] if r["freshness_basis"] == "server" else r["source_time"] for r in selected]
    stamps = [utc_time(t).timestamp() for t in times]
    if max(stamps) - min(stamps) > MAX_SKEW_SECONDS:
        return "skew", [], []
    return None, selected, times


def flotation_wls(records, now=None, asset="FL1"):
    """Return estimates bound to this snapshot, or a reason for abstention."""
    now = now or datetime.now(UTC).isoformat()
    result = {"schema": "orebridge.live-wls/v1", "engine": {
        "id": "orebridge.reference.weighted_reconcile", "version": VERSION,
        "source_sha256": hashlib.sha256(SOLVER.read_bytes()).hexdigest()},
        "state": "unavailable", "reason": "missing", "unit": "t/h",
        "tag_ids": [f"{asset}.{name}" for name in ("feed", "concentrate", "tailings")],
        "sequence": None, "times": [], "measured": [], "estimates": []}
    reason, selected, times = flotation_inputs(records, now, asset)
    if reason:
        return {**result, "reason": reason}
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


def flotation_huber(records, sigma=DEFAULT_SIGMA, now=None, asset="FL1"):
    """Execute robust reconciliation with explicit absolute uncertainties in t/h."""
    sigma = parse_sigma(",".join(str(v) for v in sigma))
    now = now or datetime.now(UTC).isoformat()
    result = {"schema": "orebridge.live-huber/v1", "engine": {
        "id": "orebridge.reference.robust_reconcile", "version": VERSION,
        "source_sha256": hashlib.sha256(SOLVER.read_bytes()).hexdigest()},
        "state": "unavailable", "reason": "missing", "unit": "t/h",
        "tag_ids": [f"{asset}.{name}" for name in ("feed", "concentrate", "tailings")],
        "sigma": list(sigma), "delta": 1.5, "sequence": None, "times": [], "measured": [],
        "estimates": [], "scores": [], "iterations": 0, "converged": False}
    reason, selected, times = flotation_inputs(records, now, asset)
    if reason:
        return {**result, "reason": reason}
    measured = [float(r["value"]) for r in selected]
    try:
        from pipeline.model.reconciliation import robust_reconcile
        solved = robust_reconcile(measured, sigma, [[1, -1, -1]], [0], delta=1.5, max_iter=30)
        estimates, scores = solved["state"].tolist(), solved["score"].tolist()
    except (ImportError, ValueError, ArithmeticError):
        return {**result, "reason": "solver-unavailable"}
    if not solved["converged"]:
        return {**result, "reason": "solver-unavailable"}
    if any(not math.isfinite(v) or v < 0 for v in estimates + scores):
        return {**result, "reason": "outside-domain"}
    return {**result, "state": "available", "reason": None, "sequence": selected[0]["sequence"],
            "times": times, "measured": measured, "estimates": estimates, "scores": scores,
            "iterations": solved["iterations"], "converged": solved["converged"]}
