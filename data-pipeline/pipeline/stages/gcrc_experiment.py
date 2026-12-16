"""Predeclared graph-conditioned residual experiment (synthetic reference data only)."""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import sys
import time

import joblib
import numpy as np
from sklearn.linear_model import Ridge

from ..model.learning import LAGS
from ..model.scenarios import FAMILIES, conservation_matrix, generate
from .plant_evaluate import confusion, finite_history

FIT_SEEDS = tuple(range(300, 304))
CALIBRATION_SEEDS = tuple(range(304, 308))
TEST_SEEDS = tuple(range(1000, 1016))
SEVERITIES = (0.5, 1.0, 2.0, 4.0)
ALPHA = 1.0
QUANTILE = 0.995
FPR_LIMIT = 0.0159102
RECALL_REFERENCE = 0.8399375


def signed_innovations(bundle, values):
    """Signed, dimensionless one-step residuals. No future value enters a lag."""
    values = np.asarray(values, float)
    if values.ndim != 2 or not np.isfinite(values).all():
        raise ValueError("GCRC requires an explicitly prepared finite 2-D history")
    # forecast_scores is the independently-tested causal input path. Restore sign
    # from the model prediction while retaining its frozen per-channel scale.
    x, y = np.concatenate([values[LAGS - k : len(values) - k] for k in range(1, LAGS + 1)], axis=1), values[LAGS:]
    model = bundle["model"]
    scale = bundle["scale"]
    pred = model.predict(x / np.tile(scale, LAGS)) * scale
    out = np.full(values.shape, np.nan)
    out[LAGS:] = (y - pred) / bundle["threshold"]
    return out


def forecast_alarms(innovations):
    """Match the frozen forecast score, which uses absolute residual magnitude."""
    values = np.asarray(innovations, dtype=float)
    return np.isfinite(values) & (np.abs(values) > 1.0)


def factor_graph(mode="factor", seed=221):
    """Undirected channel graph induced by authored conservation factors."""
    A = conservation_matrix()
    n = A.shape[1]
    graph = np.zeros((n, n), dtype=bool)
    if mode == "factor":
        for row in A:
            nodes = np.flatnonzero(row)
            graph[np.ix_(nodes, nodes)] = True
        np.fill_diagonal(graph, False)
    elif mode == "identity":
        return graph
    elif mode == "degree-preserving-permutation":
        graph = factor_graph("factor")
        edges = [tuple(edge) for edge in np.transpose(np.triu(graph, 1).nonzero())]
        edge_set = set(edges)
        rng = np.random.default_rng(seed)
        attempts = max(100, len(edges) * 100)
        swaps = 0
        for _ in range(attempts):
            if len(edges) < 2:
                break
            i, j = rng.choice(len(edges), size=2, replace=False)
            a, b = edges[i]
            c, d = edges[j]
            if len({a, b, c, d}) < 4:
                continue
            replacement = {(min(a, d), max(a, d)), (min(c, b), max(c, b))}
            old = {(a, b), (c, d)}
            if len(replacement) != 2 or replacement & (edge_set - old):
                continue
            edges[i], edges[j] = tuple(sorted((a, d))), tuple(sorted((c, b)))
            edge_set.difference_update(old)
            edge_set.update(replacement)
            swaps += 1
        if swaps == 0 and edges:
            raise ValueError("unable to generate degree-preserving falsification graph")
        graph[:] = False
        for a, b in edges:
            graph[a, b] = graph[b, a] = True
    else:
        raise ValueError("unknown graph mode")
    if not np.array_equal(graph, graph.T) or np.any(np.diag(graph)):
        raise ValueError("invalid channel graph")
    return graph


def _normal_innovations(bundle, seeds):
    return _batch_innovations(bundle, [generate(seed=seed) for seed in seeds])


def _batch_innovations(bundle, scenarios):
    """One vectorized HGB prediction for independent scenarios with reset histories."""
    if not scenarios:
        raise ValueError("empty scenario batch")
    features, targets, lengths = [], [], []
    for scenario in scenarios:
        if np.any(scenario.valid & ~np.isfinite(scenario.observed)):
            raise ValueError("admission mask accepts a nonfinite scenario observation")
        values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
        if values.ndim != 2 or not np.isfinite(values).all():
            raise ValueError("scenario history is not finite after explicit validity preparation")
        x = np.concatenate([values[LAGS - k : len(values) - k] for k in range(1, LAGS + 1)], axis=1)
        y = values[LAGS:]
        features.append(x / np.tile(bundle["scale"], LAGS))
        targets.append(y)
        lengths.append(len(y))
    pred = bundle["model"].predict(np.concatenate(features)) * bundle["scale"]
    pieces, offset = [], 0
    for y, n in zip(targets, lengths):
        piece = np.full((len(scenarios[0].observed), y.shape[1]), np.nan)
        piece[LAGS:] = (y - pred[offset : offset + n]) / bundle["threshold"]
        pieces.append(piece)
        offset += n
    return pieces


