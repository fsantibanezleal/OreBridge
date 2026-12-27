"""Real CAOS engine consumers: released packages and immutable public artifacts.

Raw upstream files are cached outside this repository. A consumed artifact is
replay evidence from its own case; it is never relabeled current plant telemetry.
"""

from __future__ import annotations

import hashlib
import importlib.metadata
import json
import time
import urllib.request
from pathlib import Path

import numpy as np

PINNED = {
    "minehaulsim": "0.12.1",
    "bedblend": "0.7.3",
    "milldem": "0.3.1",
    "oreblocks": "0.6.6",
    "blastfrag": "0.8.0",
    "crushdem": "0.12.0",
}
PINNED_WHEELS = {
    "crushdem": {
        "filename": "crushdem-0.12.0-py3-none-any.whl",
        "sha256": "25eba2678f719a0cbf8e6900dc334a5bce9c0b93ecedc43ccdd5d4afc8e10e35",
    },
    "blastfrag": {
        "filename": "blastfrag-0.8.0-py3-none-any.whl",
        "sha256": "10b40493f506ef7e3012881d0359c6acfc527247c30cf09b2294ff5e228417ac",
        "upstream_commit": "73b3af450fcf4429f7eedecb0708985f0c9fea79",
    }
}


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def select(document: dict, path: str):
    value = document
    for part in path.split("."):
        value = value[int(part)] if isinstance(value, list) else value[part]
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not np.isfinite(value):
        raise ValueError(f"not a finite numeric output: {path}")
    return float(value)


def consume_artifact(source: dict, raw: bytes) -> dict:
    if digest(raw) != source["sha256"] or len(raw) != source["bytes"]:
        raise ValueError(f"source content changed: {source['id']}")
    document = json.loads(raw)
    if document.get("schema") != source.get("schema"):
        raise ValueError("upstream schema version changed")
    return {
        "id": source["id"],
        "asset_id": source["asset_id"],
        "lane": "upstream_replay",
        "source_url": source["source_url"],
        "commit": source["commit"],
        "source_sha256": source["sha256"],
        "version": source["version"],
        "license": source["license"],
        "provenance": source["provenance"],
        "metrics": [{**m, "value": select(document, m["path"])} for m in source["metrics"]],
    }


def fetch_artifacts(lock: dict, cache_root: Path, *, offline=False) -> list[dict]:
    cache_root.mkdir(parents=True, exist_ok=True)
    results = []
    for source in lock["sources"]:
        path = cache_root / (source["sha256"] + ".json")
        if not path.exists():
            if offline:
                raise FileNotFoundError(f"source cache missing: {source['id']}")
            prefix = f"https://raw.githubusercontent.com/fsantibanezleal/{source['id']}/{source['commit']}/"
            if len(source["commit"]) != 40 or not source["url"].startswith(prefix):
                raise ValueError("unapproved source origin or unpinned commit")
            with urllib.request.urlopen(source["url"], timeout=40) as response:
                raw = response.read(8_000_001)
            if len(raw) > 8_000_000:
                raise ValueError("upstream artifact exceeds declared input budget")
            consume_artifact(source, raw)
            path.write_bytes(raw)
        results.append(consume_artifact(source, path.read_bytes()))
    return results


def _version(name):
    actual = importlib.metadata.version(name)
    if actual != PINNED[name]:
        raise ValueError(f"{name} version {actual}, expected {PINNED[name]}")
    return actual


