# Causal graph-conditioned fault likelihood bank

## Preregistered experiment

The previous cardinality method failed its paired recall bounds. Test whether
class-conditional densities of local temporal and conservation evidence can
separate difficult faults from unaffected channels without relying on a
global count correction. This is an application-specific hypothesis.
Regularized discriminant analysis is established prior art
([Friedman, 1989](https://doi.org/10.1080/01621459.1989.10478752)).
Class mixtures are also established
([Hastie and Tibshirani, 1996](https://doi.org/10.1111/j.2517-6161.1996.tb02073.x)).
No novelty or field effectiveness is assumed.

For each supported channel, form causal normalized level, one- and four-step
differences, current and previous FACD log odds, and up to three incident
conservation residuals. Select incident factors by fixed graph order. A
factor with missing inputs contributes zero and the result is not a physical
balance estimate. Fit separate Gaussian densities for healthy and faulty
states, each split by the sign of the normalized level. Use empirical mixture
weights and covariance shrinkage toward pooled covariance and its diagonal.
Fix shrinkage and numerical floors before testing. This can represent
direction-dependent faults but may misclassify non-Gaussian operating regimes.
Abstain on invalid targets and insufficient history.

Fit on 161000–161015, calibrate channel thresholds on 382000–382023 and
evaluate once on 393000–393015, all families and severities. Disjoint seeds
are mandatory. Use the higher negative-score quantile for FPR 0.0159102,
with at least 1000 negative points per supported channel. Compare FACD, HGB
and the unchanged conditional HMM on identical admitted points. Require recall
above 0.8399375 and each comparator, positive paired seed-block 95% recall
lower bounds against all three, FPR at most 0.0159102 and paired FPR upper
increase at most 0.002 against conditional HMM. Use 5000 seed-block
resamples. Require scenario p95 at most 10 ms, peak at most 2 GiB and
elapsed at most 300 s. Preserve counts, coverage, runtime and negative results.
No test-block tuning or operating-site claims are permitted.

The CPU implementation uses bounded small covariance matrices and compiled
linear algebra. A tree model is the established comparator, while a GPU
would add transfer and deployment costs for this small feature dimension.
Missing or poorly represented regimes can invalidate the Gaussian assumption.
The experiment does not establish a novel method without further review.

## Held-out result

Rejected. Bank recall was 0.9576875 and FPR 0.01024958. FACD recall
was 0.96934375 and conditional HMM recall was 0.96525. The paired recall
intervals against FACD and conditional HMM were [-0.01696875, -0.00540547]
and [-0.01065625, -0.004625]. The FPR difference against conditional HMM
was -0.00638415 with interval [-0.01153946, -0.00267161].
The bank passed resource limits at p95 7.12 ms, peak 305,823,744 bytes and
21.64 seconds elapsed. These results do not satisfy the recall gate.

The [raw report](results/fault-likelihood-bank-20261216.json) contains
768 cases per arm. The independent verifier recomputes counts and paired
intervals. The test block is exposed and the candidate remains research-only.
The report records the runner hash at commit `4fad58b`. A subsequent lint
correction changes only the spelling of its hash helper.
The committed report uses LF line endings and has SHA-256
`b16e9cf8e1e987768295c5165cfb12e79f67c2e9256515b308dbe5b801bf0695`.
The original Windows output used CRLF.