def fit_graph_model(bundle, graph, seeds=FIT_SEEDS, innovations=None):
    if not seeds or set(seeds) & (set(bundle["train_seeds"]) | set(bundle["calibration_seeds"])):
        raise ValueError("empty or leaked graph-fit seed group")
    samples = _normal_innovations(bundle, seeds) if innovations is None else innovations
    if not samples:
        raise ValueError("empty graph-fit innovation batch")
    rows = []
    channels = graph.shape[0]
    for sample in samples:
        sample = np.asarray(sample, dtype=float)
        if sample.ndim != 2 or sample.shape[1] != channels or sample.shape[0] <= 14:
            raise ValueError("graph-fit innovations have an invalid shape")
        values = sample[14:]
        if not np.isfinite(values).all():
            raise ValueError("graph-fit innovations must be finite after warm-up")
        rows.append(values)
    values = np.concatenate(rows, axis=0)
    neighbors, models, residual_scale = [], [], []
    for channel in range(values.shape[1]):
        idx = np.flatnonzero(graph[channel])
        neighbors.append(idx)
        if len(idx):
            estimator = Ridge(alpha=ALPHA, fit_intercept=True, solver="svd")
            estimator.fit(values[:, idx], values[:, channel])
            residual = values[:, channel] - estimator.predict(values[:, idx])
            scale = float(np.std(residual, ddof=1))
            if not np.isfinite(scale) or scale <= 1e-9:
                raise ValueError(f"rank-deficient or constant conditional residual at channel {channel}")
            models.append((estimator.intercept_, estimator.coef_))
            residual_scale.append(scale)
        else:
            # The empty-graph ablation has no conditional term; its calibrated
            # score is exactly the marginal innovation.
            models.append((0.0, np.zeros(0)))
            residual_scale.append(1.0)
    return {"graph": graph, "neighbors": neighbors, "models": models, "residual_scale": np.array(residual_scale)}


def raw_score(bundle, graph_model, values):
    values = np.asarray(values, float)
    if values.ndim != 2 or not np.isfinite(values).all():
        raise ValueError("GCRC scoring requires explicitly prepared finite history")
    innovations = signed_innovations(bundle, values)
    return score_innovations(graph_model, innovations)


def score_innovations(graph_model, innovations):
    score = np.full_like(innovations, np.nan)
    for channel, idx in enumerate(graph_model["neighbors"]):
        marginal = np.abs(innovations[:, channel])
        if len(idx):
            intercept, coef = graph_model["models"][channel]
            conditional = np.abs(innovations[:, channel] - (innovations[:, idx] @ coef + intercept)) / graph_model["residual_scale"][channel]
            score[:, channel] = np.maximum(marginal, conditional)
        else:
            score[:, channel] = marginal
    score[:14] = np.nan
    return score


def calibrate_threshold(bundle, graph_model, seeds=CALIBRATION_SEEDS, innovations=None):
    if not seeds or set(seeds) & (set(bundle["train_seeds"]) | set(bundle["calibration_seeds"]) | set(FIT_SEEDS)):
        raise ValueError("empty or leaked GCRC calibration seeds")
    rows = innovations if innovations is not None else _batch_innovations(bundle, [generate(seed=s) for s in seeds])
    scores = np.concatenate([score_innovations(graph_model, r)[14:] for r in rows])
    q = np.quantile(scores, QUANTILE, axis=0, method="higher")
    if not np.isfinite(q).all() or np.any(q <= 0):
        raise ValueError("invalid GCRC calibration quantile")
    return q


def evaluate(bundle, graph_model, threshold, scenario, innovations=None):
    if np.any(scenario.valid & ~np.isfinite(scenario.observed)):
        raise ValueError("admission mask accepts a nonfinite observation")
    prepared = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
    inference_started = time.perf_counter()
    if innovations is None:
        scores = raw_score(bundle, graph_model, prepared)
    else:
        scores = score_innovations(graph_model, innovations)
    inference_ms = (time.perf_counter() - inference_started) * 1000
    alarms = scores > threshold
    valid = scenario.valid[14:]
    truth = scenario.fault[14:]
    comparable = valid & np.isfinite(scores[14:])
    numeric = confusion(alarms[14:][comparable], truth[comparable])
    event_truth = (truth & comparable).any(axis=1)
    event_alarm = (alarms[14:] & comparable).any(axis=1)
    event = confusion(event_alarm, event_truth)
    affected = np.flatnonzero(event_truth)
    found = np.flatnonzero((alarms[14:] & truth & comparable).any(axis=1))
    delay = int(found[0] - affected[0]) if len(found) and len(affected) else None
    return {
        "family": scenario.family,
        "seed": scenario.seed,
        "severity": scenario.severity,
        "numeric": numeric,
        "event": event,
        "detection_delay_s": delay,
        "scored_points": int(comparable.sum()),
        "unscorable_points": int((~comparable).sum()),
        "inference_ms": inference_ms,
    }


