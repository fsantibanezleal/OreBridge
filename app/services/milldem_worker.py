"""Isolated, bounded worker for the pinned MillDEM package. No plant access."""

import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import sys

from .live_milldem import VERSION, geometry_config


def simulate(inputs):
    if not isinstance(inputs, dict) or set(inputs) != {"geometry", "phi_c", "fill"}:
        raise ValueError("invalid_input")
    geometry = geometry_config(inputs["geometry"])
    phi, fill = inputs["phi_c"], inputs["fill"]
    if (isinstance(phi, bool) or isinstance(fill, bool) or not isinstance(phi, (int, float))
            or not isinstance(fill, (int, float)) or not math.isfinite(phi) or not math.isfinite(fill)
            or not .3 <= phi <= 1.1 or not .1 <= fill <= .45):
        raise ValueError("invalid_operating_point")
    if fill * (geometry["diameter_m"] / geometry["ball_diameter_m"]) ** 2 > 500:
        raise ValueError("particle_budget_exceeded")
    if importlib.metadata.version("milldem") != VERSION:
        raise ValueError("incompatible_package")
    import milldem

    root = Path(milldem.__file__).resolve().parent
    source = hashlib.sha256()
    for path in sorted(root.rglob("*.py")):
        source.update(path.relative_to(root).as_posix().encode() + b"\0")
        source.update(path.read_bytes() + b"\0")
    cfg = milldem.MillConfig(**geometry, phi_c=phi, fill=fill)
    result = milldem.simulate(cfg, sim_time=.75, seed=7)
    metrics = {key: float(getattr(result, key)) for key in (
        "net_power_kw", "torque_per_len_nm_m", "toe_deg", "shoulder_deg",
        "frac_cataracting", "frac_centrifuging", "mean_speed_ms")}
    metrics.update(regime=str(result.regime), n_particles=int(result.n_particles), steps=int(result.steps))
    if not all(math.isfinite(v) for v in metrics.values() if isinstance(v, (int, float))):
        raise ValueError("nonfinite_result")
    return {"engine": {"id": "milldem", "version": VERSION, "source_sha256": source.hexdigest(),
                       "seed": 7, "sim_time_s": .75}, "metrics": metrics}


if __name__ == "__main__":
    raw = sys.stdin.buffer.read(8193)
    if len(raw) > 8192:
        raise SystemExit(1)
    print(json.dumps(simulate(json.loads(raw)), allow_nan=False, separators=(",", ":")))
