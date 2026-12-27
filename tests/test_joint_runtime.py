import json
from pathlib import Path

import numpy as np
import pytest
from jsonschema import Draft202012Validator
from pipeline.stages.joint_runtime import score

ROOT = Path(__file__).resolve().parents[1] / "data/derived"


@pytest.mark.parametrize("name", ["joint-runtime-model", "joint-runtime-replay"])
def test_exported_contracts(name):
    schema = json.loads((ROOT.parents[1] / "docs/contracts/schemas" / f"{name}.schema.json").read_text(encoding="utf8"))
    document = json.loads((ROOT / f"{name}.json").read_text(encoding="utf8"))
    Draft202012Validator.check_schema(schema)
    Draft202012Validator(schema).validate(document)
    document["schema"] = "invalid"
    assert not Draft202012Validator(schema).is_valid(document)


def test_portable_model_matches_frozen_replays():
    model = json.loads((ROOT / "joint-runtime-model.json").read_text(encoding="utf8"))
    replay = json.loads((ROOT / "joint-runtime-replay.json").read_text(encoding="utf8"))
    for case in replay["cases"]:
        result = score(model, case["observed"], case["valid"])
        expected = np.asarray(case["scores"], float)
        np.testing.assert_allclose(result, expected, atol=1e-10, rtol=0, equal_nan=True)


def test_portable_model_refuses_invalid_admitted_values_and_is_causal():
    model = json.loads((ROOT / "joint-runtime-model.json").read_text(encoding="utf8"))
    case = json.loads((ROOT / "joint-runtime-replay.json").read_text(encoding="utf8"))["cases"][1]
    full = score(model, case["observed"], case["valid"])
    prefix = score(model, case["observed"][:70], case["valid"][:70])
    np.testing.assert_allclose(prefix, full[:70], atol=1e-10, rtol=0, equal_nan=True)
    case["observed"][20][0] = None
    with pytest.raises(ValueError, match="finite admitted"):
        score(model, case["observed"], case["valid"])