def _aggregate(rows):
    counts = {k: sum(row["numeric"][k] for row in rows) for k in ("tp", "fp", "fn", "tn")}
    tp, fp, fn, tn = (counts[k] for k in ("tp", "fp", "fn", "tn"))
    event_counts = {k: sum(row["event"][k] for row in rows) for k in ("tp", "fp", "fn", "tn")}
    etp, efp, efn, _ = (event_counts[k] for k in ("tp", "fp", "fn", "tn"))
    result = {
        **counts,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
        "event_f1": 2 * etp / (2 * etp + efp + efn) if 2 * etp + efp + efn else None,
        "event_counts": event_counts,
        "scored_points": sum(row["scored_points"] for row in rows),
        "unscorable_points": sum(row["unscorable_points"] for row in rows),
    }
    latencies = [r["inference_ms"] for r in rows if "inference_ms" in r]
    if latencies:
        result["inference_p95_ms_per_scenario"] = float(np.quantile(latencies, 0.95))
    return result


def _paired_recall(candidate_rows, reference_rows, *, seed=414, resamples=5000):
    seeds = sorted(set(row["seed"] for row in candidate_rows))
    if seeds != sorted(set(row["seed"] for row in reference_rows)):
        raise ValueError("paired bootstrap seed groups differ")
    def counts(rows):
        return np.array([[sum(r["numeric"][k] for r in rows if r["seed"] == s) for k in ("tp", "fn")] for s in seeds])
    c, r = counts(candidate_rows), counts(reference_rows)
    rng = np.random.default_rng(seed)
    sampled = rng.integers(0, len(seeds), (resamples, len(seeds)))
    bc, br = c[sampled].sum(axis=1), r[sampled].sum(axis=1)
    rc = bc[:, 0] / np.maximum(bc.sum(axis=1), 1)
    rr = br[:, 0] / np.maximum(br.sum(axis=1), 1)
    return {"seed_blocks": len(seeds), "resamples": resamples, "seed": seed,
            "difference": _aggregate(candidate_rows)["recall"] - _aggregate(reference_rows)["recall"],
            "ci95": np.quantile(rc - rr, [0.025, 0.975]).tolist()}


