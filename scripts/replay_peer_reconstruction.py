"""Independent array oracle for the frozen peer reconstruction test counts."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import warnings

import numpy as np
import joblib
from numpy.lib.stride_tricks import sliding_window_view

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.scenarios import FAMILIES, generate  # noqa: E402
from pipeline.model.tags import CHANNELS  # noqa: E402


def raw_residuals(case, shift):
    y, valid = case.observed, case.valid
    n, channels = y.shape
    result = np.full((n, channels), np.nan)
    delays = [c[6] for c in CHANNELS]
    nominal = [c[5] for c in CHANNELS]
    times = np.arange(n)
    for j in range(channels):
        peers = [k for k in range(channels) if k != j and (k < 12) == (j < 12) and delays[k] <= delays[j]]
        if not peers:
            continue
        indices = times[:, None] - np.array([delays[j] - delays[k] + shift for k in peers])[None, :]
        safe = np.maximum(indices, 0)
        columns = np.array(peers)[None, :]
        peer_values = np.where((indices >= 0) & valid[safe, columns], y[safe, columns] / np.array(nominal)[columns], np.nan)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            reference = np.nanmedian(peer_values, axis=1) * nominal[j]
        result[:, j] = np.where(valid[:, j], y[:, j] - reference, np.nan)
    return result


def oracle(case, center, scale, shift):
    z = (raw_residuals(case, shift) - center) / scale
    result = np.full(z.shape, np.nan)
    for j in range(z.shape[1]):
        for width in (1, 4, 12):
            windows = sliding_window_view(z[:, j], width)
            values = np.abs(windows.sum(axis=1)) / np.sqrt(width)
            result[width - 1:, j] = np.fmax(result[width - 1:, j], values)
    return result


def counts(alarm, truth):
    return {"tp": int((alarm & truth).sum()), "fp": int((alarm & ~truth).sum()),
            "fn": int((~alarm & truth).sum()), "tn": int((~alarm & ~truth).sum())}


def verify(report):
    assert report["source_sha256"] == hashlib.sha256((ROOT / "data-pipeline/pipeline/stages/peer_reconstruction.py").read_bytes()).hexdigest()
    assert report["runner_sha256"] == hashlib.sha256((ROOT / "scripts/evaluate_peer_reconstruction.py").read_bytes()).hexdigest()
    manifest = json.loads((ROOT / "docs/research/results/orebridge-cctf-20261215.json").read_text(encoding="utf8"))
    assert report["forecast_sha256"] == manifest["checkpoint_sha256"]
    assert report["facd_sha256"] == manifest["facd_model_file_sha256"]
    for name, expected in (("fit_seeds", range(131000, 131032)), ("calibration_seeds", range(132000, 132032)),
                           ("test_seeds", range(133000, 133016))):
        assert report[name] == list(expected)
    assert report["severities"] == [0.5, 1.0, 2.0, 4.0]
    model_path = ROOT / "docs/research/results" / manifest["facd_model_file"]
    assert hashlib.sha256(model_path.read_bytes()).hexdigest() == report["facd_sha256"]
    supported = np.array([m is not None for m in joblib.load(model_path)["estimators"]])
    expected = {(f, s, v) for f, *_ in FAMILIES for s in report["test_seeds"] for v in report["severities"]}
    indexed = {}
    for arm, rows in report["rows"].items():
        indexed[arm] = {(r["family"], r["seed"], r["severity"]): r for r in rows}
        assert len(rows) == len(expected) and set(indexed[arm]) == expected
    center, scale = np.array(report["center"]), np.array(report["scale"])
    cc, cs = np.array(report["control_center"]), np.array(report["control_scale"])
    thresholds = np.array([np.inf if v is None else v for v in report["thresholds"]])
    controls = np.array([np.inf if v is None else v for v in report["control_thresholds"]])
    for shift, mu, sigma, cutoff in ((0, center, scale, thresholds), (31, cc, cs, controls)):
        fit = np.concatenate([raw_residuals(generate(seed=s), shift) for s in report["fit_seeds"]])
        for j in range(16):
            values = fit[np.isfinite(fit[:, j]), j]
            if len(values) >= 100:
                np.testing.assert_allclose([mu[j], sigma[j]], [values.mean(), values.std(ddof=1)], rtol=1e-12, atol=1e-12)
        pools = [[] for _ in range(16)]
        for seed in report["calibration_seeds"]:
            for family, *_ in FAMILIES:
                for severity in report["severities"]:
                    case = generate(family, seed, severity)
                    scores = oracle(case, mu, sigma, shift)
                    for j in range(16):
                        pools[j].append(scores[np.isfinite(scores[:, j]) & ~case.fault[:, j], j])
        for j in range(16):
            values = np.concatenate(pools[j])
            if np.isfinite(cutoff[j]):
                rank = min(len(values), int(np.ceil((len(values) + 1) * (1 - .0159102)))) - 1
                np.testing.assert_allclose(cutoff[j], np.sort(values)[rank], rtol=1e-10, atol=1e-10)
    for family, seed, severity in sorted(expected):
        case = generate(family, seed, severity)
        scores = oracle(case, center, scale, 0)
        shifted = oracle(case, cc, cs, 31)
        mask = case.valid & np.isfinite(scores) & np.isfinite(shifted) & supported[None, :]
        key = (family, seed, severity)
        for arm, alarm in (("peer", scores > thresholds), ("control", shifted > controls)):
            row = indexed[arm][key]
            actual = counts(alarm[mask], case.fault[mask])
            assert all(row["numeric"][k] == v for k, v in actual.items()), (arm, key, row["numeric"], actual)
            event = counts((alarm & mask).any(axis=1), (case.fault & mask).any(axis=1))
            assert all(row["event"][k] == v for k, v in event.items()), (arm, key, event)
            assert row["scored_points"] == int(mask.sum()), (arm, key)
    keys = ("tp", "fp", "fn", "tn")
    for arm, rows in report["rows"].items():
        agg = report["aggregate"][arm]
        assert all(agg[k] == sum(r["numeric"][k] for r in rows) for k in keys)
        assert agg["event_counts"] == {k: sum(r["event"][k] for r in rows) for k in keys}
        assert np.isclose(agg["recall"], agg["tp"] / (agg["tp"] + agg["fn"]))
        assert np.isclose(agg["false_positive_rate"], agg["fp"] / (agg["fp"] + agg["tn"]))
    for ref in ("facd", "hgb"):
        blocks = np.array([[[sum(r["numeric"][k] for r in report["rows"][arm] if r["seed"] == seed)
                             for k in ("tp", "fn")] for arm in ("peer", ref)] for seed in report["test_seeds"]])
        draws = np.random.default_rng(414).integers(0, len(blocks), (5000, len(blocks)))
        sums = blocks[draws].sum(axis=1)
        delta = sums[:, 0, 0] / sums[:, 0].sum(axis=1) - sums[:, 1, 0] / sums[:, 1].sum(axis=1)
        np.testing.assert_allclose(np.quantile(delta, [.025, .975]), report["paired"][ref]["ci95"])
    a, p = report["aggregate"], report["resources"]
    statistical = (a["peer"]["recall"] > max(.8399375, a["facd"]["recall"], a["hgb"]["recall"])
                   and a["peer"]["false_positive_rate"] <= .0159102 and a["control"]["recall"] <= .05
                   and all(report["paired"][k]["ci95"][0] > 0 for k in ("facd", "hgb")))
    resources = (p["p95_ms"] <= 10 and p["peak_bytes"] <= 2 * 1024**3 and p["elapsed_seconds"] <= 300
                 and max(p["host_before"], p["host_after"]) <= 20)
    assert report["statistical_passed"] == statistical and p["passed"] == resources
    assert report["accepted"] == (statistical and resources)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify(json.loads(args.report.read_text(encoding="utf8")))
    print("Independent peer and shifted-control point/event counts verified.")
