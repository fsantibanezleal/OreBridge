# Structured fault cardinality correction

## Frozen protocol

A conditional HMM scores channels separately. A joint cardinality potential
can represent the observed frequency of simultaneous channel faults, including
the multi-channel engine disturbance. The posterior approximation may
double-count correlated evidence. Test whether it improves localization
without increasing false alarms. This is a plant-specific hypothesis.

[Tarlow et al.](https://proceedings.mlr.press/r10/tarlow12a.html) give exact
inference for cardinality models. We use direct polynomial dynamic programming
for the small 16-channel case. A hard single-fault constraint would discard
the engine-disturbance labels. Independent HMM scores remain the control.

Fit the frozen conditional HMM and a histogram of active fault counts on
161000–161015. Group histograms by the exact valid-channel mask. For each
mask calculate the independent Bernoulli count distribution from the fitted
channel priors. Smooth the histogram with 1000 independent-prior
pseudocounts, divide by that prior and bound weights to [0.01, 100].
Unseen masks use neutral weights. Multiply the independent posterior
joint distribution by the count weight and compute exact marginals.
The correction is approximate because the HMM evidence is correlated.

Calibrate separate pooled thresholds on healthy 262000–262031.
Evaluate once on 263000–263015 across all families and severities.
Use identical valid supported points against conditional HMM, FACD and
HGB. Require recall above 0.8399375 and FACD/HGB, FPR at most 0.0159102,
positive paired 95% recall bounds against all three comparators and FPR
no higher than conditional HMM. Use 5000 seed-block resamples.
Require p95 at most 10 ms, peak at most 2 GiB and elapsed at most 300 s.
Verify against exhaustive enumeration on small examples and independently
recompute counts and intervals. Report coverage and event scores.
Preserve failed results and keep exposed seeds out of tuning.

## Held-out result

Rejected under the frozen comparison rule. Cardinality recall was
0.96284375 and FPR 0.01217609. Conditional HMM recall was 0.9616875
and FPR 0.01166036. The paired recall gain was 0.00115625 with 95%
interval [0.00071875, 0.00171875]. The absolute FPR gate passed,
but the no-increase comparison failed. The p95 was 7.67 ms, peak
191,160,320 bytes and elapsed 15.27 s. The candidate remains research-only.

The [raw report](results/cardinality-filter-20261216.json) retains the
768 cases per arm. The independent verifier recomputes counts and intervals.
This test block is exposed and cannot be reused for tuning.
