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
