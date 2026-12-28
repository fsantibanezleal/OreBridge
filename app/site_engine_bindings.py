"""Explicit semantic bindings between operator assets and bounded engine inputs."""
import json
from pathlib import Path

from pipeline.model.observations import validate_observation

# Roles are engine identities, never inferred from site labels.
MODELS = {
    "flotation_rougher": ("FL1", (("feed", "t/h"), ("concentrate", "t/h"), ("tailings", "t/h"))),
    "flotation_cleaner": ("FL2", (("feed", "t/h"), ("concentrate", "t/h"), ("tailings", "t/h"))),
    "milldem": ("SAG", (("speed", "rpm"), ("fill", "%"))),
    "minehaul": ("TRK", (("payload", "t"), ("cycle", "s"))),
    "bedblend": ("ROM", (("stack_grade", "%"), ("reclaim_grade", "%"))),
}
MAX_BYTES = 524288
MAX_BINDINGS = 1024
CONFIG_MODELS = {"milldem", "minehaul", "bedblend"}


def validate_bindings(rows, graph, reference):
    if graph["provenance"] != "operator_supplied_unverified" or not isinstance(rows, list) or len(rows) > MAX_BINDINGS:
        raise ValueError("invalid_engine_bindings")
    assets = {a["id"]: a for a in graph["assets"]}
    tags = {t["tag_id"]: t for t in graph["tags"]}
    canonical_assets = {a["id"]: a for a in reference["assets"]}
    used_assets, used_tags = set(), set()
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"model", "asset_id", "tags"}:
            raise ValueError("invalid_engine_binding")
        model, asset_id, mapping = row["model"], row["asset_id"], row["tags"]
        if (not isinstance(model, str) or not isinstance(asset_id, str) or model not in MODELS
                or asset_id in used_assets or asset_id not in assets):
            raise ValueError("invalid_engine_binding")
        canonical, roles = MODELS[model]
        asset, expected = assets[asset_id], canonical_assets[canonical]
        if any(asset[k] != expected[k] for k in ("kind", "stage")):
            raise ValueError("engine_asset_mismatch")
        if not isinstance(mapping, dict) or set(mapping) != {role for role, _ in roles}:
            raise ValueError("engine_roles_mismatch")
        for role, unit in roles:
            tag_id = mapping[role]
            if not isinstance(tag_id, str) or tag_id in used_tags or tag_id not in tags:
                raise ValueError("engine_tag_mismatch")
            tag = tags[tag_id]
            if tag["asset_id"] != asset_id or tag["unit"] != unit:
                raise ValueError("engine_tag_mismatch")
            used_tags.add(tag_id)
        used_assets.add(asset_id)
    return rows


def load_bindings(path, graph, reference):
    with Path(path).open("rb") as f:
        raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("engine_bindings_too_large")
    return validate_bindings(json.loads(raw.decode("utf-8")), graph, reference)


def project_records(binding, records, graph, now):
    """Keep originals intact. Project only admitted, uniquely identified site records."""
    canonical, roles = MODELS[binding["model"]]
    tags = {t["tag_id"]: t for t in graph["tags"]}
    projected, originals = [], []
    for role, unit in roles:
        tag_id = binding["tags"][role]
        matches = [r for r in records if r.get("tag_id") == tag_id]
        if len(matches) != 1:
            raise ValueError("missing_or_duplicate_observation")
        row, tag = matches[0], tags[tag_id]
        if (row.get("asset_id") != binding["asset_id"] or row.get("unit") != unit
                or not validate_observation(row, {**tag, "freshness_basis": row.get("freshness_basis")}, now).accepted):
            raise ValueError("invalid_observation")
        originals.append(row)
        projected.append({**row, "asset_id": canonical, "tag_id": canonical + "." + role})
    return projected, originals


def project_histories(binding, histories):
    canonical, roles = MODELS[binding["model"]]
    if len(histories) != len(roles):
        raise ValueError("invalid_history")
    projected = []
    for history, (role, unit) in zip(histories, roles, strict=True):
        if (history.get("tag_id") != binding["tags"][role] or history.get("asset_id") != binding["asset_id"]
                or history.get("unit") != unit):
            raise ValueError("invalid_history")
        projected.append({**history, "asset_id": canonical, "tag_id": canonical + "." + role})
    return projected


def load_asset_configs(path, bindings):
    """Load private per-asset paths; never include filesystem paths in API responses."""
    if not path:
        return {}
    with Path(path).open("rb") as f:
        raw = f.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("engine_configs_too_large")
    value = json.loads(raw.decode("utf-8"))
    allowed = {b["asset_id"] for b in bindings if b["model"] in CONFIG_MODELS}
    if (not isinstance(value, dict) or not set(value).issubset(allowed)
            or any(not isinstance(v, str) or not v.strip() for v in value.values())):
        raise ValueError("invalid_engine_configs")
    return value


def select_binding(bindings, model, asset_id=None):
    """Legacy model-only requests are admitted only for a unique matching asset."""
    matches = [b for b in bindings if b["model"] == model and
               (asset_id is None or b["asset_id"] == asset_id)]
    if len(matches) > 1:
        raise ValueError("ambiguous_engine_asset")
    return matches[0] if matches else None


def asset_config(binding, bindings, configs, legacy):
    asset = binding["asset_id"]
    if asset in configs:
        return configs[asset]
    # A shared legacy configuration is never implicitly applied to multiple assets.
    if sum(b["model"] == binding["model"] for b in bindings) == 1:
        return legacy
    return None
