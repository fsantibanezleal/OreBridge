"""Compare one-session-per-poll and reused OPC UA sessions on loopback."""
import argparse
import asyncio
import json
import logging
from pathlib import Path
import platform
import socket
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.gateway import GatewayConfig, OPCReader  # noqa: E402
from scripts.measure_gateway_capacity import summary  # noqa: E402


async def measure(pairs):
    from asyncua import Server, ua, __version__

    plant = json.loads((ROOT / "data/derived/plant.json").read_text(encoding="utf-8"))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    server = Server()
    await server.init()
    endpoint = f"opc.tcp://127.0.0.1:{port}"
    server.set_endpoint(endpoint)
    ns = await server.register_namespace("urn:orebridge:session-screen")
    bindings = []
    for tag in plant["tags"]:
        node = await server.nodes.objects.add_variable(
            ua.NodeId(tag["tag_id"], ns), tag["tag_id"], float(tag["minimum"] + 1))
        bindings.append({**tag, "node_id": node.nodeid.to_string(), "freshness_basis": "server"})
    config = GatewayConfig(endpoint=endpoint, token="local-session-screen-token-12345",
                           bindings=tuple(bindings), allow_local_test=True)
    samples = {"one_shot": [], "reuse": []}
    stages = {"one_shot": [], "reuse": []}
    async with server:
        reused = OPCReader(config)
        try:
            start = time.perf_counter()
            expected, _ = await reused.read_profiled()
            startup = (time.perf_counter() - start) * 1000
            assert all(r["quality"] == "good" for r in expected)
            for i in range(pairs):
                for mode in (("one_shot", "reuse") if i % 2 == 0 else ("reuse", "one_shot")):
                    reader = OPCReader(config) if mode == "one_shot" else reused
                    start = time.perf_counter()
                    try:
                        records, timing = await reader.read_profiled()
                    finally:
                        if mode == "one_shot":
                            await reader.close()
                    samples[mode].append((time.perf_counter() - start) * 1000)
                    stages[mode].append(timing)
                    assert [(r["tag_id"], r["value"], r["quality"]) for r in records] == [
                        (r["tag_id"], r["value"], r["quality"]) for r in expected]
        finally:
            await reused.close()
    return {
        "schema": "orebridge.opc-session-screen/v1",
        "scope": "synthetic loopback OPC UA; no TLS, OT network or HTTP",
        "environment": {"python": platform.python_version(), "platform": platform.platform(), "asyncua": __version__},
        "graph_revision": plant["revision"], "tags": len(bindings), "pairs": pairs,
        "reused_startup_ms": startup,
        "end_to_end_ms": {k: summary(v) for k, v in samples.items()},
        "stages_ms": {k: {stage: summary([r[stage] for r in rows]) for stage in rows[0]}
                      for k, rows in stages.items()},
        "raw_end_to_end_ms": samples,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs", type=int, default=30)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.pairs < 2:
        parser.error("--pairs must be at least 2")
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    result = asyncio.run(measure(args.pairs))
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["end_to_end_ms"], indent=2))
