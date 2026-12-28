"""Load and validate an operator's bounded, read-only plant topology."""

import json
import math
from pathlib import Path

from pipeline.model.observations import canonical

ROOT = Path(__file__).resolve().parents[1]
MAX_GRAPH_BYTES = 4 * 1024 * 1024


def reference_graph():
    return json.loads((ROOT / "data/derived/plant.json").read_text(encoding="utf-8"))


def validate_site_graph(graph):
    from jsonschema import Draft202012Validator

    schema = json.loads((ROOT / "docs/contracts/schemas/site-plant-graph.schema.json").read_text(encoding="utf-8"))
    # Do not expose validator messages, which can contain site identifiers.
    if next(Draft202012Validator(schema).iter_errors(graph), None) is not None:
        raise ValueError("invalid_site_graph_schema")
    reference = reference_graph()
    if graph["id"] == reference["id"] or graph["revision"] == reference["revision"]:
        raise ValueError("site_graph_requires_distinct_identity")
    def valid_text(value):
        if isinstance(value, str):
            return bool(value.strip()) and len(value) <= 4096
        if isinstance(value, dict):
            return all(valid_text(v) for v in value.values())
        if isinstance(value, list):
            return all(valid_text(v) for v in value)
        return True
    if not valid_text(graph):
        raise ValueError("invalid_site_graph_text")
    assets = {a["id"]: a for a in graph["assets"]}
    streams = {s["id"]: s for s in graph["streams"]}
    tags = {t["tag_id"]: t for t in graph["tags"]}
    if (len(assets) != len(graph["assets"]) or len(streams) != len(graph["streams"])
            or len(tags) != len(graph["tags"])):
        raise ValueError("duplicate_site_identity")
    known_assets = {a["id"]: a for a in reference["assets"]}
    known_tags = {t["tag_id"]: t for t in reference["tags"]}
    for asset in assets.values():
        if not all(math.isfinite(v) for v in asset["position"] + asset["size"]):
            raise ValueError("invalid_site_geometry")
        known = known_assets.get(asset["id"])
        if known and any(asset[k] != known[k] for k in ("kind", "stage")):
            raise ValueError("canonical_asset_identity_conflict")
    used_stream_tags = set()
    for stream in streams.values():
        if stream["source"] not in assets or stream["target"] not in assets:
            raise ValueError("dangling_site_stream")
        if any(v is not None and not math.isfinite(v)
               for v in (stream["nominal"], stream["delay_s"], stream["water_m3_h"])):
            raise ValueError("invalid_site_stream_value")
        if "observation_tag" in stream:
            tag = tags.get(stream["observation_tag"])
            if (not tag or stream["observation_tag"] in used_stream_tags or tag["asset_id"] not in (stream["source"], stream["target"])
                    or tag["unit"] != stream["unit"]):
                raise ValueError("invalid_site_stream_binding")
            used_stream_tags.add(stream["observation_tag"])
    for tag in tags.values():
        if tag["asset_id"] not in assets or not tag["tag_id"].startswith(tag["asset_id"] + "."):
            raise ValueError("invalid_site_tag_identity")
        canonical(1, tag["unit"], tag["unit"])
        if (not math.isfinite(tag["minimum"]) or
                ("maximum" in tag and (not math.isfinite(tag["maximum"]) or tag["maximum"] < tag["minimum"]))):
            raise ValueError("invalid_site_tag_bounds")
        known = known_tags.get(tag["tag_id"])
        if known and any(tag.get(k) != known.get(k) for k in ("asset_id", "unit", "minimum", "maximum")):
            raise ValueError("canonical_tag_identity_conflict")
    return graph


def load_site_graph(path):
    with Path(path).open("rb") as source:
        raw = source.read(MAX_GRAPH_BYTES + 1)
    if len(raw) > MAX_GRAPH_BYTES:
        raise ValueError("site_graph_too_large")
    try:
        graph = json.loads(raw.decode("utf-8"))
        return validate_site_graph(graph)
    except (UnicodeError, json.JSONDecodeError, TypeError, KeyError, OverflowError):
        raise ValueError("invalid_site_graph") from None
