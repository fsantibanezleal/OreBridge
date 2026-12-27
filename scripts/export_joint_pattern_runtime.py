"""Export the frozen synthetic detector for portable, causal replay inference."""
# ruff: noqa: E402
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "data-pipeline"), str(ROOT / "scripts")]
import numpy as np
from threadpoolctl import threadpool_limits
from evaluate_joint_fault_patterns import FIT, load_models
from pipeline.model.scenarios import conservation_matrix, generate
from pipeline.model.tags import CHANNELS
from pipeline.stages import conditional_state_filter as cs, facd_experiment as facd, joint_fault_patterns as joint
from pipeline.stages.native_facd import NativeFACD
from pipeline.stages.peer_reconstruction import cases


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def write(path, value):
    with path.open("x", encoding="utf8", newline="\n") as out:
        json.dump(value, out, separators=(",", ":"), allow_nan=False)
        out.write("\n")


def export(models_root, library, output):
    frozen_path = ROOT / "docs/research/results/joint-fault-patterns-20261227.json"
    confirmation_path = ROOT / "docs/research/results/joint-confirmation-20261227.json"
    frozen = json.loads(frozen_path.read_text(encoding="utf8"))
    confirmation = json.loads(confirmation_path.read_text(encoding="utf8"))
    if not frozen["accepted"] or not confirmation["accepted"]:
        raise ValueError("accepted frozen evidence required")
    with threadpool_limits(limits=1):
        _, bundle, manifest = load_models(models_root)
        if manifest["facd_model_file_sha256"] != frozen["facd_sha256"]:
            raise ValueError("unexpected FACD checkpoint")
        native = NativeFACD(bundle["estimators"], library)
        supported = np.array([m is not None for m in bundle["estimators"]])
        def evidence(case):
            values = facd.finite_history(np.where(case.valid, case.observed, np.nan))
            p = native.predict(facd.features(values, case.valid, bundle["center"], bundle["scale"]))
            valid = case.valid & supported[None, :]
            valid[:facd.WARMUP] = False
            return p, valid
        counts = cs.Counts(len(supported))
        for case in cases(FIT):
            p, valid = evidence(case)
            counts.add(p, valid, case.fault)
        state = counts.model()
        mixture = joint.fit((case.fault for case in cases(FIT)), state["prior"][:, 1])
        if {k: v.tolist() for k, v in mixture.items()} != frozen["joint_model"]:
            raise ValueError("reconstructed joint prior differs from frozen evidence")
        # Each tree is a list of nodes. A leaf is [value], a split is
        # [feature, threshold, left index, right index].
        trees = []
        for channel, model in enumerate(bundle["estimators"]):
            if model is None:
                trees.append(None)
                continue
            forest = []
            for iteration in model._predictors:
                nodes = iteration[0].nodes
                forest.append([[float(n["value"])] if n["is_leaf"] else
                               [int(n["feature_idx"]), float(n["num_threshold"]), int(n["left"]), int(n["right"])]
                               for n in nodes])
            trees.append({"baseline": float(model._baseline_prediction[0, 0]), "trees": forest})
        model = {"schema": "orebridge.joint-runtime/v1", "provenance": "authored_synthetic_only",
                 "frozen_sha256": digest(frozen_path), "confirmation_sha256": digest(confirmation_path),
                 "facd_sha256": frozen["facd_sha256"], "center": bundle["center"].tolist(),
                 "scale": bundle["scale"].tolist(), "nominal": [c[5] for c in CHANNELS],
                 "conservation": conservation_matrix().tolist(), "warmup": facd.WARMUP,
                 "forest": trees, "state": {k: v.tolist() for k, v in state.items()},
                 "mixture": frozen["joint_model"], "coefficients": frozen["coefficients"],
                 "intercept": frozen["intercept"], "threshold": frozen["thresholds"]["joint"]}
        replay = []
        for family in ("healthy", "bias", "drift", "frozen"):
            case = generate(family=family, seed=2004101)
            p, valid = evidence(case)
            conditional = cs.score(state, p, valid)
            scores = joint.score(mixture, frozen["coefficients"], frozen["intercept"], valid, conditional)
            replay.append({"family": family, "seed": case.seed,
                           "observed": [[float(v) if ok else None for v, ok in zip(row, mask)]
                                        for row, mask in zip(case.observed, case.valid)],
                           "valid": case.valid.tolist(), "fault": case.fault.tolist(),
                           "scores": [[float(v) if np.isfinite(v) else None for v in row] for row in scores]})
        write(output / "joint-runtime-model.json", model)
        write(output / "joint-runtime-replay.json", {"schema": "orebridge.joint-replay/v1",
              "provenance": "authored_synthetic_only", "cases": replay})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-root", type=Path, required=True)
    parser.add_argument("--native-library", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    export(args.models_root, args.native_library, args.output)
