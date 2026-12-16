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