def run(bundle, reference):
    protocol = reference.get("protocol", {})
    if protocol.get("test_seeds") != list(TEST_SEEDS) or protocol.get("severity") != list(SEVERITIES):
        raise ValueError("GCRC requires the frozen complete held-out matrix")
    if set(TEST_SEEDS) & (set(FIT_SEEDS) | set(CALIBRATION_SEEDS) | set(bundle["train_seeds"]) | set(bundle["calibration_seeds"])):
        raise ValueError("test-seed leakage")
    reference_rows = [r for r in reference["rows"] if r["method"] == "forecast"]
    expected = {(family, seed, severity) for family, *_ in FAMILIES for seed in TEST_SEEDS for severity in SEVERITIES}
    if {(r["family"], r["seed"], r["severity"]) for r in reference_rows} != expected or len(reference_rows) != len(expected):
        raise ValueError("reference forecast rows are incomplete or duplicated")
    # Reuse the exact same signed predictor innovations for all graphs: changing
    # topology must not refit, repredict or otherwise alter the HGB comparator.
    fit_innovations = _batch_innovations(bundle, [generate(seed=s) for s in FIT_SEEDS])
    calibration_innovations = _batch_innovations(bundle, [generate(seed=s) for s in CALIBRATION_SEEDS])
    scenarios = [generate(family, seed, severity) for family, *_ in FAMILIES
                 for severity in SEVERITIES for seed in TEST_SEEDS]
    test_innovations = _batch_innovations(bundle, scenarios)
    variants = {}
    for mode in ("factor", "identity", "degree-preserving-permutation"):
        graph = factor_graph(mode)
        model = fit_graph_model(bundle, graph, innovations=fit_innovations)
        threshold = calibrate_threshold(bundle, model, innovations=calibration_innovations)
        rows = [evaluate(bundle, model, threshold, scenario, innovations=innovation)
                for scenario, innovation in zip(scenarios, test_innovations)]
        variants[mode] = {"rows": rows, "aggregate": _aggregate(rows),
                          "threshold": threshold.tolist(),
                          "graph_degrees": graph.sum(axis=1).tolist()}
    paired = _paired_recall(variants["factor"]["rows"], reference_rows)
    aggregate = variants["factor"]["aggregate"]
    accepted = aggregate["recall"] > RECALL_REFERENCE and aggregate["false_positive_rate"] <= FPR_LIMIT and paired["ci95"][0] > 0
    return {
        "schema": "orebridge.gcrc-comparison/v1",
        "provenance": "authored synthetic reference plant; no field performance claim",
        "method": "Graph-Conditioned Residual Coherence (GCRC); conditional Ridge alpha=1 on signed HGB innovations; per-channel max(marginal, conditional) score",
        "protocol": {"fit_seeds": list(FIT_SEEDS), "calibration_seeds": list(CALIBRATION_SEEDS),
                     "test_seeds": list(TEST_SEEDS), "severity": list(SEVERITIES),
                     "quantile": QUANTILE, "point_adjustment": False,
                     "source_model": "frozen HGB forecast checkpoint; fit seeds 100-107, calibration seeds 200-203"},
        "predeclared_acceptance": {"recall_strictly_above": RECALL_REFERENCE,
                                   "false_positive_rate_at_most": FPR_LIMIT,
                                   "paired_recall_ci95_lower_above": 0,
                                   "accepted": bool(accepted)},
        "paired_recall_vs_forecast": paired,
        "variants": variants,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--models-root", type=Path, required=True)
    p.add_argument("--reference", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    run_to_path(a.models_root, a.reference, a.output)


def run_to_path(models_root, reference_path, output_path):
    from threadpoolctl import threadpool_limits

    with threadpool_limits(limits=2):
        checkpoint_sha256 = verify_checkpoint_manifest(models_root, reference_path, "forecast-model.joblib")
        bundle = joblib.load(Path(models_root) / "forecast-model.joblib")
        reference = json.loads(Path(reference_path).read_text(encoding="utf-8"))
        started = time.perf_counter()
        result = run(bundle, reference)
        result["checkpoint_sha256"] = checkpoint_sha256
        result["run_elapsed_seconds"] = time.perf_counter() - started
        result["environment"] = {"python": platform.python_version(),
                                  **{name: importlib.metadata.version(name) for name in
                                     ("numpy", "scipy", "scikit-learn", "joblib")}}
        result["peak_working_set_bytes"] = _peak_working_set_bytes()
        # Case-level confusion counts and event delays are sufficient to
        # independently reconstruct the aggregate while keeping the evidence compact.
        for variant in result["variants"].values():
            variant["rows"] = [
                {"family": row["family"], "seed": row["seed"], "severity": row["severity"],
                 "numeric": {key: row["numeric"][key] for key in ("tp", "fp", "fn", "tn")},
                 "event": {key: row["event"][key] for key in ("tp", "fp", "fn", "tn")},
                 "detection_delay_s": row["detection_delay_s"],
                 "scored_points": row["scored_points"], "unscorable_points": row["unscorable_points"]}
                for row in variant["rows"]
            ]
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print(json.dumps({"accepted": result["predeclared_acceptance"]["accepted"],
                          "aggregate": result["variants"]["factor"]["aggregate"],
                          "paired": result["paired_recall_vs_forecast"]}, indent=2))


def _peak_working_set_bytes():
    """Read this process's OS peak resident set on Windows; no optional package."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                    ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                    ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                    ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    psapi = ctypes.WinDLL("psapi", use_last_error=True)
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    psapi.GetProcessMemoryInfo.argtypes = (wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD)
    counters = Counters()
    counters.cb = ctypes.sizeof(counters)
    if not psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
        raise OSError(ctypes.get_last_error(), "GetProcessMemoryInfo failed")
    return int(counters.PeakWorkingSetSize)


def verify_checkpoint_manifest(models_root, reference_path, checkpoint_name):
    """Require the loaded experiment checkpoint to be the one that produced the reference matrix."""
    models_root, reference_path = Path(models_root), Path(reference_path)
    manifests = {"forecast-model.joblib": "state-model.json", "ridge-model.joblib": "state-model-ridge.json"}
    if checkpoint_name not in manifests:
        raise ValueError("unsupported experiment checkpoint")
    manifest_name = manifests[checkpoint_name]
    manifest_path = reference_path.parent / manifest_name
    checkpoint_path = models_root / checkpoint_name
    if not manifest_path.is_file() or not checkpoint_path.is_file():
        raise ValueError("reference model manifest and checkpoint must both exist")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    actual = hashlib.sha256(checkpoint_path.read_bytes()).hexdigest()
    if manifest.get("checkpoint") != checkpoint_name or manifest.get("checkpoint_sha256") != actual:
        raise ValueError(f"{checkpoint_name} does not match the committed reference model manifest")
    return actual


if __name__ == "__main__":
    main()
