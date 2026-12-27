import numpy as np
import pytest
import hashlib
import json
from pathlib import Path
from scipy.special import expit

from pipeline.stages import discriminative_transition as dt


def test_adversarial_transition_is_causal_and_resets_on_missing():
    rng = np.random.default_rng(38)
    p = rng.uniform(.01, .99, (25, 16))
    valid = np.ones_like(p, dtype=bool)
    valid[8:10, 2] = False
    coef = rng.normal(0, .1, 39)
    model = coef, -.2
    result = dt.score(model, p, valid)
    _, _, logits = dt.prepare(p, valid)
    expected = np.full_like(p, np.nan)
    for t in range(len(p)):
        for c in range(16):
            if not valid[t, c]:
                continue
            if t == 0 or not valid[t - 1, c]:
                expected[t, c] = p[t, c]
                continue
            probabilities = [expit(dt.design(np.array([logits[t, c]]), np.array([logits[t - 1, c]]),
                                               np.array([state]), np.array([c])) @ coef - .2)[0]
                             for state in (0, 1)]
            expected[t, c] = probabilities[0] * (1 - expected[t - 1, c]) + probabilities[1] * expected[t - 1, c]
    np.testing.assert_allclose(result, expected, atol=1e-12, equal_nan=True)
    altered = p.copy()
    altered[15:] = .999
    np.testing.assert_allclose(dt.score(model, altered, valid)[:15], result[:15], equal_nan=True)
    assert result[10, 2] == p[10, 2]


def test_adversarial_transition_rejects_invalid_probability_and_empty_fit():
    p = np.full((5, 16), .5)
    valid = np.ones_like(p, dtype=bool)
    p[2, 3] = np.inf
    with pytest.raises(ValueError, match="invalid admitted"):
        dt.score((np.zeros(39), 0), p, valid)
    with pytest.raises(ValueError, match="no adjacent"):
        dt.fit([], np.ones(16, bool))


def test_adversarial_transition_browser_summary_matches_frozen_report():
    root = Path(__file__).resolve().parents[1]
    raw = (root / "docs/research/results/discriminative-transition-20261227.json").read_bytes()
    report = json.loads(raw)
    summary = json.loads((root / "frontend/src/content/discriminative-transition.json").read_text(encoding="utf-8"))
    assert summary["sha256"] == hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    assert summary["accepted"] is report["accepted"] is False
    for row in summary["rows"]:
        source = report["aggregate"][row["id"]]
        assert (row["recall"], row["fpr"], row["eventF1"]) == (
            source["recall"], source["false_positive_rate"], source["event_f1"])
