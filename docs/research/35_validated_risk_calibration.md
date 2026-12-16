# Independently validated risk calibration

## Frozen protocol

The block-maximum rule lost recall. Evaluate a less conservative risk
policy on the unchanged cardinality score. [Learn then Test](https://arxiv.org/abs/2110.01052)
motivates selecting a risk-controlled configuration on separate data.
Our seed-block bootstrap bound is approximate and depends on independent
synthetic seeds. It provides no distribution-free or site guarantee.

Fit on 161000–161015. Design per-channel negative quantiles at 0.9840898
on all families and severities for seeds 352000–352023. On independent
risk seeds 362000–362023 evaluate fixed logit offsets
0, 0.125, 0.25, 0.5, 1, 2 and 4. For each arm, use 5000 seed-block
resamples and the 95th percentile of the maximum centered risk deviation
across offsets as a simultaneous approximate upper bound. Select the
smallest offset whose upper bound is at most 0.0159102. Refuse if none
qualifies. Apply identical procedures to conditional HMM.

Evaluate once on 372000–372015. Require recall above 0.8399375 and
FACD/HGB, positive paired 95% recall bounds against all three comparators,
FPR at most 0.0159102 and paired FPR upper increase at most 0.002 versus
conditional HMM. Require p95 at most 10 ms, peak at most 2 GiB and elapsed
at most 300 s. Independently recompute selection, counts and intervals.
Report coverage and event metrics. Calibration alone is no new method.
Keep exposed tests out of tuning and preserve any failure.
