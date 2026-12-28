"""Adversarial site bindings and real gateway reconciliation."""
from datetime import UTC, datetime, timedelta
import json

from fastapi.testclient import TestClient
import pytest

from app.gateway import GatewayConfig
from app.main import create_app
from app.site_engine_bindings import MODELS, project_histories, project_records, validate_bindings
from app.site_graph import reference_graph, validate_site_graph

TOKEN = "test-local-gateway-token-32-characters"


def validate_result(data):
    from pathlib import Path
    from jsonschema import Draft202012Validator, FormatChecker
    from referencing import Registry, Resource

    directory = Path(__file__).resolve().parents[1] / "docs/contracts/schemas"
    resources = [(p.name, Resource.from_contents(json.loads(p.read_text(encoding="utf-8"))))
                 for p in directory.glob("*.schema.json")]
    schema = json.loads((directory/"site-engine-result.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator(schema, registry=Registry().with_resources(resources),
                         format_checker=FormatChecker()).validate(data)


def site():
    ref = reference_graph()
    assets, tags, bindings = [], [], []
    for model, (canonical, roles) in MODELS.items():
        asset_id = "SITE_" + canonical
        asset = next(a for a in ref["assets"] if a["id"] == canonical)
        assets.append({**asset, "id": asset_id})
        mapping = {}
        for role, unit in roles:
            tag_id = asset_id + "." + role
            mapping[role] = tag_id
            tags.append({"tag_id": tag_id, "asset_id": asset_id, "unit": unit,
                         "minimum": 0, "label": {"en": role, "es": role}})
        bindings.append({"model": model, "asset_id": asset_id, "tags": mapping})
    graph = {**ref, "id": "operator-test", "revision": "site-test-1",
             "provenance": "operator_supplied_unverified", "assets": assets, "tags": tags, "streams": []}
    return graph, bindings, ref


def records(graph):
    now = datetime.now(UTC).isoformat()
    values = {"feed": 720, "concentrate": 18.6, "tailings": 701.4,
              "speed": 19, "fill": 30, "payload": 200, "cycle": 900,
              "stack_grade": 1.2, "reclaim_grade": 1.1}
    return [{"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
             "value": values[t["tag_id"].split(".")[1]], "source_time": now, "server_time": now,
             "receipt_time": now, "sequence": 5, "quality": "good", "freshness_basis": "source"}
            for t in graph["tags"]]


def test_adversarial_binding_rejects_semantic_conflicts():
    graph, bindings, ref = site()
    validate_site_graph(graph)
    assert validate_bindings(bindings, graph, ref) == bindings
    for patch in ({"model": "unknown"}, {"asset_id": "SITE_SAG"},
                  {"tags": {"feed": "SITE_FL1.feed"}},
                  {"tags": {"feed": "SITE_FL2.feed", "concentrate": "SITE_FL1.concentrate",
                            "tailings": "SITE_FL1.tailings"}},
                  {"tags": {"feed": "SITE_FL1.feed", "concentrate": "SITE_FL1.feed",
                            "tailings": "SITE_FL1.tailings"}}):
        with pytest.raises(ValueError):
            validate_bindings([{**bindings[0], **patch}], graph, ref)
    graph["tags"][0]["unit"] = "m3/h"
    with pytest.raises(ValueError):
        validate_bindings(bindings, graph, ref)
    graph["tags"][0]["unit"] = "t/h"
    with pytest.raises(ValueError):
        validate_bindings([bindings[0], bindings[0]], graph, ref)


def test_adversarial_projection_preserves_site_evidence():
    graph, bindings, _ = site()
    rows = records(graph)
    now = datetime.now(UTC).isoformat()
    for binding in bindings:
        if binding["model"] == "bedblend":
            continue
        projected, evidence = project_records(binding, rows, graph, now)
        canonical, roles = MODELS[binding["model"]]
        for p, e, (role, _) in zip(projected, evidence, roles, strict=True):
            assert e in rows and e["asset_id"] == binding["asset_id"]
            assert p == {**e, "asset_id": canonical, "tag_id": canonical + "." + role}
    binding = bindings[-1]
    histories = [{"tag_id": tag, "asset_id": binding["asset_id"], "unit": "%", "samples": []}
                 for tag in binding["tags"].values()]
    projected = project_histories(binding, histories)
    assert projected[0]["tag_id"] == "ROM.stack_grade"
    assert histories[0]["tag_id"] == "SITE_ROM.stack_grade"
    with pytest.raises(ValueError):
        project_histories(binding, histories[::-1])


def test_adversarial_projection_refuses_missing_and_duplicate_inputs():
    graph, bindings, _ = site()
    rows = records(graph)
    now = datetime.now(UTC).isoformat()
    b = bindings[0]
    tag = b["tags"]["feed"]
    first = next(r for r in rows if r["tag_id"] == tag)
    for invalid in ([r for r in rows if r["tag_id"] != tag], rows + [first],
                    [{**r, "quality": "bad"} if r is first else r for r in rows],
                    [{**r, "source_time": (datetime.now(UTC)-timedelta(minutes=2)).isoformat()} if r is first
                     else r for r in rows],
                    [{**r, "asset_id": "OTHER"} if r is first else r for r in rows]):
        with pytest.raises(ValueError):
            project_records(b, invalid, graph, now)


def test_adversarial_site_gateway_binds_displayed_snapshot_and_refuses_bad_configuration(tmp_path):
    graph, bindings, _ = site()
    gp, bp = tmp_path/"graph.json", tmp_path/"bindings.json"
    gp.write_text(json.dumps(graph), encoding="utf-8")
    bp.write_text(json.dumps(bindings), encoding="utf-8")
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, allow_local_test=True,
                        site_graph_path=str(gp), engine_bindings_path=str(bp),
                        bindings=tuple({"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
                                        "node_id": "ns=2;s="+t["tag_id"], "freshness_basis": "source"}
                                       for t in graph["tags"]))

    class Reader:
        rows = None
        calls = 0

        async def read(self):
            self.calls += 1
            return self.rows if self.rows is not None else records(graph)

    reader = Reader()
    client = TestClient(create_app(cfg, reader))
    headers = {"Authorization": "Bearer " + TOKEN}
    assert client.get("/api/site-engine-bindings").status_code == 401
    assert client.get("/api/site-engine-bindings", headers=headers).json()["bindings"] == bindings
    assert client.get("/api/models/site/unknown", headers=headers).status_code == 404
    observed = client.get("/api/observations", headers=headers).json()["records"]
    sequence = observed[0]["sequence"]
    calls = reader.calls
    reader.rows = []
    for model in ("flotation_rougher", "flotation_cleaner"):
        response = client.get(f"/api/models/site/{model}?sequence={sequence}", headers=headers)
        assert response.status_code == 200, response.text
        assert all(r in observed for r in response.json()["evidence"])
    assert reader.calls == calls
    assert client.get("/api/models/site/flotation_rougher?sequence=999", headers=headers).status_code == 409
    assert client.get("/api/models/site/flotation_rougher?sequence=-1", headers=headers).status_code == 422
    assert client.get(f"/api/models/site/bedblend?sequence={sequence}", headers=headers).status_code == 422
    reader.rows = None
    for model in ("flotation_rougher", "flotation_cleaner"):
        response = client.get("/api/models/site/"+model, headers=headers)
        assert response.status_code == 200, response.text
        data = response.json()
        validate_result(data)
        assert data["graph_revision"] == graph["revision"]
        assert all(r["asset_id"] == data["binding"]["asset_id"] for r in data["evidence"])
        assert data["result"]["analysis"]["state"] == data["result"]["huber"]["state"] == "available"
    reader.rows = []
    assert client.get("/api/models/site/flotation_rougher", headers=headers).status_code == 422
    from dataclasses import replace
    incomplete = replace(cfg, bindings=cfg.bindings[1:])
    assert TestClient(create_app(incomplete, reader)).get("/api/site-engine-bindings", headers=headers).status_code == 503
    bp.write_text('[{"model":"unknown"}]', encoding="utf-8")
    assert TestClient(create_app(cfg, reader)).get("/api/site-engine-bindings", headers=headers).status_code == 503


