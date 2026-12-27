import numpy as np
import pytest

from pipeline.stages.aligned_peer_change import features, score


def test_causal_and_missing():
    rng = np.random.default_rng(7)
    y = rng.uniform(1, 100, (40, 16))
    valid = np.ones_like(y, dtype=bool)
    p = np.full_like(y, .4)
    original = features(y, valid, p)
    changed = y.copy()
    changed[20:] *= 100
    np.testing.assert_allclose(original[:20], features(changed, valid, p)[:20])
    valid[10, 5] = False
    x = features(y, valid, p)
    assert np.isfinite(x).all()
    assert np.isnan(score(np.zeros(x.shape[-1]), 0, y, valid, p)[10, 5])


def test_reject_nonfinite_admitted():
    y = np.ones((20, 16))
    p = np.full_like(y, .5)
    valid = np.ones_like(y, dtype=bool)
    y[0, 0] = np.nan
    with pytest.raises(ValueError):
        features(y, valid, p)

def test_audited_browser_summary_matches_report():
    import hashlib
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    raw = (root / "docs/research/results/aligned-peer-change-20261227.json").read_bytes()
    report = json.loads(raw)
    summary = json.loads((root / "frontend/src/content/aligned-peer-change.json").read_text(encoding="utf-8"))
    assert summary["sha256"] == hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
    assert summary["accepted"] is report["accepted"] is False
    for row in summary["rows"]:
        source = report["aggregate"][row["id"]]
        assert (row["recall"], row["fpr"], row["eventF1"]) == (
            source["recall"], source["false_positive_rate"], source["event_f1"])
