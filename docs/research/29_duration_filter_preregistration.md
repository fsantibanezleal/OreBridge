# Explicit-duration fault-state filter

## Frozen hypothesis

A two-phase duration model separates first-frame evidence from sustained
fault evidence. The conditional HMM has a memoryless transition hazard.
A distinct entry hazard may improve transient localization, although the
synthetic fault durations and score dependence may make it worse. This is
an application hypothesis, with no general novelty or field-validity claim.

Yu's [hidden semi-Markov review](https://www.sciencedirect.com/science/article/pii/S0004370209001416)
and [Johnson and Willsky](https://www.jmlr.org/beta/papers/v14/johnson13a.html)
describe explicit durations. We use a restricted two-phase model, retaining
the conditional categorical emissions from experiment 23. A full duration
distribution adds age states and computational cost. The original HMM and
FACD/HGB remain fixed comparators.

Fit on the original 161000–161015 labeled training seeds and frozen FACD
scores. Estimate exit hazards separately for entry and sustained states,
with 20 pooled-transition pseudocounts per channel/state/phase. Reset at
missing data and treat the final observed transition as censored. Compute
causal forward probabilities on four states per channel. No future labels
or observations enter inference.

Calibrate one pooled threshold per filter on healthy seeds 242000–242031.
Evaluate once on 243000–243015 across all families and severities. Compare
on identical valid supported points against the original conditional HMM,
FACD and HGB. Require recall above 0.8399375 and both FACD/HGB, FPR at most
0.0159102, and positive paired 95% seed-block recall bounds versus FACD
and HGB. Also require positive paired recall lower bound versus conditional
HMM and no greater FPR than conditional HMM. Use 5000 paired bootstrap
resamples. Require p95 at most 10 ms, peak working set at most 2 GiB and
elapsed time at most 300 s. Report coverage, event scores and resource
measurements. Check independent forward recursion, missing resets and
causality. Preserve negative results and never tune on exposed test seeds.
The synthetic process cannot establish site validity.
