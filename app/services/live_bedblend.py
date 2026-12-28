"""Bounded comparison of site-confirmed equal-mass parcel assays."""
from datetime import UTC, datetime, timedelta
import hashlib
import json
import math
from pathlib import Path
from .engine_pins import PINS, verify_package

VERSION = "0.7.3"
TAGS = ("ROM.stack_grade", "ROM.reclaim_grade")
LIMIT = 120


def load_config(path):
    if not path:
        raise ValueError("not_configured")
    with Path(path).open("rb") as f:
        raw = f.read(4097)
    if len(raw) > 4096:
        raise ValueError("invalid_configuration")
    value = json.loads(raw.decode("utf-8"))
    if (not isinstance(value, dict) or set(value) != {"parcel_tonnes", "same_mass_and_assay_confirmed"}
            or value["same_mass_and_assay_confirmed"] is not True):
        raise ValueError("invalid_configuration")
    mass = value["parcel_tonnes"]
    if isinstance(mass, bool) or not isinstance(mass, (int, float)) or not math.isfinite(mass) or not 0 < mass <= 1e6:
        raise ValueError("invalid_configuration")
    return dict(value)


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("invalid_history")
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("invalid_history") from None
    if result.tzinfo is None:
        raise ValueError("invalid_history")
    return result.astimezone(UTC)


def admit(histories, start, end):
    if len(histories) != 2:
        raise ValueError("invalid_history")
    spans = []
    for tag, history in zip(TAGS, histories, strict=True):
        if (not isinstance(history, dict) or history.get("schema") != "orebridge.history/v1"
                or history.get("source") != "site-opc-ua" or history.get("tag_id") != tag
                or history.get("asset_id") != "ROM" or history.get("unit") != "%"
                or history.get("freshness_basis") != "source" or history.get("truncated") is not False
                or timestamp(history.get("start")) != start or timestamp(history.get("end")) != end):
            raise ValueError("invalid_history")
        samples = history.get("samples")
        if not isinstance(samples, list) or not 8 <= len(samples) <= LIMIT:
            raise ValueError("invalid_history")
        times = []
        for sample in samples:
            if not isinstance(sample, dict) or sample.get("quality") != "good":
                raise ValueError("invalid_history")
            value = sample.get("value")
            if (isinstance(value, bool) or not isinstance(value, (int, float))
                    or not math.isfinite(value) or not 0 <= value <= 100):
                raise ValueError("invalid_history")
            times.append(timestamp(sample.get("time")))
        if (times != sorted(set(times)) or times[0] < start or times[-1] > end
                or times[-1] - times[0] < timedelta(minutes=5) or end - times[-1] > timedelta(minutes=15)):
            raise ValueError("incomparable_history")
        spans.append((times[0], times[-1]))
    if min(x[1] for x in spans) - max(x[0] for x in spans) < timedelta(minutes=5):
        raise ValueError("incomparable_history")


def compare(histories, config, start, end):
    admit(histories, start, end)
    verify_package("bedblend")
    import bedblend as bb
    import bedblend.blending as implementation

    source_hash = hashlib.sha256(Path(implementation.__file__).read_bytes()).hexdigest()
    if source_hash != PINS["bedblend"]["module_sha256"]:
        raise ValueError("engine_source_mismatch")
    mass = config["parcel_tonnes"]
    stats = []
    for history in histories:
        values = [sample["value"] for sample in history["samples"]]
        weights = [mass] * len(values)
        stats.append({"mean_percent": bb.tonnage_weighted_mean(values, weights),
                      "variance_percent2": bb.tonnage_weighted_variance(values, weights),
                      "count": len(values)})
    vin, vout = (s["variance_percent2"] for s in stats)
    if vin <= 0:
        raise ValueError("zero_input_variance")
    ratio = bb.vrr(vin, vout)
    effect = bb.mixing_effect(vin, vout) if vout > 0 else None
    if not all(math.isfinite(v) for v in [ratio, *(s["mean_percent"] for s in stats), vin, vout]
               + ([effect] if effect is not None else [])):
        raise ValueError("engine_unavailable")
    return {"schema": "orebridge.live-bedblend/v1", "source": "site-opc-ua", "asset_id": "ROM",
            "evaluated_at": end.isoformat(), "parcel_tonnes": mass, "histories": histories,
            "stats": stats, "variance_ratio": ratio, "mixing_effect": effect,
            "engine": {"id": "bedblend", "version": VERSION, "source_sha256": source_hash},
            "interpretation": "observed_window_comparison"}


async def read_histories(reader):
    end = datetime.now(UTC)
    start = end - timedelta(hours=1)
    histories = [await reader.read_history(tag, start, end, LIMIT, strict=True) for tag in TAGS]
    return histories, start, end


async def execute(reader, config):
    histories, start, end = await read_histories(reader)
    return compare(histories, config, start, end)
