# Joint fault-pattern evidence

## Frozen protocol

Test whether a full empirical distribution of channel fault configurations
improves the conditional HMM. Cardinality correction (report 31) discards
channel identity, and the tree in report 39 retains only pairwise structure.
An empirical label-pattern mixture can retain higher-order co-occurrence.
[Read et al.](https://researchcommons.waikato.ac.nz/entities/publication/c292b860-86e4-4661-b337-0069d2d8128b)
describe classifier chains and the limits of assuming independent labels.
This candidate is a different bounded joint-prior approximation, not a
reproduction of their classifier. Novelty and field validity are unverified.

Fit the conditional HMM and count full binary label vectors on seeds
1801000–1801015, all families and severities. Retain at most 128 most
frequent patterns, with deterministic lexicographic tie breaking. Mix their
empirical distribution (weight 0.9) with the independent Bernoulli prior
(weight 0.1), which gives unseen patterns nonzero support. Form each channel's
likelihood ratio from the conditional HMM posterior odds divided by its
training prior odds. Temper log likelihood ratios by 0.5 to limit correlated
evidence. Missing channels contribute zero log likelihood ratio. Compute exact
marginals of this finite mixture in log space. This is a per-frame
approximation and can double count temporal evidence.

Fit a pooled L2 logistic stack on disjoint 1804000–1804015, using every
fourth valid point, with conditional and joint log odds, their difference
and channel identity. Calibrate on healthy 1802000–1802023. Evaluate once on
1803000–1803015 across all families and severities. Compare conditional HMM,
FACD and HGB on identical admitted points. Require recall above 0.8399375 and
all comparators, positive paired 95% recall lower bounds against each,
FPR at most 0.0159102 and paired FPR upper increase at most 0.002 versus
conditional HMM. Use 5,000 seed-block resamples. Require scenario p95 at most
10 ms, peak at most 2 GiB and elapsed at most 300 s. Preserve failures,
coverage and counts. No test-block tuning.

Check exact enumeration on small cases, missing channels, unseen patterns and
causality. The model assumes transferable joint patterns and conditionally
independent likelihood ratios. New fault combinations and common-mode
disturbances can violate both assumptions. A pass requires fresh independent
confirmation before adoption. Use bounded CPU arrays, with no GPU or new
runtime dependency.

## Exploratory result and frozen confirmation

The exploratory candidate passed the joint gate. Recall was 0.96721875
against conditional HMM 0.96590625, with paired 95% interval
[0.00059375, 0.00231328]. FPR was 0.01056997 and the paired FPR increase
upper bound was 0.00146865. Scenario p95 was 8.43 ms, peak 277753856 bytes
and elapsed 34.91 s. The independent count audit passed for 768 cases per arm.
The [exploratory report](results/joint-fault-patterns-20261227.json) has SHA-256
67f18ef1b3bcbd2e464f565b1041f9e7abc2975556007f6037d64a4a96d14dd7.

Before inspecting new test outcomes, freeze an independent confirmation on
1903000–1903015 with the identical training, stack, calibration, coefficients,
thresholds and source hashes. The confirmation runner checks equality with
the frozen report and refuses any changed fit. Use the same gates and all
families and severities. This is confirmation on new synthetic seeds only.
A pass still requires product integration and independent acceptance. Failure
leaves the candidate research-only.

## Independent confirmation

The frozen fit passed on fresh seeds 1903000–1903015. The independent
[confirmation](results/joint-confirmation-20261227.json) contains 768 cases per
arm and has SHA-256 `43c27bb461804dc742c0fae3cfa858f5acdc830f3d60da0ee2390bdd4b70573d`.
Recall was 0.9725 against 0.9715 for conditional HMM, with paired 95% interval
for the difference [0.00040625, 0.001625]. FPR was 0.00988164 against
0.00961602, and the paired FPR increase upper bound was 0.00089504.
Precision and event F1 decreased relative to conditional HMM. The scenario
p95 was 8.89 ms, peak working set 282271744 bytes, elapsed 37.00 s.
The independent count audit passed. These synthetic results establish a
bounded pointwise recall gain, with a precision and event-quality tradeoff.
They do not establish field efficacy or superiority on unseen fault patterns.
