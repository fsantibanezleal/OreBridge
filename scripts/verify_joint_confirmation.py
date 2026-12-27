"""Audit a fresh confirmation against the immutable exploratory report."""
import argparse
import hashlib
import json
from pathlib import Path

from verify_joint_fault_patterns import audit, source_matches

ROOT = Path(__file__).resolve().parents[1]
FROZEN = ROOT / "docs/research/results/joint-fault-patterns-20261227.json"
FROZEN_SHA = "67f18ef1b3bcbd2e464f565b1041f9e7abc2975556007f6037d64a4a96d14dd7"
FIXED = ("fit", "stack", "calibration", "runner_sha256", "model_sha256", "native_sha256",
         "facd_sha256", "forecast_sha256", "joint_model", "coefficients", "intercept", "thresholds")


def verify(path):
    raw = FROZEN.read_bytes()
    if hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest() != FROZEN_SHA:
        raise ValueError("frozen evidence changed")
    frozen, current = json.loads(raw), json.loads(path.read_bytes())
    if (not audit(FROZEN)["accepted"] or current.get("confirmation_of_sha256") != FROZEN_SHA or
            not source_matches(ROOT / "scripts/confirm_joint_fault_patterns.py", current["confirmation_runner_sha256"]) or
            any(current[k] != frozen[k] for k in FIXED)):
        raise ValueError("confirmation does not match frozen experiment")
    return audit(path, test_start=1903000)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    print(json.dumps(verify(parser.parse_args().report)))
