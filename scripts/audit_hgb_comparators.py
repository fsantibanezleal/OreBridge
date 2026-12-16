"""Correct the historical FACD and CCTF HGB comparisons without changing candidates."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from threadpoolctl import threadpool_limits

from evaluate_conditional_temporal import (
    ROOT, _aggregate, _batch_innovations, _paired_recall, load_models, row, scenarios,
)
from pipeline.model.learning import forecast_scores
from pipeline.stages.plant_evaluate import finite_history


def audit(models_root):
    candidate, _, _, hgb, _ = load_models(models_root)
    directory = ROOT / "docs/research/results"
    result = {"schema": "orebridge.hgb-comparator-audit/v1",
              "correction": "HGB uses absolute normalized innovations in forecast_scores.",
              "source_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              "checkpoint_sha256": hashlib.sha256((Path(models_root) / "forecast-model.joblib").read_bytes()).hexdigest(),
              "experiments": {}}
    for name, filename, seeds, mask in (
        ("facd", "orebridge-facd-20261212.json", range(73000, 73016), np.ones(16, dtype=bool)),
        ("cctf", "orebridge-cctf-20261215.json", range(83000, 83016), candidate["supported"]),
    ):
        source = directory / filename
        original = json.loads(source.read_text(encoding="utf-8"))
        corrected = {}
        for seed in seeds:
            cases = scenarios(seed)
            predictions = _batch_innovations(hgb, cases)
            example = cases[0]
            prepared = finite_history(np.where(example.valid, example.observed, np.nan))
            np.testing.assert_allclose(np.abs(predictions[0]), forecast_scores(hgb, prepared),
                                       rtol=1e-12, atol=1e-12, equal_nan=True)
            for case, prediction in zip(cases, predictions, strict=True):
                corrected[(case.family, case.seed, case.severity)] = row(case, np.abs(prediction) > 1, mask)
        candidate_rows = original["rows"]
        baseline = [corrected[(r["family"], r["seed"], r["severity"])] for r in candidate_rows]
        assert len(baseline) == 768
        assert all(a["scored_points"] == b["scored_points"] for a, b in zip(candidate_rows, baseline, strict=True))
        result["experiments"][name] = {
            "original_report_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "corrected_hgb": _aggregate(baseline), "paired_candidate_minus_hgb": _paired_recall(candidate_rows, baseline),
            "rows": baseline,
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    with threadpool_limits(limits=1):
        result = audit(args.models_root)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({k: {x: v[x] for x in ("corrected_hgb", "paired_candidate_minus_hgb")}
                      for k, v in result["experiments"].items()}))


if __name__ == "__main__":
    main()
