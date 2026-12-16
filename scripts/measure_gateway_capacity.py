"""Measure the local OPC UA -> read-only gateway path against a live simulator.

This is a reproducible integration screen, not a mine connection or a field-capacity
claim. It uses the same OPCReader and FastAPI route as the application and reports
OPC connection, batch read, observation mapping/validation, and loopback HTTP timing.
"""

from __future__ import annotations

import argparse
import asyncio
from collections import defaultdict
from datetime import UTC, datetime
import json
import logging
import math
from pathlib import Path
import platform
import socket
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.gateway import GatewayConfig, OPCReader  # noqa: E402
from app.main import create_app  # noqa: E402


def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    rank = (len(ordered) - 1) * p
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return ordered[low]
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


def summary(values: list[float]) -> dict[str, float | None]:
    return {
        "p50": percentile(values, 0.50),
        "p95": percentile(values, 0.95),
        "p99": percentile(values, 0.99),
        "max": max(values) if values else None,
    }


async def reserve_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


async def run_rate(client, reader, nodes, ua, rate_hz: float, duration_s: float) -> dict:
    period = 1.0 / rate_hz
    loop = asyncio.get_running_loop()
    producer_stop = asyncio.Event()
    source_writes = 0

    async def publish():
        nonlocal source_writes
        tick = 0
        target = loop.time()
        while not producer_stop.is_set():
            tick += 1
            stamp = datetime.now(UTC)
            values = []
            for index, node in enumerate(nodes):
                dv = ua.DataValue(ua.Variant(float(1 + index + tick % 11), ua.VariantType.Double))
                dv.SourceTimestamp = stamp
                values.append(node.write_value(dv))
            await asyncio.gather(*values)
            source_writes += len(nodes)
            target += period
            delay = target - loop.time()
            if delay > 0:
                try:
                    await asyncio.wait_for(producer_stop.wait(), timeout=delay)
                except TimeoutError:
                    pass
            else:
                target = loop.time()

    producer = asyncio.create_task(publish())
    await asyncio.sleep(max(0.15, period * 2))
    calls = 0
    accepted_records = 0
    refused_polls = 0
    missed_deadlines = 0
    components: dict[str, list[float]] = defaultdict(list)
    http_latencies: list[float] = []
    payload_bytes: list[int] = []
    start = loop.time()
    finish = start + duration_s
    due = start
    try:
        while loop.time() < finish:
            delay = due - loop.time()
            if delay > 0:
                await asyncio.sleep(delay)
            started = time.perf_counter()
            response = await client.get(
                "/api/observations", headers={"Authorization": f"Bearer {TOKEN}"}
            )
            http_ms = (time.perf_counter() - started) * 1000.0
            calls += 1
            http_latencies.append(http_ms)
            payload_bytes.append(len(response.content))
            if response.status_code != 200:
                refused_polls += 1
            else:
                payload = response.json()
                records = payload.get("records", [])
                accepted = sum(1 for record in records if record.get("quality") == "good")
                accepted_records += accepted
                if accepted != len(nodes):
                    refused_polls += 1
                else:
                    for key, value in reader.last_timings_ms.items():
                        components[f"opc_{key}_ms"].append(float(value))
            components["gateway_http_ms"].append(http_ms)
            due += period
            now = loop.time()
            if due <= now:
                late = int((now - due) // period) + 1
                missed_deadlines += late
                due += late * period
    finally:
        producer_stop.set()
        await producer

    elapsed = loop.time() - start
    return {
        "target_hz": rate_hz,
        "duration_s": elapsed,
        "tags_per_poll": len(nodes),
        "polls": calls,
        "polls_per_second": calls / elapsed if elapsed else None,
        "source_tag_writes": source_writes,
        "source_updates_per_second": source_writes / len(nodes) / elapsed if elapsed else None,
        "accepted_records": accepted_records,
        "refused_or_partial_polls": refused_polls,
        "missed_poll_deadlines": missed_deadlines,
        "latency_ms": {name: summary(values) for name, values in components.items()},
        "mean_http_payload_bytes": sum(payload_bytes) / len(payload_bytes) if payload_bytes else None,
    }


async def measure(rates: list[float], duration_s: float) -> dict:
    from asyncua import Server, ua
    import httpx
    import uvicorn

    plant = json.loads((ROOT / "data/derived/plant.json").read_text(encoding="utf-8"))
    tags = plant["tags"]
    port = await reserve_port()
    endpoint = f"opc.tcp://127.0.0.1:{port}"
    server = Server()
    await server.init()
    server.set_endpoint(endpoint)
    namespace = await server.register_namespace("urn:orebridge:capacity:local-simulator")
    nodes = []
    bindings = []
    for tag in tags:
        node = await server.nodes.objects.add_variable(
            ua.NodeId(tag["tag_id"], namespace), tag["tag_id"], float(tag["minimum"] + 1)
        )
        await node.set_writable()  # simulator writes; the application client remains read-only
        nodes.append(node)
        bindings.append({
            "tag_id": tag["tag_id"],
            "asset_id": tag["asset_id"],
            "unit": tag["unit"],
            "source_unit": tag["unit"],
            "node_id": node.nodeid.to_string(),
            "minimum": tag["minimum"],
            "freshness_basis": "source",
        })

    token = TOKEN
    config = GatewayConfig(
        endpoint=endpoint,
        token=token,
        bindings=tuple(bindings),
        origins=("http://127.0.0.1",),
        allow_local_test=True,
        max_age_s=15,
    )
    reader = OPCReader(config)
    app = create_app(config, reader)
    http_port = await reserve_port()
    web = uvicorn.Server(uvicorn.Config(
        app, host="127.0.0.1", port=http_port, log_level="error", lifespan="on"
    ))
    web_task = None
    results = []
    try:
        async with server:
            web_task = asyncio.create_task(web.serve())
            async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{http_port}", timeout=10) as client:
                for _ in range(100):
                    if web.started:
                        break
                    await asyncio.sleep(0.05)
                if not web.started:
                    raise RuntimeError("local gateway did not start")
                for rate in rates:
                    results.append(await run_rate(client, reader, nodes, ua, rate, duration_s))
    finally:
        web.should_exit = True
        if web_task:
            await web_task
        await reader.close()

    import asyncua
    import fastapi
    import httpx as httpx_module
    import uvicorn as uvicorn_module
    build = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout.strip()

    return {
        "schema": "orebridge.gateway-capacity-screen/v1",
        "classification": "local OPC UA simulator; not mine telemetry or field capacity acceptance",
        "source_graph": {"revision": plant["revision"], "assets": len(plant["assets"]),
                         "streams": len(plant["streams"]), "tags": len(tags),
                         "provenance": plant["provenance"]},
        "environment": {
            "python": platform.python_version(), "platform": platform.platform(),
            "logical_cpus": __import__("os").cpu_count(), "asyncua": asyncua.__version__,
            "fastapi": fastapi.__version__, "httpx": httpx_module.__version__,
            "uvicorn": uvicorn_module.__version__, "transport": "loopback OPC UA TCP + loopback HTTP TCP",
            "gateway_build": build,
        },
        "protocol": {
            "read_only_client": True, "browser_or_gateway_write_route": False,
            "simulator_writes_performed": True, "source_update_rates_hz": rates,
            "seconds_per_rate": duration_s,
            "poll_model": "one authenticated HTTP request per period; gateway reuses one OPC UA client session and batches all allow-listed tags",
            "measures": ["OPC session/connect", "batched OPC UA read", "mapping and validation", "HTTP route/JSON/loopback response"],
            "does_not_measure": ["plant telemetry", "remote WAN/OT network", "site gateway hardware", "browser parsing/rendering", "realistic large-plant geometry"],
        },
        "runs": results,
    }


TOKEN = "orebridge-local-capacity-token-2026"


def main() -> int:
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rates", nargs="+", type=float, default=[1.0, 2.0, 10.0])
    parser.add_argument("--duration", type=float, default=30.0, help="seconds per rate")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.duration < 5 or any(not math.isfinite(rate) or rate <= 0 for rate in args.rates):
        parser.error("duration must be >=5 seconds and rates must be finite and positive")
    report = asyncio.run(measure(args.rates, args.duration))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output), "runs": report["runs"]}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
