"""Measure the local OPC UA to authenticated gateway to browser display path."""

import argparse
import asyncio
from datetime import UTC, datetime
import hashlib
import json
import logging
import os
from pathlib import Path
import platform
import re
import secrets
import subprocess
import sys
from urllib.parse import urlparse
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.gateway import GatewayConfig, OPCReader  # noqa: E402
from app.main import create_app  # noqa: E402
from measure_gateway_capacity import reserve_port, summary  # noqa: E402


def require_preview_identity(build: dict, expected: str) -> str:
    """Reject missing, abbreviated or mismatched preview identities."""
    if not isinstance(expected, str) or not re.fullmatch(r"[0-9a-f]{40}", expected):
        raise ValueError("Expected build must be a full lowercase Git SHA")
    actual = build.get("sha") if isinstance(build, dict) else None
    if actual != expected:
        raise ValueError(f"Preview build mismatch: expected {expected}, received {actual!r}")
    return actual


def checkout_sha() -> str:
    return subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, check=True,
                          capture_output=True, text=True).stdout.strip()


async def measure(base: str, rate: float, seconds: float, expected_build: str, poll_ms: int = 2000) -> dict:
    from asyncua import Server, ua
    import psutil
    import uvicorn

    origin = urlparse(base)
    if origin.scheme != "http" or origin.hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("Use a loopback HTTP preview")
    if not 0 < rate <= 10 or not 5 <= seconds <= 300:
        raise ValueError("Rate must be in (0, 10] and duration in [5, 300]")
    if poll_ms not in (2000, 1000, 500, 100):
        raise ValueError("Unsupported polling interval")
    with urlopen(base.rstrip("/") + "/build.json", timeout=5) as response:
        preview_build = json.load(response)
    require_preview_identity(preview_build, expected_build)
    harness_sha = checkout_sha()
    plant = json.loads((ROOT / "data/derived/plant.json").read_text(encoding="utf-8"))
    server = Server()
    await server.init()
    endpoint = f"opc.tcp://127.0.0.1:{await reserve_port()}"
    server.set_endpoint(endpoint)
    namespace = await server.register_namespace("urn:orebridge:browser-screen")
    nodes, bindings = [], []
    for tag in plant["tags"]:
        node = await server.nodes.objects.add_variable(
            ua.NodeId(tag["tag_id"], namespace), tag["tag_id"], float(tag["minimum"] + 1)
        )
        await node.set_writable()
        nodes.append(node)
        bindings.append({"tag_id": tag["tag_id"], "asset_id": tag["asset_id"], "unit": tag["unit"],
                         "node_id": node.nodeid.to_string(), "freshness_basis": "source"})
    token = secrets.token_urlsafe(32)
    config = GatewayConfig(endpoint=endpoint, token=token, bindings=tuple(bindings),
                           origins=(f"{origin.scheme}://{origin.netloc}",), allow_local_test=True)
    http_port = await reserve_port()
    web = uvicorn.Server(uvicorn.Config(create_app(config, OPCReader(config)), host="127.0.0.1",
                                        port=http_port, log_level="error", lifespan="on"))
    stop = asyncio.Event()
    cpu_samples = []
    ticks = 0
    published_at = []
    missed_deadlines = 0

    async def publish():
        nonlocal ticks, missed_deadlines
        loop = asyncio.get_running_loop()
        due = loop.time()
        while not stop.is_set():
            ticks += 1
            stamp = datetime.now(UTC)
            values = []
            for index, node in enumerate(nodes):
                value = 720.0 + ticks if plant["tags"][index]["tag_id"] == "FL1.feed" else float(index + ticks + 1)
                dv = ua.DataValue(ua.Variant(value, ua.VariantType.Double))
                dv.SourceTimestamp = stamp
                values.append(node.write_value(dv))
            await asyncio.gather(*values)
            published_at.append(loop.time())
            due += 1 / rate
            if due < loop.time():
                missed = int((loop.time() - due) * rate) + 1
                missed_deadlines += missed
                due += missed / rate
            try:
                await asyncio.wait_for(stop.wait(), timeout=max(0.001, due - loop.time()))
            except TimeoutError:
                pass

    async def monitor():
        psutil.cpu_percent(interval=None)
        while not stop.is_set():
            await asyncio.sleep(1)
            cpu_samples.append(psutil.cpu_percent(interval=None))

    web_task = producer = monitor_task = None
    try:
        async with server:
            web_task = asyncio.create_task(web.serve())
            for _ in range(100):
                if web.started:
                    break
                await asyncio.sleep(.05)
            if not web.started:
                raise RuntimeError("Gateway failed to start")
            producer = asyncio.create_task(publish())
            monitor_task = asyncio.create_task(monitor())
            env = {**os.environ, "OREBRIDGE_PREVIEW_URL": base.rstrip("/"),
                   "OREBRIDGE_LOCAL_GATEWAY": f"http://127.0.0.1:{http_port}",
                   "OREBRIDGE_LOCAL_TOKEN": token, "OREBRIDGE_MEASURE_SECONDS": str(seconds),
                   "OREBRIDGE_POLL_MS": str(poll_ms)}
            process = await asyncio.create_subprocess_exec(
                "node", "scripts/measure-live-browser.mjs", cwd=ROOT / "frontend", env=env,
                stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
            )
            try:
                stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=seconds + 60)
            finally:
                if process.returncode is None:
                    process.kill()
                    await process.wait()
            if process.returncode:
                raise RuntimeError(stderr.decode("utf-8", errors="replace"))
            browser_report = json.loads(stdout)
            stop.set()
            await producer
            await monitor_task
    finally:
        stop.set()
        for task in (producer, monitor_task):
            if task and not task.done():
                await task
        web.should_exit = True
        if web_task:
            await web_task
    sources = ["scripts/measure_live_browser.py", "frontend/scripts/measure-live-browser.mjs",
               "frontend/scripts/live-browser-timing.mjs", "frontend/scripts/live-browser-instrumentation.mjs",
               "frontend/acceptance/browser.mjs"]
    source_hashes = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in sources}
    return {"schema": "orebridge.gateway-browser-screen/v1", "harness_sha": harness_sha,
            "build": expected_build, "preview_build": preview_build,
            "harness_sha256": source_hashes,
            "classification": "local synthetic diagnostic only",
            "environment": {"platform": platform.platform(), "processor": platform.processor(),
                            "logical_cpus": os.cpu_count(), "host_cpu_percent": summary(cpu_samples)},
            "protocol": {"source_hz": rate, "source_ticks": ticks,
                         "completed_publishes": len(published_at), "missed_publish_deadlines": missed_deadlines,
                         "observed_publish_hz": ((len(published_at) - 1) / (published_at[-1] - published_at[0])
                                                 if len(published_at) > 1 and published_at[-1] > published_at[0] else None),
                         "publish_interval_ms": summary([(b - a) * 1000 for a, b in zip(published_at, published_at[1:])]),
                         "tags": len(nodes),
                         "assets": len(plant["assets"]), "streams": len(plant["streams"]),
                         "transport": "loopback OPC UA and authenticated HTTP",
                         "source_data": "synthetic", "site_capacity_qualified": False},
            "browser": browser_report}


def main():
    logging.getLogger("asyncua").setLevel(logging.ERROR)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", default="http://127.0.0.1:4174")
    parser.add_argument("--rate", type=float, default=2)
    parser.add_argument("--seconds", type=float, default=20)
    parser.add_argument("--poll-ms", type=int, choices=(2000, 1000, 500, 100), default=2000)
    parser.add_argument("--expected-build", help="Full preview release SHA; defaults to checkout HEAD")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = asyncio.run(measure(args.preview, args.rate, args.seconds, args.expected_build or checkout_sha(), args.poll_ms))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"output": str(args.output), "browser": report["browser"]["sourceToVisibleMs"],
                      "rendered": report["browser"]["rendered"], "errors": report["browser"]["errors"]}))


if __name__ == "__main__":
    main()
