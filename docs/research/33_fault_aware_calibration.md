# Fault-aware calibration of structured scores

## Frozen protocol

The cardinality confirmation failed the absolute FPR gate. Healthy-only
calibration does not measure false alarms on unaffected channels during
faults elsewhere. Test the frozen structured score with channel-specific
thresholds calibrated on negative points from all declared fault scenarios.
Apply identical calibration to the conditional HMM comparator. The
cardinality mechanism is unchanged. Calibration is not itself a proposed
beyond-state method.

Fit on the existing 161000–161015 training seeds. Calibrate on disjoint
282000–282015 seeds across all families and severities 0.5, 1, 2 and 4.
For each supported channel use the higher empirical quantile of valid
negative scores at FPR 0.0159102. Require 1000 negatives per supported
channel. Freeze thresholds before testing on 283000–283015. Compare
against identically calibrated conditional HMM and the unchanged
FACD/HGB reference thresholds on identical valid points.

Require recall above 0.8399375 and both FACD/HGB, positive paired 95%
recall bounds against all three comparators, FPR at most 0.0159102 and
paired FPR increase upper bound at most 0.002 versus conditional HMM.
Use 5000 seed-block resamples. Require p95 at most 10 ms, peak at most
2 GiB and elapsed at most 300 s. Report event scores, coverage, thresholds
and resources. Independently verify counts and intervals. No test tuning.
Synthetic evidence does not establish field validity.

## Held-out result

Rejected. Cardinality recall was 0.96321875 and FPR 0.01730656.
Conditional HMM recall was 0.96284375 and FPR 0.01621928. The paired
recall gain was 0.000375 with 95% interval [0.0001875, 0.0005625].
The FPR difference interval was [0.00017984, 0.00199891]. Absolute FPR
exceeded 0.0159102. Resource limits passed at p95 7.80 ms, peak
267,350,016 bytes and elapsed 18.92 s.

The [raw report](results/fault-aware-calibration-20261216.json) preserves
the 768 cases per arm. The test block is exposed. Independent verification
is provided by `scripts/verify_fault_aware_calibration.py`.
