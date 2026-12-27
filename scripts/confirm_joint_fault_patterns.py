"""Confirm a frozen joint-pattern candidate on a fresh independent seed block."""
import argparse
import hashlib
import json
from pathlib import Path

import evaluate_joint_fault_patterns as experiment
from verify_joint_fault_patterns import audit

ROOT = Path(__file__).resolve().parents[1]
FROZEN = ROOT / "docs/research/results/joint-fault-patterns-20261227.json"
FROZEN_SHA = "67f18ef1b3bcbd2e464f565b1041f9e7abc2975556007f6037d64a4a96d14dd7"
TEST = tuple(range(1903000, 1903016))
FIXED = ("fit", "stack", "calibration", "runner_sha256", "model_sha256", "native_sha256",
         "facd_sha256", "forecast_sha256", "joint_model", "coefficients", "intercept", "thresholds")


def confirm(root, library):
    raw = FROZEN.read_bytes()
    if hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest() != FROZEN_SHA or not audit(FROZEN)["accepted"]:
        raise ValueError("frozen experiment failed verification")
    frozen = json.loads(raw)
    experiment.TEST = TEST
    result = experiment.run(root, library)
    for key in FIXED:
        if json.dumps(result[key], sort_keys=True) != json.dumps(frozen[key], sort_keys=True):
            raise ValueError(f"frozen training or threshold mismatch: {key}")
    result["confirmation_of_sha256"] = FROZEN_SHA
    result["confirmation_runner_sha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--native-library", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    result = confirm(args.models_root, args.native_library)
    with args.output.open("x", encoding="utf8", newline="\n") as out:
        json.dump(result, out, separators=(",", ":"), allow_nan=False)
        out.write("\n")
    print(json.dumps({k: result[k] for k in ("aggregate", "paired", "fpr_comparison", "resources", "accepted")}))