def test_site_result_example_matches_contract():
    from pathlib import Path
    example = Path(__file__).resolve().parents[1] / "docs/contracts/examples/site-engine-result.json"
    validate_result(json.loads(example.read_text(encoding="utf-8")))

def test_site_model_adapters_preserve_engine_contracts(tmp_path, monkeypatch):
    from pathlib import Path
    from app.services import live_milldem, live_minehaul

    graph, bindings, _ = site()
    gp, bp = tmp_path/"graph.json", tmp_path/"bindings.json"
    gp.write_text(json.dumps(graph), encoding="utf-8")
    bp.write_text(json.dumps(bindings), encoding="utf-8")
    root = Path(__file__).resolve().parents[1] / "docs/contracts/examples"
    mill = json.loads((root/"live-milldem.json").read_text(encoding="utf-8"))
    haul = json.loads((root/"live-minehaul.json").read_text(encoding="utf-8"))
    geometry = tmp_path/"geometry.json"
    geometry.write_text(json.dumps(mill["inputs"]["geometry"]), encoding="utf-8")
    scenario = tmp_path/"scenario.json"
    scenario.write_text(json.dumps({"same_truck_route_confirmed": True, "spec": {
        "schema": "minehaulsim.minespec/v1", "kind": "openpit", "trucks": [{}], "loaders": [{}],
        "dumps": [{}], "network": {"nodes": [{}, {}], "segments": [{}]}}}), encoding="utf-8")
    blend = tmp_path/"blend.json"
    blend.write_text(json.dumps({"parcel_tonnes": 40, "same_mass_and_assay_confirmed": True}), encoding="utf-8")

    async def mill_worker(inputs):
        assert inputs["fill"] == .3
        return {"engine": mill["engine"], "metrics": mill["metrics"]}

    async def haul_worker(spec):
        assert spec["kind"] == "openpit"
        return {"engine": haul["engine"], "metrics": haul["metrics"], "nominal_payload_t": 200}

    monkeypatch.setattr(live_milldem, "run_model", mill_worker)
    monkeypatch.setattr(live_minehaul, "run_model", haul_worker)
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, allow_local_test=True,
                        site_graph_path=str(gp), engine_bindings_path=str(bp), milldem_config_path=str(geometry),
                        minehaul_config_path=str(scenario), bedblend_config_path=str(blend),
                        bindings=tuple({"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
                                        "node_id": "ns=2;s="+t["tag_id"], "freshness_basis": "source"}
                                       for t in graph["tags"]))

    class Reader:
        async def read(self):
            return records(graph)

        async def read_history(self, tag, start, end, limit, *, strict):
            assert strict and limit == 120
            scale = .1 if tag.endswith("stack_grade") else .05
            return {"schema": "orebridge.history/v1", "source": "site-opc-ua", "tag_id": tag,
                    "asset_id": "SITE_ROM", "unit": "%", "freshness_basis": "source",
                    "start": start.isoformat(), "end": end.isoformat(), "truncated": False,
                    "samples": [{"time": (end-timedelta(minutes=10-i)).isoformat(),
                                 "value": 1+i*scale, "quality": "good"} for i in range(10)]}

    client = TestClient(create_app(cfg, Reader()))
    for model in ("milldem", "minehaul", "bedblend"):
        response = client.get("/api/models/site/"+model, headers={"Authorization": "Bearer "+TOKEN})
        assert response.status_code == 200, response.text
        result = response.json()
        validate_result(result)
        assert result["result"]["graph_revision"] == graph["revision"]
        assert all(row["asset_id"] == result["binding"]["asset_id"] for row in result["evidence"])


