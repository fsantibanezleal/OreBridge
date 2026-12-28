"""Read-only, operator-confirmed single-truck MineHaul comparison."""
import asyncio
from datetime import UTC, datetime
import hashlib
import json
import math
import os
from pathlib import Path
import sys

from .live_milldem import ROOT, digest, utc_time, validate_observation

VERSION = "0.12.1"
TAGS = (("TRK.payload", "t"), ("TRK.cycle", "s"))
TIMEOUT_SECONDS = 30
MAX_CONFIG = 262144


def config_value(value):
    if (not isinstance(value, dict) or set(value) != {"spec", "same_truck_route_confirmed"}
            or value["same_truck_route_confirmed"] is not True):
        raise ValueError("invalid_configuration")
    spec = value["spec"]
    if (not isinstance(spec, dict) or spec.get("schema") != "minehaulsim.minespec/v1"
            or spec.get("kind") != "openpit" or len(spec.get("trucks", [])) != 1
            or len(spec.get("loaders", [])) != 1 or len(spec.get("dumps", [])) != 1
            or spec.get("lhds") or spec.get("zones") or spec.get("materials")):
        raise ValueError("invalid_configuration")
    network = spec.get("network", {})
    nodes, segments = network.get("nodes", []), network.get("segments", [])
    if (not 2 <= len(nodes) <= 100 or not 1 <= len(segments) <= 150
            or sum(len(s.get("polyline", [])) for s in segments) > 6000):
        raise ValueError("invalid_configuration")
    if len(json.dumps(spec, allow_nan=False)) > MAX_CONFIG:
        raise ValueError("invalid_configuration")
    return value


def load_config(path):
    if not path:
        raise ValueError("model_not_configured")
    with Path(path).open("rb") as f:
        raw = f.read(MAX_CONFIG + 1)
    if len(raw) > MAX_CONFIG:
        raise ValueError("invalid_configuration")
    return config_value(json.loads(raw.decode("utf-8")))


def admit(records, now):
    chosen, times = [], []
    for tag, unit in TAGS:
        matches = [r for r in records if r.get("tag_id") == tag]
        if len(matches) != 1:
            raise ValueError("missing_or_duplicate_observation")
        row = matches[0]
        binding = {"tag_id": tag, "asset_id": "TRK", "unit": unit, "minimum": 0,
                   "freshness_basis": row.get("freshness_basis")}
        if row.get("unit") != unit or not validate_observation(row, binding, now).accepted:
            raise ValueError("invalid_observation")
        chosen.append(row)
        times.append(utc_time(row["server_time"] if row["freshness_basis"] == "server" else row["source_time"]))
    if (len({r["sequence"] for r in chosen}) != 1 or len({r["freshness_basis"] for r in chosen}) != 1
            or (max(times) - min(times)).total_seconds() > 5):
        raise ValueError("unaligned_observations")
    payload, cycle = (r["value"] for r in chosen)
    if not 1 <= payload <= 400 or not 60 <= cycle <= 5400:
        raise ValueError("operating_point_outside_model_domain")
    return chosen


async def run_model(spec):
    env = {k: v for k, v in os.environ.items() if not k.startswith("OREBRIDGE_")}
    env.update({"PYTHONDONTWRITEBYTECODE": "1", "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"})
    process = await asyncio.create_subprocess_exec(
        sys.executable, "-B", "-m", "app.services.minehaul_worker", cwd=ROOT, env=env,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(json.dumps(spec, allow_nan=False).encode()), TIMEOUT_SECONDS)
        if process.returncode != 0 or len(stdout) > 8192:
            raise ValueError("model_unavailable")
        return json.loads(stdout)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


async def execute(records, config):
    config_value(config)
    now = datetime.now(UTC).isoformat()
    chosen = admit(records, now)
    result = await run_model(config["spec"])
    payload, cycle = (r["value"] for r in chosen)
    if abs(payload - result["nominal_payload_t"]) / result["nominal_payload_t"] > .1:
        raise ValueError("payload_class_mismatch")
    inputs = {"spec_sha256": digest(config["spec"]), "observed_payload_t": payload,
              "observed_cycle_s": cycle, "nominal_payload_t": result["nominal_payload_t"]}
    return {"schema": "orebridge.live-minehaul/v1", "source": "site-opc-ua", "asset_id": "TRK",
            "evaluated_at": now, "completed_at": datetime.now(UTC).isoformat(),
            "inputs": inputs, "observations": chosen, "input_sha256": digest(inputs),
            "engine": result["engine"], "metrics": {**result["metrics"], "observed_equivalent_tph": 3600 * payload / cycle},
            "interpretation": "uncalibrated_single_truck_scenario"}

