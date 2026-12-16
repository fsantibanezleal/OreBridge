"""Independently replay parity and control point counts from the frozen report."""
import argparse
import json
from pathlib import Path
import sys

import joblib
import numpy as np
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.stages import parity_reconstruction as pr  # noqa: E402
from pipeline.model.scenarios import align  # noqa: E402


def independent_scores(model, case):
    y = align(case.observed)
    valid = align(case.valid) & np.isfinite(y)
    a = model["matrix"]
    out = np.full(y.shape, np.nan)
    for j in range(y.shape[1]):
        factors = np.flatnonzero(a[:, j])
        if not len(factors):
            continue
        numerator = np.zeros(len(y))
        denominator = np.zeros(len(y))
        for i in factors:
            columns = np.flatnonzero(a[i])
            admitted = valid[:, columns].all(axis=1)
            residual = (np.where(valid[:, columns], y[:, columns], 0) @ a[i, columns]
                        - model["mean"][i]) / model["scale"][i]
            direction = model["directions"][i, j]
            numerator[admitted] += residual[admitted] * direction
            denominator[admitted] += direction ** 2
        use = valid[:, j] & case.valid[:, j] & (denominator > 0)
        out[use, j] = np.abs(numerator[use]) / np.sqrt(denominator[use])
    out[:pr.WARMUP] = np.nan
    return out


def verify_replay(report):
    with threadpool_limits(limits=1):
        models = [pr.fit(), pr.fit(scramble=True)]
        rows = [{(r["family"], r["seed"], r["severity"]): r for r in report["rows"][name]}
                for name in ("parity", "control")]
        manifest = json.loads((ROOT / "docs/research/results/orebridge-cctf-20261215.json").read_text(encoding="utf8"))
        supported = np.array([m is not None for m in joblib.load(ROOT / "docs/research/results" / manifest["facd_model_file"])["estimators"]])
        for case in pr.cases(pr.TEST_SEEDS):
            scores = [independent_scores(m, case) for m in models]
            mask = case.valid & np.isfinite(scores[0]) & np.isfinite(scores[1]) & supported[None, :]
            for idx, key in enumerate(("thresholds", "control_thresholds")):
                alarm = scores[idx] > np.asarray(report[key])
                truth = case.fault
                counts = {"tp": int((alarm & truth & mask).sum()), "fp": int((alarm & ~truth & mask).sum()),
                          "fn": int((~alarm & truth & mask).sum()), "tn": int((~alarm & ~truth & mask).sum())}
                row = rows[idx][(case.family, case.seed, case.severity)]
                assert all(count == row["numeric"][key] for key, count in counts.items())
                assert int(mask.sum()) == row["scored_points"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify_replay(json.loads(args.report.read_text(encoding="utf8")))
    print("All held-out parity and control point counts independently replayed.")