def execute_crushdem_reference() -> dict:
    """Run the released two-sphere contact reference, without a plant prediction."""
    from crushdem import ContactTable, Material, PairParams, ParticleState, Simulation, stable_time_step
    from crushdem.machines import jaw_barrios2020

    version = _version("crushdem")
    start = time.perf_counter()
    rock = Material("rock", youngs_modulus=1e8, poisson=.25, density=2700.)
    table = ContactTable.build([rock], default=PairParams(restitution=.5, friction=0.))
    state = ParticleState.from_arrays([[0., 0., 0.], [.010001, 0., 0.]], [.005, .005], table,
                                      vel=[[.5, 0., 0.], [-.5, 0., 0.]])
    dt = stable_time_step(state, table, .05)
    sim = Simulation(state, table, dt=dt, gravity=(0., 0., 0.))
    sim.run(2000)
    after = sim.state()
    jaw = jaw_barrios2020()
    wheel = PINNED_WHEELS["crushdem"]
    row = {
        "id": "crushdem", "asset_id": "CR1", "version": version, "lane": "executed_model",
        "license": "MIT", "source_url": f"https://pypi.org/project/crushdem/{version}/",
        "wheel_filename": wheel["filename"], "wheel_sha256": wheel["sha256"],
        "provenance": "Synthetic two-sphere contact check and published laboratory jaw period. "
                      "No crusher throughput, power or plant calibration is inferred. "
                      "The upstream jaw study reported poor agreement with measurements.",
        "provenance_es": "Prueba sintética de contacto entre dos esferas y período de la mandíbula de laboratorio. "
                         "No se infieren tonelaje, potencia ni calibración de planta. "
                         "El estudio original informó baja concordancia con las mediciones.",
        "config": {"steps": 2000, "radius_m": .005, "restitution": .5, "youngs_modulus_pa": 1e8,
                   "poisson": .25, "density_kg_m3": 2700., "dt_s": float(dt), "jaw": jaw.name},
        "metrics": [
            {"label": "Contact rebound ratio", "label_es": "Relación de rebote del contacto",
             "value": float(after.vel[1, 0] - after.vel[0, 0]), "unit": "fraction"},
            {"label": "Laboratory jaw period", "label_es": "Período de mandíbula de laboratorio",
             "value": float(jaw.period_s), "unit": "s"},
        ],
        "elapsed_ms": (time.perf_counter() - start) * 1000,
    }
    row["result_sha256"] = digest(json.dumps({k: v for k, v in row.items() if k != "elapsed_ms"},
                                            sort_keys=True, allow_nan=False).encode())
    return row


def execute_blastfrag_reference() -> dict:
    """Run one pinned clean-holdout example, never the package benchmark suite."""
    import blastfrag as bf

    start = time.perf_counter()
    clean_holdout = bf.load_holdout(protocol="clean")
    blast = next((item for item in clean_holdout if item.blast_id == "En13"), None)
    if blast is None:
        raise ValueError("BlastFrag clean holdout no longer contains the pinned En13 reference case")
    training_ids = {item.blast_id for item in bf.load_training_corpus()}
    if blast.blast_id in training_ids:
        raise ValueError("BlastFrag reference case leaked into the training corpus")
    prediction = bf.Kuznetsov().predict_one(blast)
    if prediction.x50_m is None:
        raise ValueError(f"BlastFrag abstained on the selected reference case: {prediction.abstain_reason}")
    wheel = PINNED_WHEELS["blastfrag"]
    row = {
        "id": "blastfrag",
        "asset_id": "PIT",
        "version": _version("blastfrag"),
        "lane": "executed_model",
        "provenance": (
            "One external clean-holdout bench blast (En13, Enusa); the measured value and estimate "
            "are historical published-corpus references, not OreBridge mine observations or site validation. "
            "The per-site rock factor is derived by BlastFrag from published predictions."
        ),
        "provenance_es": (
            "Un único caso externo de tronadura en banco (En13, Enusa) del conjunto de prueba limpio; "
            "la medición y la estimación son referencias históricas publicadas, no observaciones de la mina "
            "OreBridge ni validación del modelo para este sitio. El factor de roca por sitio fue derivado "
            "por BlastFrag a partir de predicciones publicadas."
        ),
        "license": "MIT",
        "source_url": "https://pypi.org/project/blastfrag/0.8.0/",
        "source_commit": wheel["upstream_commit"],
        "wheel_filename": wheel["filename"],
        "wheel_sha256": wheel["sha256"],
        "config": {
            "protocol": "clean",
            "blast_id": blast.blast_id,
            "source_site": blast.site,
            "method": "Kuznetsov",
            "role": "single external reference example; not a benchmark",
            "rock_factor": prediction.detail["rock_factor"],
            "rock_factor_origin": prediction.detail["rock_factor_origin"],
            "rock_volume_m3": prediction.detail["rock_volume_m3"],
            "charge_mass_kg": prediction.detail["charge_mass_kg"],
        },
        "metrics": [
            {
                "label": "External measured mean fragment size",
                "label_es": "Tamaño medio de fragmento medido externo",
                "value": float(blast.x50_m * 1000),
                "unit": "mm",
            },
            {
                "label": "Kuznetsov estimate for external reference case",
                "label_es": "Estimación Kuznetsov del caso externo de referencia",
                "value": float(prediction.x50_m * 1000),
                "unit": "mm",
            },
        ],
        "elapsed_ms": (time.perf_counter() - start) * 1000,
    }
    row["result_sha256"] = digest(
        json.dumps({k: v for k, v in row.items() if k != "elapsed_ms"}, sort_keys=True, allow_nan=False).encode()
    )
    return row


