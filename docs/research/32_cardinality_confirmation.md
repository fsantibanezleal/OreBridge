# Prospective cardinality confirmation

The first cardinality trial failed its additional no-increase FPR rule.
It improved paired recall while increasing FPR by approximately 0.00052,
within the original absolute 0.0159102 limit. This is a hypothesis for
confirmation and does not change the first trial's rejection.

Freeze the algorithm, smoothing, weight bounds, training seeds 161000–161015
and original conditional HMM. Calibrate both arms on fresh healthy seeds
272000–272031. Evaluate once on 273000–273015 across all families and
severities. No parameters are selected using the exposed 263000 block.

Apply the original absolute FPR limit 0.0159102 and require recall above
0.8399375, FACD, HGB and conditional HMM with positive paired 95% recall
lower bounds. As a prospective safety check, require the paired 95% upper
bound on the FPR increase versus conditional HMM to be at most 0.002.
This margin permits at most two additional false alarms per thousand
negative points at the confidence bound while retaining the absolute cap.
Report both FPRs, event scores, coverage and 5000 seed-block resamples.
Require p95 at most 10 ms, peak at most 2 GiB and elapsed at most 300 s.
Independently verify counts and intervals. Failure of any gate rejects
confirmation. Synthetic evidence does not establish site validity.

## Held-out result

Rejected. Cardinality recall was 0.9635 and FPR 0.01791118, exceeding
the absolute limit. Conditional HMM recall was 0.96278125 and FPR
0.01850236. The paired recall gain was 0.00071875, with 95% interval
[0.00040625, 0.0010625]. The relative FPR comparison passed, but the
absolute FPR failure rejects confirmation. The p95 was 8.99 ms,
peak 191,619,072 bytes and elapsed 16.50 s.

The [raw report](results/cardinality-confirmation-20261216.json) retains
all 768 cases per arm. `scripts/verify_cardinality_confirmation.py`
independently checks counts and paired intervals. This test block is
exposed and cannot be used for tuning.
