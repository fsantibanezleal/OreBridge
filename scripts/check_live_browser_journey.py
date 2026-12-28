"""Local OPC UA to browser acceptance journey. Requires a built frontend and Playwright."""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
import socket
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.gateway import GatewayConfig  # noqa: E402
from app.main import create_app  # noqa: E402

TOKEN = "local-journey-test-token-32-characters"


def bound_socket():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    sock.listen()
    sock.setblocking(False)
    return sock


async def main(minehaul_path=None):
    from asyncua import Server, ua
    import uvicorn

    opc_sock = bound_socket()
    opc_port = opc_sock.getsockname()[1]
    opc_sock.close()
    web_sock, api_sock = bound_socket(), bound_socket()
    web_port, api_port = web_sock.getsockname()[1], api_sock.getsockname()[1]
    web_sock.close()  # Vite owns its listener
    external = os.environ.get("OREBRIDGE_JOURNEY_BASE", "").rstrip("/")
    origin = external or f"http://127.0.0.1:{web_port}"
    server = Server()
    await server.init()
    server.set_endpoint(f"opc.tcp://127.0.0.1:{opc_port}")
    ns = await server.register_namespace("urn:orebridge:browser-journey")
    minehaul = minehaul_path is not None
    milldem = "--milldem" in sys.argv[1:]
    faraday = "--faraday" in sys.argv[1:]
    bedblend = "--bedblend" in sys.argv[1:]
    server_time_only = "--server-time-only" in sys.argv[1:]
    if server_time_only and (milldem or faraday or bedblend or minehaul):
        raise ValueError('server-time-only is a separate flotation journey')
    specs = [("FL1.feed", 720.0), ("FL1.concentrate", 18.6), ("FL1.tailings", 701.4),
             ("FL2.feed", 18.6), ("FL2.concentrate", 2.0), ("FL2.tailings", 16.4),
             ("PWT.in", 420.0), ("PWT.out", 410.0), ("CTH.feed", 20.0), ("CTH.underflow", 18.0)]
    if minehaul:
        import json
        nominal = json.loads(Path(minehaul_path).read_text(encoding="utf-8"))["spec"]["trucks"][0]["unit_name"]
        from minehaulsim.equipment.catalog import TRUCKS
        specs = [("TRK.payload", TRUCKS[nominal].payload_mean_t), ("TRK.cycle", 1200.0)]
    if milldem:
        import math
        specs = [("SAG.speed", .75 * 42.3 / math.sqrt(2.7)), ("SAG.fill", 30.0),
                 ("SAG.power", 2400.0), ("SAG.dry_feed", 600.0)]
    if faraday:
        import json
        fixture = json.loads((ROOT / "tests/fixtures/observed_faraday.json").read_text(encoding="utf-8"))
        specs = [("EW1.current", float(fixture["current_a"])), ("EW1.voltage", fixture["voltage_v"]),
                 ("CAT.production", fixture["production_tph"])]
    if bedblend:
        specs = [("ROM.stack_grade", 1.0), ("ROM.reclaim_grade", 1.0)]
    nodes, bindings = [], []
    for tag, value in specs:
        node = await server.nodes.objects.add_variable(ua.NodeId(tag, ns), tag, value)
        nodes.append(node)
        if server_time_only:
            from datetime import UTC, datetime
            server.set_attribute_value_callback(node.nodeid, lambda _node, _attr, v=value: ua.DataValue(
                Value=ua.Variant(v, ua.VariantType.Double), ServerTimestamp=datetime.now(UTC)))
        if bedblend:
            from datetime import timedelta
            await server.historize_node_data_change(node, period=timedelta(hours=1))
        unit = {"EW1.current": "A", "EW1.voltage": "V", "CAT.production": "t/h",
                "SAG.speed": "rpm", "SAG.fill": "%", "SAG.power": "kW",
                "SAG.dry_feed": "t/h", "TRK.payload": "t", "TRK.cycle": "s", "ROM.stack_grade": "%", "ROM.reclaim_grade": "%"}.get(tag, "m3/h" if tag.startswith("PWT.") else "t/h")
        bindings.append({"tag_id": tag, "asset_id": tag.split(".")[0], "unit": unit,
                         "node_id": node.nodeid.to_string(), "minimum": 0,
                         "freshness_basis": "server" if server_time_only else "source"})
    config = GatewayConfig(endpoint=f"opc.tcp://127.0.0.1:{opc_port}", token=TOKEN,
                           bindings=tuple(bindings), origins=(origin,), allow_local_test=True,
                           milldem_config_path=str(ROOT / "docs/contracts/examples/milldem-geometry.json") if milldem else None,
                           minehaul_config_path=minehaul_path,
                           bedblend_config_path=str(ROOT / "docs/contracts/examples/bedblend-site-config.json") if bedblend else None)
    api = uvicorn.Server(uvicorn.Config(create_app(config), log_level="error", lifespan="on"))
    node = "node"
    preview = None if external else await asyncio.create_subprocess_exec(
        node, str(ROOT / "frontend/node_modules/vite/bin/vite.js"), "preview",
        "--host", "127.0.0.1", "--port", str(web_port), "--strictPort",
        *(["--outDir", os.environ["OREBRIDGE_BUILD_DIR"]] if os.environ.get("OREBRIDGE_BUILD_DIR") else []),
        cwd=ROOT / "frontend",
    )
    api_task = asyncio.create_task(api.serve(sockets=[api_sock]))
    try:
        async with server:
            if bedblend:
                from datetime import UTC, datetime, timedelta
                for i in range(10):
                    for n, node_ref in enumerate(nodes):
                        dv = ua.DataValue(ua.Variant(1+i*(.1 if n == 0 else .05), ua.VariantType.Double))
                        dv.SourceTimestamp = datetime.now(UTC)-timedelta(minutes=10-i)
                        await node_ref.write_value(dv)
                    await asyncio.sleep(.1)
                # A current parcel is also needed for the gateway connection's live snapshot.
                for n, node_ref in enumerate(nodes):
                    dv = ua.DataValue(ua.Variant(1+10*(.1 if n == 0 else .05), ua.VariantType.Double))
                    dv.SourceTimestamp = datetime.now(UTC)
                    await node_ref.write_value(dv)
            async def publish():
                if bedblend or server_time_only:
                    return
                while True:
                    from datetime import UTC, datetime
                    stamp = datetime.now(UTC)
                    for (_, value), node_ref in zip(specs, nodes, strict=True):
                        dv = ua.DataValue(ua.Variant(value, ua.VariantType.Double))
                        dv.SourceTimestamp = stamp
                        await node_ref.write_value(dv)
                    await asyncio.sleep(0.5)

            producer = asyncio.create_task(publish())
            try:
                for _ in range(100):
                    if preview is not None and preview.returncode is not None:
                        raise RuntimeError("Vite preview exited")
                    if api.started:
                        if external:
                            break
                        try:
                            reader, writer = await asyncio.open_connection("127.0.0.1", web_port)
                            writer.close()
                            await writer.wait_closed()
                            break
                        except OSError:
                            pass
                    await asyncio.sleep(0.1)
                else:
                    raise TimeoutError("Local services did not start")
                browser = await asyncio.create_subprocess_exec(
                    node, ("acceptance/check_live_minehaul.mjs" if minehaul else "acceptance/check_live_bedblend.mjs" if bedblend else "acceptance/check_live_faraday.mjs" if faraday else
                           "acceptance/check_live_milldem.mjs" if milldem else "acceptance/check_live_journey.mjs"),
                    origin, f"http://127.0.0.1:{api_port}",
                    cwd=ROOT / "frontend", env={**os.environ, "OREBRIDGE_TEST_TOKEN": TOKEN,
                                               "OREBRIDGE_EXPECT_SERVER_TIME_ONLY": '1' if server_time_only else '0'},
                )
                try:
                    code = await asyncio.wait_for(browser.wait(), timeout=155 if milldem else 60)
                finally:
                    if browser.returncode is None:
                        browser.terminate()
                        await browser.wait()
                if code:
                    raise RuntimeError(f"Browser journey failed with exit code {code}")
            finally:
                producer.cancel()
                await asyncio.gather(producer, return_exceptions=True)
    finally:
        api.should_exit = True
        await api_task
        if preview is not None and preview.returncode is None:
            preview.terminate()
            await preview.wait()
        api_sock.close()


if __name__ == "__main__":
    if "--minehaul" in sys.argv[1:]:
        import json
        import tempfile
        import minehaulsim
        with tempfile.TemporaryDirectory(prefix="orebridge-minehaul-") as folder:
            spec = json.loads(minehaulsim.generate_open_pit(seed=7).to_json())
            for key in ("trucks", "loaders", "dumps"):
                spec[key] = spec[key][:1]
            spec.pop("topo", None)
            path = Path(folder) / "synthetic.json"
            path.write_text(json.dumps({"spec": spec, "same_truck_route_confirmed": True}), encoding="utf-8")
            asyncio.run(main(str(path)))
    else:
        asyncio.run(main())