def execute_packages(seed=7) -> list[dict]:
    """Execute each published API. Never import another app's private modules."""
    import bedblend as bb
    import milldem
    import minehaulsim as mh
    import oreblocks

    output = []

    def record(package, asset, config, start, metrics, geometry=None):
        row = {
            "id": package,
            "asset_id": asset,
            "version": _version(package),
            "lane": "executed_model",
            "provenance": "seeded synthetic reference; not plant calibrated",
            "license": "Apache-2.0" if package == "minehaulsim" else "MIT",
            "source_url": f"https://pypi.org/project/{package}/{PINNED[package]}/",
            "seed": seed,
            "config": config,
            "metrics": [{"label": k, "value": float(v), "unit": u} for k, v, u in metrics],
            "elapsed_ms": (time.perf_counter() - start) * 1000,
        }
        if geometry is not None:
            row["geometry"] = geometry
        row["result_sha256"] = digest(
            json.dumps(
                {k: v for k, v in row.items() if k != "elapsed_ms"}, sort_keys=True, allow_nan=False
            ).encode()
        )
        output.append(row)

    start = time.perf_counter()
    spec = mh.generate_open_pit(seed=seed)
    run = spec.run(seed=seed, until_s=3600)
    record(
        "minehaulsim",
        "TRK",
        {"until_s": 3600},
        start,
        [
            ("Shift output", run.tonnes, "t"),
            ("Completed cycles", run.cycles, "count"),
            ("Truck wait", run.truck_wait_s, "s"),
        ],
    )
    start = time.perf_counter()
    terrain = bb.Terrain.flat(40, 40, 3.0)
    plan = bb.rectangular_yard(
        n_areas=1, area_width_m=60, area_length_m=60, bench_height_m=6, n_benches=1, margin_m=25
    )
    fleet = bb.Fleet.of(2, bb.TruckSpec(), (10, 90), repose_deg=37)
    loads = bb.payloads_from(bb.dig_sequence(n_loads=120, seed=seed), seed=seed)
    built = bb.build(terrain, plan, fleet, loads, repose_deg=37, seed=seed)
    record(
        "bedblend",
        "ROM",
        {"loads": 120, "cell_m": 3, "nx": 40, "ny": 40, "repose_deg": 37},
        start,
        [
            ("Accepted loads", len(built.placed), "count"),
            ("Refusal rate", built.refusal_rate, "fraction"),
            ("Peak height", max(built.terrain.z), "m"),
        ],
        {"nx": 40, "ny": 40, "cell_m": 3, "heights_m": list(built.terrain.z)},
    )
    start = time.perf_counter()
    cfg = milldem.MillConfig(diameter_m=3, ball_diameter_m=0.3, phi_c=0.75, fill=0.3)
    result = milldem.simulate(cfg, sim_time=0.75, seed=seed)
    record(
        "milldem",
        "SAG",
        {
            "diameter_m": 3,
            "ball_diameter_m": 0.3,
            "phi_c": 0.75,
            "fill": 0.3,
            "sim_time_s": 0.75,
            "interpretation": "reduced-resolution 2D transient; no net-power prediction",
        },
        start,
        [("Toe", result.toe_deg, "deg"), ("Shoulder", result.shoulder_deg, "deg")],
    )
    start = time.perf_counter()
    twin = oreblocks.make_twin("porphyry", (8, 8, 5), seed=seed)
    record(
        "oreblocks",
        "PIT",
        {"archetype": "porphyry", "dims": [8, 8, 5]},
        start,
        [
            ("Ultimate pit value", twin.upit.pit_value, "USD"),
            ("Extracted blocks", twin.upit.n_in_pit, "count"),
        ],
    )
    output.append(execute_blastfrag_reference())
    output.append(execute_crushdem_reference())
    return output
