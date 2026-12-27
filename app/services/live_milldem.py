"""On-demand, read-only MillDEM simulation of a validated SAG snapshot."""

import asyncio
from datetime import UTC, datetime
import hashlib
import json
import math
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / "data-pipeline") not in sys.path:
    sys.path.insert(0, str(ROOT / "data-pipeline"))
from pipeline.model.observations import validate_observation, utc_time  # noqa: E402

GEOMETRY = ("diameter_m", "ball_diameter_m", "length_m", "n_lifters", "lifter_height_m", "rho_ball")
TAGS = (("SAG.speed", "rpm", 0, None), ("SAG.fill", "%", 0, 100))
VERSION = "0.3.1"
TIMEOUT_SECONDS = 120


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def geometry_config(value):
    if not isinstance(value, dict) or set(value) != set(GEOMETRY):
        raise ValueError("invalid_geometry")
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in value.values()):
        raise ValueError("invalid_geometry")
    d, b, length, lifters, height, density = (value[k] for k in GEOMETRY)
    if not (2 <= d <= 15 and .05 <= b <= .5 and 5 <= d / b <= 80 and 1 <= length <= 30
            and isinstance(lifters, int) and 4 <= lifters <= 40 and .01 <= height <= min(.5, d / 10)
            and 5000 <= density <= 9000):
        raise ValueError("geometry_outside_model_domain")
    return dict(value)


def load_geometry(path):
    if not path:
        raise ValueError("model_not_configured")
    with Path(path).open("rb") as f:
        raw = f.read(4097)
    if len(raw) > 4096:
        raise ValueError("invalid_geometry")
    return geometry_config(json.loads(raw.decode("utf-8")))


def admit(records, geometry, now):
    geometry = geometry_config(geometry)
    chosen, times = [], []
    for tag, unit, minimum, maximum in TAGS:
        matches = [r for r in records if r.get("tag_id") == tag]
        if len(matches) != 1:
            raise ValueError("missing_or_duplicate_observation")
        row = matches[0]
        binding = {"tag_id": tag, "asset_id": "SAG", "unit": unit, "minimum": minimum,
                   "freshness_basis": row.get("freshness_basis")}
        if maximum is not None:
            binding["maximum"] = maximum
        if row.get("unit") != unit or not validate_observation(row, binding, now).accepted:
            raise ValueError("invalid_observation")
        chosen.append(row)
        times.append(utc_time(row["server_time"] if row["freshness_basis"] == "server" else row["source_time"]))
    if (len({r["sequence"] for r in chosen}) != 1 or len({r["freshness_basis"] for r in chosen}) != 1
            or (max(times) - min(times)).total_seconds() > 5):
        raise ValueError("unaligned_observations")
    speed, fill = (r["value"] for r in chosen)
    critical_rpm = 42.3 / math.sqrt(geometry["diameter_m"] - geometry["ball_diameter_m"])
    phi = speed / critical_rpm
    if not .3 <= phi <= 1.1 or not 10 <= fill <= 45:
        raise ValueError("operating_point_outside_model_domain")
    if (fill / 100) * (geometry["diameter_m"] / geometry["ball_diameter_m"]) ** 2 > 500:
        raise ValueError("particle_budget_exceeded")
    return {"geometry": geometry, "phi_c": phi, "fill": fill / 100}, chosen


async def run_model(inputs):
    """Run in a disposable process so timeout or cancellation terminates computation."""
    env = {k: v for k, v in os.environ.items() if not k.startswith("OREBRIDGE_")}
    env.update({"PYTHONDONTWRITEBYTECODE": "1", "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"})
    process = await asyncio.create_subprocess_exec(
        sys.executable, "-B", "-m", "app.services.milldem_worker", cwd=ROOT, env=env,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(json.dumps(inputs, allow_nan=False).encode()),
                                           TIMEOUT_SECONDS)
        if process.returncode != 0 or len(stdout) > 8192:
            raise ValueError("model_unavailable")
        return json.loads(stdout)
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


async def execute(records, geometry):
    now = datetime.now(UTC).isoformat()
    inputs, chosen = admit(records, geometry, now)
    result = await run_model(inputs)
    return {"schema": "orebridge.live-milldem/v1", "source": "site-opc-ua",
            "asset_id": "SAG", "evaluated_at": now, "completed_at": datetime.now(UTC).isoformat(),
            "inputs": inputs, "observations": chosen, "input_sha256": digest(inputs),
            "engine": result["engine"], "metrics": result["metrics"],
            "interpretation": "uncalibrated_reduced_2d_simulation"}
