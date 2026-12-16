from copy import deepcopy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from check_engine_reproduction import compare_record  # noqa: E402


def record():
    return {"id": "engine", "asset_id": "FL1", "version": "1", "lane": "executed",
            "source_url": "https://example.org/source", "license": "MIT",
            "result_sha256": "abc", "metrics": [{"label": "Flow", "unit": "t/h", "value": 1.123456789}]}


def test_export_rounding_only():
    actual = record()
    expected = deepcopy(actual)
    expected["metrics"][0]["value"] = 1.1234568
    assert compare_record(actual, expected)["max_absolute_export_difference"] < 5.1e-8


@pytest.mark.parametrize("field", ["asset_id", "result_sha256", "unit", "value"])
def test_reject_changed_evidence(field):
    actual = record()
    expected = deepcopy(actual)
    if field in ("unit", "value"):
        expected["metrics"][0][field] = "kg/h" if field == "unit" else 2.0
    else:
        expected[field] = "changed"
    with pytest.raises(ValueError):
        compare_record(actual, expected)
