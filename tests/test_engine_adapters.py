import hashlib
import json
from pathlib import Path

import pytest
from pipeline.model.crusher_contact import crushdem_contact_check
from pipeline.io.engines import (
    PINNED_WHEELS, consume_artifact, execute_blastfrag_reference, execute_crushdem_reference, select,
)


def test_immutable_artifact_adapter_and_metric_path():
    raw = json.dumps({"schema": "engine/v1", "result": {"recovery": 92.1}}).encode()
    source = {
        "id": "test",
        "schema": "engine/v1",
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "asset_id": "FL1",
        "source_url": "https://example.org/source",
        "commit": "a" * 40,
        "version": "1.0",
        "license": "MIT",
        "provenance": "synthetic",
        "metrics": [{"path": "result.recovery", "label": "Recovery", "unit": "%"}],
    }
    assert consume_artifact(source, raw)["metrics"][0]["value"] == 92.1
    with pytest.raises(ValueError):
        consume_artifact(source, raw + b" ")
    with pytest.raises(ValueError):
        select({"x": True}, "x")
    with pytest.raises(ValueError):
        select({"x": float("nan")}, "x")


def test_source_lock_is_public_immutable_and_asset_bound():
    lock = json.loads((Path(__file__).resolve().parents[1] / "data/sources/engines.lock.json").read_text())
    assert len(lock["sources"]) == 10
    for source in lock["sources"]:
        assert len(source["sha256"]) == 64 and len(source["commit"]) == 40
        assert source["url"].startswith("https://raw.githubusercontent.com/fsantibanezleal/")
        assert source["asset_id"] and source["metrics"]
    deferred = {row["id"]: row for row in lock["deferred"]}
    assert "CAOS_CrushDEM" not in deferred
    assert "CAOS_CrushDEM" not in {row["id"] for row in lock["unavailable"]}
    assert len(PINNED_WHEELS["crushdem"]["sha256"]) == 64
    evidence = json.loads((Path(__file__).resolve().parents[1] / "data/derived/engine-evidence.json").read_text())
    assert evidence["deferred"] == lock["deferred"]
    assert evidence["unavailable"] == lock["unavailable"]


def test_adversarial_crushdem_runs_bounded_contact_reference_without_plant_claims(monkeypatch):
    row = execute_crushdem_reference()
    assert row["id"] == "crushdem" and row["asset_id"] == "CR1"
    assert row["version"] == "0.12.0" and row["lane"] == "executed_model"
    assert row["wheel_sha256"] == PINNED_WHEELS["crushdem"]["sha256"]
    assert row["metrics"][0]["value"] == pytest.approx(.5, abs=.001)
    assert row["metrics"][1]["value"] == pytest.approx(1/6)
    sweep = row["metrics"][2:]
    assert [m["path"] for m in sweep] == [f"contact_sweep.{e:.2f}" for e in (.2, .35, .5, .7, .9)]
    for metric in sweep:
        requested = float(metric["path"].removeprefix("contact_sweep."))
        assert metric["unit"] == "fraction"
        assert abs(metric["value"] - requested) < .003
    assert "No crusher throughput" in row["provenance"]
    expected = hashlib.sha256(json.dumps(
        {k: v for k, v in row.items() if k not in {"elapsed_ms", "result_sha256"}},
        sort_keys=True, allow_nan=False,
    ).encode()).hexdigest()
    assert row["result_sha256"] == expected
    monkeypatch.setattr("pipeline.io.engines.importlib.metadata.version", lambda _: "0.0.0")
    with pytest.raises(ValueError, match="expected 0.12.0"):
        execute_crushdem_reference()


@pytest.mark.parametrize("restitution,step", [(0, .05), (1.01, .05), (float("nan"), .05),
                                             (.5, 0), (.5, float("inf")), (True, .05), (.5, True)])
def test_crusher_contact_rejects_invalid_inputs(restitution, step):
    with pytest.raises(ValueError):
        crushdem_contact_check(restitution, step)


def test_crusher_contact_custom_setting_preserves_momentum():
    coarse = crushdem_contact_check(.65, .04)
    fine = crushdem_contact_check(.65, .02)
    assert coarse["dt_s"] == pytest.approx(2 * fine["dt_s"])
    for result in (coarse, fine):
        assert result["rebound_ratio"] == pytest.approx(.65, abs=.002)
        assert result["velocity_sum_m_s"] == pytest.approx(0, abs=1e-12)


def test_blastfrag_runs_one_clean_external_reference_and_preserves_provenance():
    row = execute_blastfrag_reference()
    assert row["id"] == "blastfrag"
    assert row["asset_id"] == "PIT"
    assert row["version"] == "0.8.0"
    assert row["lane"] == "executed_model"
    assert row["config"]["protocol"] == "clean"
    assert row["config"]["blast_id"] == "En13"
    assert row["config"]["role"] == "single external reference example; not a benchmark"
    assert row["metrics"][0]["value"] == pytest.approx(470.0)
    assert row["metrics"][1]["value"] == pytest.approx(439.8715817)
    assert "not OreBridge mine observations" in row["provenance"]
    assert row["metrics"][0]["label_es"] == "Tamaño medio de fragmento medido externo"
    assert "no observaciones de la mina OreBridge" in row["provenance_es"]
    assert row["wheel_sha256"] == PINNED_WHEELS["blastfrag"]["sha256"]
    expected = hashlib.sha256(
        json.dumps(
            {k: v for k, v in row.items() if k not in {"elapsed_ms", "result_sha256"}},
            sort_keys=True,
            allow_nan=False,
        ).encode()
    ).hexdigest()
    assert row["result_sha256"] == expected


def test_blastfrag_abstains_when_published_bench_geometry_is_unavailable():
    import blastfrag as bf

    from blastfrag.models import Kuznetsov

    miami = next(row for row in bf.load_training_corpus() if row.site == "Miami")
    result = Kuznetsov().predict_one(miami)
    assert result.x50_m is None
    assert "hole diameter" in result.abstain_reason
