# Seed-block risk calibration

## Frozen protocol

The pooled fault-aware calibration failed its absolute false-positive
limit. Within-scenario points are dependent and fault families share
seeded load trajectories. Test a conservative block threshold using
the maximum of the per-seed negative-score quantiles. This is a risk
control for the existing cardinality model, not a new method.

Fit the unchanged model on 161000–161015. Calibrate on 32 disjoint
seed blocks 292000–292031, all families and severities. Within each
block and supported channel take the higher 0.9840898 quantile of valid
negative scores. Use the maximum across blocks as the fixed threshold.
Apply the same procedure to conditional HMM. Require at least 1000
negative points per channel per block. This conservative rule depends
on comparable seed blocks and does not guarantee site performance.

Evaluate once on 333000–333015, all families and severities. Require
recall above 0.8399375 and FACD/HGB, positive paired 95% recall bounds
against FACD, HGB and conditional HMM, FPR at most 0.0159102, and
paired FPR upper difference at most 0.002 versus conditional HMM.
Use 5000 seed-block bootstrap resamples. Require p95 at most 10 ms,
peak at most 2 GiB and elapsed at most 300 s. Record all counts,
coverage and event scores. Independently verify. Preserve failures
and never tune on the exposed test block.
