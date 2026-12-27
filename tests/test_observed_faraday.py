import json
from pathlib import Path

import pytest

from pipeline.model.hydromet import electrowinning


def test_observed_faraday_reference_matches_hydromet():
    ref = json.loads((Path(__file__).parent / "fixtures/observed_faraday.json").read_text(encoding="utf-8"))
    total_current = ref["current_a"] * ref["cells"]
    limit = electrowinning(total_current, 1, ref["voltage_v"])
    result = electrowinning(total_current, ref["expected"]["efficiency"], ref["voltage_v"])
    assert ref["expected"]["faradayKgH"] == pytest.approx(limit["faraday_limit_kg_h"])
    assert ref["production_tph"] * 1000 == pytest.approx(result["cathode_kg_h"])
    assert ref["expected"]["powerKw"] == pytest.approx(result["power_kw"])
    assert ref["expected"]["kwhPerKg"] == pytest.approx(result["specific_energy_kwh_kg"])