def test_adversarial_site_binding_real_opc_ua_reconciliation(tmp_path):
    import asyncio
    import socket
    import httpx
    from asyncua import Server, ua

    async def run():
        graph, bindings, _ = site()
        gp, bp = tmp_path/"graph.json", tmp_path/"bindings.json"
        gp.write_text(json.dumps(graph), encoding="utf-8")
        bp.write_text(json.dumps(bindings[:1]), encoding="utf-8")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        server = Server()
        await server.init()
        endpoint = f"opc.tcp://127.0.0.1:{port}"
        server.set_endpoint(endpoint)
        ns = await server.register_namespace("urn:orebridge:operator-binding-test")
        source, nodes = [], []
        for row in records(graph)[:3]:
            node = await server.nodes.objects.add_variable(ua.NodeId(row["tag_id"], ns), row["tag_id"], float(row["value"]))
            value = ua.DataValue(ua.Variant(float(row["value"]), ua.VariantType.Double))
            value.SourceTimestamp = datetime.now(UTC)
            await node.write_value(value)
            nodes.append(node)
            source.append({"tag_id": row["tag_id"], "asset_id": row["asset_id"], "unit": row["unit"],
                           "node_id": node.nodeid.to_string(), "freshness_basis": "source"})
        cfg = GatewayConfig(endpoint=endpoint, token=TOKEN, allow_local_test=True, bindings=tuple(source),
                            site_graph_path=str(gp), engine_bindings_path=str(bp))
        async with server:
            from app.gateway import OPCReader
            reader = OPCReader(cfg)
            try:
                subset = await reader.read_selected([source[0]["tag_id"]])
                assert [r["tag_id"] for r in subset] == [source[0]["tag_id"]]
                with pytest.raises(ValueError):
                    await reader.read_selected([source[0]["tag_id"], "unknown"])
                with pytest.raises(ValueError):
                    await reader.read_selected([])
            finally:
                await reader.close()
            app = create_app(cfg)
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                    headers = {"Authorization": "Bearer "+TOKEN}
                    # The test server and client may take longer than the freshness
                    # window to start. Publish a fresh source batch after startup.
                    for node, row in zip(nodes, records(graph)[:3], strict=True):
                        value = ua.DataValue(ua.Variant(float(row["value"]), ua.VariantType.Double))
                        value.SourceTimestamp = datetime.now(UTC)
                        await node.write_value(value)
                    observed = await client.get("/api/observations", headers=headers)
                    assert observed.status_code == 200, observed.text
                    assert all(r["quality"] == "good" for r in observed.json()["records"]), observed.json()["records"]
                    sequence = observed.json()["records"][0]["sequence"]
                    changed = ua.DataValue(ua.Variant(800.0, ua.VariantType.Double))
                    changed.SourceTimestamp = datetime.now(UTC)
                    await nodes[0].write_value(changed)
                    bound = await client.get("/api/models/site/flotation_rougher",
                                             params={"sequence": sequence}, headers=headers)
                    assert bound.status_code == 200, bound.text
                    assert bound.json()["evidence"] == observed.json()["records"]
                    response = await client.get("/api/models/site/flotation_rougher",
                                                headers=headers)
                    assert response.status_code == 200, response.text
                    data = response.json()
                    validate_result(data)
                    assert [r["tag_id"] for r in data["evidence"]] == list(bindings[0]["tags"].values())
                    assert data["evidence"][0]["value"] == 800
                    assert data["evidence"][0]["sequence"] != sequence
    asyncio.run(run())


