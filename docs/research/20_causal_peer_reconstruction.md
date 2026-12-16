# Causal peer reconstruction

## Preregistration

Issue #258 tests a leave-one-channel-out reconstruction of the common process
load using only earlier or current peer readings. The proposal combines causal
transport alignment, robust peer consensus and calibrated temporal evidence.
It is a candidate, with no established novelty or field-performance claim.
The authored simulator has a common load and known delays. Real plants may
violate both assumptions. Balanced process changes and common-mode faults can
be indistinguishable from normal load changes.

Reconstruction-based sensor identification is established prior art in
[Westerhuis et al.](https://doi.org/10.1021/ie034246z). Robust consensus
subspace recovery is described by [Pimentel-Alarcon and Nowak](https://proceedings.mlr.press/v54/pimentel-alarcon17a.html).
[Cobb et al.](https://proceedings.mlr.press/v151/cobb22a.html) study sequential
false-detection calibration. Their guarantees do not transfer to these dependent
synthetic observations. The earlier parity method projected conservation errors
and lost coverage through alignment. The earlier graph scan used learned
forecast innovations. This candidate directly reconstructs each target from
other channels and never uses the target to estimate its own reference.

For target j at time t, use peers in the same dry-solids or water group whose
transport delay is at most the target delay. Read peer k at time
t - (delay[j] - delay[k]). Divide each peer by its positive authored nominal
rate and take the median of valid peers. Multiply by the target nominal rate.
Subtract this prediction from the current target. Abstain without a valid
target or peer. One-peer estimates are explicitly fragile. Fit residual mean
and standard deviation per channel on healthy seeds only. Score the maximum
absolute standardized signed sum divided by square root of window length
over 1, 4 and 12 consecutive valid residuals. Reset at scenario boundaries.
This uses no future values or fault labels at inference. Control shifts all
peer times an additional 31 steps and is calibrated separately.

Fit seeds 131000–131031, calibrate 132000–132031, and test 133000–133015.
Use all families and severities 0.5, 1, 2 and 4 for calibration and test.
Calibrate per-channel higher empirical quantiles on valid negative points at
FPR 0.0159102. Freeze thresholds before test. Compare frozen FACD and absolute
HGB innovations on identical supported points. Report all point and event
counts, coverage, detection delay and 5000 paired seed-block bootstrap
intervals. Require recall above both comparators and 0.8399375, FPR at most
0.0159102, positive paired recall lower bounds against both, and shifted-peer
control recall at most 0.05. Require scenario p95 at most 10 ms, peak working
set at most 2 GiB, elapsed at most 300 s and host CPU at most 20% before and
after. Preserve failures. No test-seed tuning or production integration before
all gates pass.

The fixed 16-channel median implementation uses bounded causal history and
CPU arrays. A full robust PCA fit has additional rank and optimization choices.
A plain mean is cheaper but sensitive to contaminated peers. GPU transfer and
startup costs are unlikely to pay off at this scale and must be measured before
any acceleration claim. Test peer contamination, timing errors, missingness
and balanced changes. Synthetic success cannot establish site validity.

## Result

Rejected on the frozen test block. Peer recall was 0.79684 at FPR 0.01841.
FACD reached 0.96103 at FPR 0.02146 and HGB reached 0.82778 at FPR 0.01716
on the same 874,368 supported points. The peer-minus-FACD paired 95% interval
was [-0.17931, -0.14644]. The shifted control reached 0.23125 recall, above
the 0.05 gate. The candidate failed recall, FPR and control criteria.

Scenario p95 was 7.35 ms, peak working set 197.5 MiB and elapsed time
52.36 s. Host CPU was 10.8% before and 13.2% after. The resource gate passed
on this host. An independent array oracle reproduced fit statistics,
calibration thresholds and all peer/control held-out point and event counts.
The report's aggregate counts, paired intervals, hashes and gate decisions were
also checked. The [full report](results/orebridge-peer-reconstruction-20261216.json)
retains all four arms and coverage. No candidate is integrated. Issue #35
remains open, and these exposed test seeds cannot be used for tuning.

Run `python scripts/evaluate_peer_reconstruction.py --models-root <verified-model-root> --output <external-report>`
with the pinned offline environment and one numerical thread. Run
`python scripts/replay_peer_reconstruction.py <report>` for independent replay.
