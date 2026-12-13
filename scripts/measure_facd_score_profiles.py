"""Timing-only, score-preserving comparison of preregistered FACD CPU profiles."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import time

import numpy as np
from threadpoolctl import threadpool_info, threadpool_limits

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "data-pipeline"))

from pipeline.model.scenarios import FAMILIES, generate  # noqa: E402
from pipeline.stages.facd_experiment import (  # noqa: E402
    CHANNELS,
    SEVERITIES,
    features,
    fit_facd,
    predict_channels,
)
from pipeline.stages.gcrc_experiment import (  # noqa: E402
    _peak_working_set_bytes,
    verify_checkpoint_manifest,
)
from pipeline.stages.plant_evaluate import finite_history  # noqa: E402

PROFILE_SPECS = (("sequential-2-native", 1, 2), ("channels-2", 2, 1),
                 ("channels-4", 4, 1), ("channels-8", 8, 1))
PERFORMANCE_SEEDS = tuple(range(74000, 74016))
REPETITIONS = 2
MAX_WORKING_SET_BYTES = 2 * 1024**3
MAX_RUNTIME_SECONDS = 300.0
MAX_SCENARIO_P95_MS = 10.0


def _host_load_percent():
    if sys.platform != "win32":
        return None
    command = "$v=(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average; [math]::Round($v,2)"
    completed = subprocess.run(
        ["powershell", "-NoProfile", "-Command", command],
        check=True, capture_output=True, text=True, timeout=15,
    )
    return float(completed.stdout.strip())


def _power_scheme():
    if sys.platform != "win32":
        return None
    completed = subprocess.run(
        ["powercfg", "/getactivescheme"],
        check=True, capture_output=True, text=True, timeout=15,
    )
    return completed.stdout.strip()


def _physical_memory_bytes():
    if sys.platform != "win32":
        return None
    import ctypes

    class MemoryStatusEx(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.c_ulong),
            ("dwMemoryLoad", ctypes.c_ulong),
            ("ullTotalPhys", ctypes.c_ulonglong),
            ("ullAvailPhys", ctypes.c_ulonglong),
            ("ullTotalPageFile", ctypes.c_ulonglong),
            ("ullAvailPageFile", ctypes.c_ulonglong),
            ("ullTotalVirtual", ctypes.c_ulonglong),
            ("ullAvailVirtual", ctypes.c_ulonglong),
            ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
        ]

    status = MemoryStatusEx()
    status.dwLength = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        raise OSError("GlobalMemoryStatusEx failed")
    return int(status.ullTotalPhys)


def _scenario_matrices(bundle):
    matrices = []
    for family, *_ in FAMILIES:
        for seed in PERFORMANCE_SEEDS:
            for severity in SEVERITIES:
                scenario = generate(family=family, seed=seed, severity=severity)
                values = finite_history(np.where(scenario.valid, scenario.observed, np.nan))
                matrix = features(values, scenario.valid, bundle["center"], bundle["scale"])
                matrices.append((family, seed, severity, matrix))
    return matrices


def _score_profile(bundle, matrix, *, native_threads, executor=None):
    with threadpool_limits(limits=native_threads):
        started = time.perf_counter()
        scores = predict_channels(matrix, bundle["estimators"], executor=executor)
        elapsed_ms = (time.perf_counter() - started) * 1000.0
    if not np.isfinite(scores).all() or np.any(scores < 0) or np.any(scores > 1):
        raise ValueError("FACD profile produced an invalid probability matrix")
    return scores, elapsed_ms


def _run_profile(bundle, matrices, *, workers, native_threads):
    executor_context = ThreadPoolExecutor(max_workers=workers) if workers > 1 else None
    host_load_before = _host_load_percent()
    started = time.perf_counter()
    score_rows, latency_ms = [], []
    try:
        for _, _, _, matrix in matrices[:8]:
            _score_profile(bundle, matrix, native_threads=native_threads,
                           executor=executor_context)
        for family, seed, severity, matrix in matrices:
            scores, elapsed = _score_profile(
                bundle, matrix, native_threads=native_threads,
                executor=executor_context,
            )
            score_rows.append(scores)
            latency_ms.append(elapsed)
    finally:
        if executor_context is not None:
            executor_context.shutdown(wait=True)
    wall_seconds = time.perf_counter() - started
    return {
        "scores": score_rows,
        "latency_ms": latency_ms,
        "wall_seconds": wall_seconds,
        "host_load_before_percent": host_load_before,
        "host_load_after_percent": _host_load_percent(),
    }


def _score_digest(rows):
    digest = hashlib.sha256()
    for scores in rows:
        digest.update(np.asarray(scores, dtype="<f8").tobytes(order="C"))
    return digest.hexdigest()


def _profile_summary(profile_runs):
    summaries = []
    for name, workers, native_threads in PROFILE_SPECS:
        repetitions = profile_runs[name]
        per_run = []
        for run in repetitions:
            latencies = np.asarray(run["latency_ms"], dtype=float)
            per_run.append({
                "scenarios": int(len(latencies)),
                "p50_ms": float(np.quantile(latencies, 0.50)),
                "p95_ms": float(np.quantile(latencies, 0.95)),
                "wall_seconds": run["wall_seconds"],
                "score_sha256": _score_digest(run["scores"]),
                "host_load_before_percent": run["host_load_before_percent"],
                "host_load_after_percent": run["host_load_after_percent"],
            })
        exact_equal = all(
            np.array_equal(candidate, baseline)
            for rep in range(REPETITIONS)
            for candidate, baseline in zip(
                repetitions[rep]["scores"],
                profile_runs["sequential-2-native"][rep]["scores"],
                strict=True,
            )
        )
        p95s = [row["p95_ms"] for row in per_run]
        summaries.append({
            "name": name,
            "outer_workers": workers,
            "native_threads_per_worker": native_threads,
            "maximum_compute_concurrency": workers * native_threads,
            "exact_score_equality_to_sequential": bool(exact_equal),
            "per_run": per_run,
            "selection_eligible": bool(
                exact_equal and len(p95s) == REPETITIONS
                and all(value <= MAX_SCENARIO_P95_MS for value in p95s)
                and all(
                    run["host_load_before_percent"] is not None
                    and run["host_load_after_percent"] is not None
                    and run["host_load_before_percent"] <= 20
                    and run["host_load_after_percent"] <= 20
                    for run in repetitions
                )
            ),
        })
    eligible = [row for row in summaries if row["selection_eligible"]]
    selected = min(eligible, key=lambda row: row["maximum_compute_concurrency"])["name"] if eligible else None
    return summaries, selected, selected is not None


def run(models_root, reference, output):
    status = subprocess.run(
        ["git", "status", "--porcelain"], cwd=ROOT, check=True,
        capture_output=True, text=True,
    ).stdout
    if status.strip():
        raise RuntimeError("profile runs require a clean committed source tree")
    wall_started = time.perf_counter()
    load_at_start = _host_load_percent()
    power_scheme = _power_scheme()
    checkpoint_sha = verify_checkpoint_manifest(models_root, reference, "forecast-model.joblib")
    with threadpool_limits(limits=2):
        fit_started = time.perf_counter()
        bundle = fit_facd()
        fit_seconds = time.perf_counter() - fit_started
        matrices = _scenario_matrices(bundle)
        if len(matrices) != 768:
            raise ValueError(f"performance block must contain 768 scenarios, found {len(matrices)}")
        profile_runs = {name: [] for name, *_ in PROFILE_SPECS}
        profile_orders = [PROFILE_SPECS, tuple(reversed(PROFILE_SPECS))]
        for order in profile_orders:
            for name, workers, native_threads in order:
                profile_runs[name].append(_run_profile(
                    bundle, matrices, workers=workers, native_threads=native_threads,
                ))
        summaries, selected, selection_rule_holds = _profile_summary(profile_runs)
        run_seconds = time.perf_counter() - wall_started
        result = {
            "schema": "orebridge.facd-score-profile/v1",
            "classification": "timing-only synthetic profile screen; no fault labels or detection metrics read",
            "source": {
                "git_commit": subprocess.run(
                    ["git", "rev-parse", "HEAD"], cwd=ROOT, check=True,
                    capture_output=True, text=True,
                ).stdout.strip(),
                "checkpoint_sha256": checkpoint_sha,
                "source_families": len(FAMILIES),
                "channels": CHANNELS,
                "features": "frozen FACD features; identical matrix passed read-only to every channel model",
                "performance_seeds": list(PERFORMANCE_SEEDS),
                "fit_seeds": list(range(71000, 71016)),
                "calibration_seeds": list(range(72000, 72032)),
                "held_out_seeds_not_used": list(range(73000, 73016)),
                "scenario_count": len(matrices),
                "repetitions_per_profile": REPETITIONS,
                "warmup_scenarios_per_profile_and_run": 8,
                "profile_order": [[item[0] for item in order] for order in profile_orders],
            },
            "environment": {
                "python": platform.python_version(),
                "platform": platform.platform(),
                "processor": platform.processor(),
                "logical_cpus": os.cpu_count(),
                "physical_memory_bytes": _physical_memory_bytes(),
                "host_cpu_load_percent_at_start": load_at_start,
                "power_scheme": power_scheme,
                "threadpools_before_profile_runs": threadpool_info(),
                "dependencies": {
                    name: importlib.metadata.version(name)
                    for name in ("numpy", "scipy", "scikit-learn", "joblib", "threadpoolctl")
                },
            },
            "limits": {
                "max_scenario_p95_ms": MAX_SCENARIO_P95_MS,
                "max_working_set_bytes": MAX_WORKING_SET_BYTES,
                "max_total_runtime_seconds": MAX_RUNTIME_SECONDS,
                "selection_rule": "lowest compute concurrency with exact scores and both run p95 values at or below 10 ms",
            },
            "fit_seconds": fit_seconds,
            "host_cpu_load_percent_at_end": _host_load_percent(),
            "run_elapsed_seconds": run_seconds,
            "peak_working_set_bytes": _peak_working_set_bytes(),
            "profiles": summaries,
            "selected_profile": selected,
            "selection_rule_holds": bool(selection_rule_holds),
            "runtime_feasible": bool(run_seconds <= MAX_RUNTIME_SECONDS),
        }
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({
        "selected_profile": selected,
        "selection_rule_holds": result["selection_rule_holds"],
        "runtime_feasible": result["runtime_feasible"],
        "profiles": summaries,
        "run_elapsed_seconds": run_seconds,
        "peak_working_set_bytes": result["peak_working_set_bytes"],
    }, indent=2))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--reference", type=Path, default=Path("data/derived/benchmark.json"))
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    run(args.models_root, args.reference, args.output)


if __name__ == "__main__":
    main()
