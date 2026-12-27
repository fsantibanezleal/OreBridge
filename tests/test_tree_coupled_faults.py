from itertools import product
import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from pipeline.stages import tree_coupled_faults as tree


def test_adversarial_tree_matches_enumeration_and_ignores_missing():
    rng = np.random.default_rng(39)
    supported = np.arange(16) < 4
    valid = np.broadcast_to(supported, (500, 16)).copy()
    labels = rng.random((500, 16)) < .2
    labels[:, 1] = labels[:, 0] | (rng.random(500) < .05)
    model = tree.fit([(valid, labels)], supported)
    prior = np.full((16, 2), .5)
    p = rng.uniform(.1, .9, (3, 16))
    mask = np.broadcast_to(supported, p.shape).copy()
    mask[1, 1] = False
    actual = tree.score(model, p, mask, prior)
    for t in range(len(p)):
        weights, assignments = [], list(product((0, 1), repeat=4))
        for state in assignments:
            weight = model["root_prior"][state[model["order"][0]]]
            for parent, child, conditional in model["edges"]:
                weight *= conditional[state[parent], state[child]]
            for c in range(4):
                if mask[t, c]:
                    weight *= (p[t, c] if state[c] else 1 - p[t, c]) / prior[c, state[c]]
            weights.append(weight)
        weights = np.asarray(weights) / sum(weights)
        expected = weights @ np.asarray(assignments)
        np.testing.assert_allclose(actual[t, :4][mask[t, :4]], expected[mask[t, :4]], atol=1e-12)
    assert np.isnan(actual[1, 1])
    changed = p.copy()
    changed[2] = .99
    np.testing.assert_allclose(tree.score(model, changed, mask, prior)[:2], actual[:2], equal_nan=True)


def test_adversarial_tree_rejects_bad_evidence():
    p = np.ones((1, 16))
    p[0, 1] = np.nan
    with pytest.raises(ValueError, match="invalid admitted"):
        tree.score({}, p, np.ones_like(p, bool), np.ones((16, 2)) / 2)


def test_adversarial_tree_browser_summary_matches_frozen_report():
    root = Path(__file__).resolve().parents[1]
    raw = (root / "docs/research/results/tree-coupled-faults-20261227.json").read_bytes()
    report = json.loads(raw)
    summary = json.loads((root / "frontend/src/content/tree-coupled-faults.json").read_text(encoding="utf-8"))
    assert summary["sha256"] == hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    assert summary["accepted"] is report["accepted"] is False
    for row in summary["rows"]:
        source = report["aggregate"][row["id"]]
        assert (row["recall"], row["fpr"], row["eventF1"]) == (
            source["recall"], source["false_positive_rate"], source["event_f1"])
