from fastapi.testclient import TestClient

from app.main import create_app


def test_replay_api_serves_real_graph_and_index():
    client = TestClient(create_app())
    assert len(client.get("/api/plant").json()["assets"]) == 36
    assert client.get("/api/index").json()["n_cases"] == 12
    records = client.get("/api/engines").json()["records"]
    ids = [record["id"] for record in records]
    assert len(ids) == len(set(ids))
    assert set(ids) == {
        "CAOS_ChancaDEM",
        "CAOS_OreFlow",
        "CAOS_PitForge",
        "CAOS_CutoffGrade",
        "CAOS_FragmentIQ",
        "CAOS_FrothSeg",
        "CAOS_TailWatch",
        "CAOS_RotorVitals",
        "CAOS_StockTwin",
        "CAOS_DispatchLab",
        "minehaulsim",
        "bedblend",
        "milldem",
        "oreblocks",
        "blastfrag",
        "crushdem",
    }