def test_adversarial_multiple_assets_select_exact_binding_and_private_config(tmp_path):
    from app.site_engine_bindings import asset_config, load_asset_configs, select_binding
    graph, bindings, ref = site()
    first = bindings[0]
    original = next(a for a in graph["assets"] if a["id"] == first["asset_id"])
    second_id = "SECOND_CELL"
    graph["assets"].append({**original, "id": second_id})
    mapping = {}
    for role, tag in first["tags"].items():
        source = next(t for t in graph["tags"] if t["tag_id"] == tag)
        new_tag = second_id + "." + role
        graph["tags"].append({**source, "tag_id": new_tag, "asset_id": second_id})
        mapping[role] = new_tag
    second = {"model": first["model"], "asset_id": second_id, "tags": mapping}
    bindings.append(second)
    assert validate_bindings(bindings, graph, ref) == bindings
    with pytest.raises(ValueError):
        validate_bindings([first, first], graph, ref)
    with pytest.raises(ValueError, match="ambiguous"):
        select_binding(bindings, first["model"])
    assert select_binding(bindings, first["model"], second_id) == second
    assert select_binding(bindings, first["model"], "missing") is None
    assert asset_config({"model": "milldem", "asset_id": "M1"},
                        [{"model": "milldem"}, {"model": "milldem"}], {}, "legacy") is None
    path = tmp_path / "configs.json"
    path.write_text(json.dumps({"SITE_SAG": "first.json"}), encoding="utf8")
    configs = load_asset_configs(path, bindings)
    assert asset_config(bindings[2], bindings, configs, "legacy") == "first.json"
    path.write_text(json.dumps({"unknown": "bad.json"}), encoding="utf8")
    with pytest.raises(ValueError):
        load_asset_configs(path, bindings)

    gp, bp = tmp_path/"graph.json", tmp_path/"bindings.json"
    gp.write_text(json.dumps(graph), encoding="utf8")
    bp.write_text(json.dumps(bindings), encoding="utf8")
    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, allow_local_test=True,
                        site_graph_path=str(gp), engine_bindings_path=str(bp),
                        bindings=tuple({"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
                                        "node_id": "ns=2;s="+t["tag_id"], "freshness_basis": "source"}
                                       for t in graph["tags"]))

    class Reader:
        async def read(self):
            rows = records(graph)
            for row in rows:
                if row["asset_id"] == second_id:
                    row["value"] *= 2
            return rows

    client = TestClient(create_app(cfg, Reader()))
    headers = {"Authorization": "Bearer " + TOKEN}
    declared = client.get("/api/site-engine-bindings", headers=headers).json()
    assert declared["schema"] == "orebridge.site-engine-bindings/v2"
    route = "/api/models/site/" + first["model"]
    assert client.get(route, headers=headers).status_code == 409
    assert client.get(route, params={"asset_id": "missing"}, headers=headers).status_code == 404
    for binding, factor in ((first, 1), (second, 2)):
        response = client.get(route, params={"asset_id": binding["asset_id"]}, headers=headers)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["binding"] == binding
        assert all(r["asset_id"] == binding["asset_id"] for r in body["evidence"])
        assert body["result"]["analysis"]["measured"][0] == 720 * factor


def test_adversarial_multiple_mills_never_share_implicit_geometry(tmp_path, monkeypatch):
    from pathlib import Path
    from app.services import live_milldem

    graph, bindings, _ = site()
    first = next(b for b in bindings if b["model"] == "milldem")
    second_id = "SECOND_MILL"
    asset = next(a for a in graph["assets"] if a["id"] == first["asset_id"])
    graph["assets"].append({**asset, "id": second_id})
    mapping = {}
    for role, tag in first["tags"].items():
        source = next(t for t in graph["tags"] if t["tag_id"] == tag)
        new_tag = second_id + "." + role
        graph["tags"].append({**source, "tag_id": new_tag, "asset_id": second_id})
        mapping[role] = new_tag
    bindings.append({"model": "milldem", "asset_id": second_id, "tags": mapping})
    example = json.loads((Path(__file__).resolve().parents[1] /
                          "docs/contracts/examples/live-milldem.json").read_text(encoding="utf8"))
    geometry = example["inputs"]["geometry"]
    one, two = tmp_path/"one.json", tmp_path/"two.json"
    one.write_text(json.dumps(geometry), encoding="utf8")
    two.write_text(json.dumps({**geometry, "length_m": geometry["length_m"] + 1}), encoding="utf8")
    gp, bp, cp = tmp_path/"graph.json", tmp_path/"bindings.json", tmp_path/"configs.json"
    gp.write_text(json.dumps(graph), encoding="utf8")
    bp.write_text(json.dumps(bindings), encoding="utf8")
    cp.write_text(json.dumps({first["asset_id"]: str(one), second_id: str(two)}), encoding="utf8")

    async def execute(projected, settings):
        assert all(r["asset_id"] == "SAG" for r in projected)
        return {"length_m": settings["length_m"]}

    monkeypatch.setattr(live_milldem, "execute", execute)

    class Reader:
        async def read(self):
            return records(graph)

    cfg = GatewayConfig(endpoint="opc.tcp://127.0.0.1:4840", token=TOKEN, allow_local_test=True,
                        site_graph_path=str(gp), engine_bindings_path=str(bp),
                        engine_asset_configs_path=str(cp), milldem_config_path=str(one),
                        bindings=tuple({"tag_id": t["tag_id"], "asset_id": t["asset_id"], "unit": t["unit"],
                                        "node_id": "ns=2;s="+t["tag_id"], "freshness_basis": "source"}
                                       for t in graph["tags"]))
    headers = {"Authorization": "Bearer " + TOKEN}
    client = TestClient(create_app(cfg, Reader()))
    for asset, length in ((first["asset_id"], geometry["length_m"]), (second_id, geometry["length_m"] + 1)):
        response = client.get("/api/models/site/milldem", params={"asset_id": asset}, headers=headers)
        assert response.status_code == 200, response.text
        assert response.json()["result"]["length_m"] == length
    cp.write_text(json.dumps({first["asset_id"]: str(one)}), encoding="utf8")
    client = TestClient(create_app(cfg, Reader()))
    assert client.get("/api/models/site/milldem", params={"asset_id": second_id},
                      headers=headers).status_code == 422


def test_adversarial_multi_asset_schema_example():
    from pathlib import Path
    from jsonschema import Draft202012Validator
    root = Path(__file__).resolve().parents[1] / "docs/contracts"
    schema = json.loads((root/"schemas/site-engine-bindings-v2.schema.json").read_text(encoding="utf8"))
    example = json.loads((root/"examples/site-engine-bindings-v2.json").read_text(encoding="utf8"))
    validator = Draft202012Validator(schema)
    assert validator.is_valid(example)
    assert not validator.is_valid({**example, "schema": "orebridge.site-engine-bindings/v1"})
    assert not validator.is_valid({**example, "bindings": [*example["bindings"], {}]})
