# Causal multiscale convolution evidence

## Frozen hypothesis

Issue #35 remains open. Test whether causal, channel-local random convolution
features improve the frozen supervised FACD detector at the same false-alarm
budget. The proposal combines the existing instantaneous plant features with
trailing temporal projections. It makes no novelty or field-validity claim.
[ROCKET](https://arxiv.org/abs/1910.13051) and
[MiniRocket](https://arxiv.org/abs/2012.08791) establish random convolution
features for classification. Their whole-series pooling is unsuitable for
online pointwise decisions. This experiment uses only trailing windows.

Use eight fixed seeded length-five kernels at dilations 1, 2 and 4. Half have
zero-mean weights and half retain a level response. For each projection retain
the current value and the mean and maximum of its last four values. Require
all contributing target-channel observations to be valid. Append these
features to the existing causal FACD features. Fit one histogram gradient
boosting classifier per supported channel using the existing FACD parameters.
Sample up to eight positive and eight negative points per scenario per channel,
then cap each class at 6,000 points with a fixed random seed. Fit normalization
on healthy training data only. Unsupported channels abstain.
Use NumPy default_rng seed 8721 for standard-normal kernels and biases, seed
414 for sampling and seed 41 for classifier fitting. The first four kernels
per dilation have their weights centered. The remaining four retain their sum.

Training seeds 211000-211015 cover healthy and all fault families at severity
0.5, 1, 2 and 4. Healthy calibration seeds 212000-212031 set one upper empirical
threshold at pointwise FPR 0.0159102. Test seeds 213000-213015 cover the frozen
family/severity matrix once. Compare frozen FACD and HGB on identical supported
points. The shuffled-kernel control permutes temporal positions using a fixed
permutation and is descriptive, not a separately trained comparator.

Require recall above both comparators and 0.8399375, FPR at most 0.0159102,
positive paired seed-block 95% recall-gain lower bounds against both, and
scenario p95 end-to-end latency at most 10 ms, peak working set at most 2 GiB
and evaluation runtime at most 300 s. Report coverage, event metrics, delay,
training cost, feature and scoring latency, and negative results. Use one
numerical thread. A pass still requires independent recomputation before any
product integration. No test seed may be used to tune the candidate.

The fixed kernels need bounded trailing history and linear work in channels,
samples and kernels. A learned temporal network adds training and deployment
cost. A raw-feature-only model is represented by the frozen FACD comparator,
whose training set differs, so the comparison cannot isolate feature causality.
Faults shorter than the receptive field and changing operating regimes may
defeat the hypothesis. GPU transfer and a browser port are outside this
bounded offline CPU experiment.

## Held-out result

Rejected. Across 768 cases and 961,344 common supported points, the candidate
reached recall 0.936844 and FPR 0.015125. Frozen FACD reached recall 0.956813
and FPR 0.016605. The paired recall difference was -0.019969 with 95% interval
[-0.030813, -0.008247]. The candidate exceeded HGB recall by 0.108500, but
failed the stronger FACD comparison. The shuffled-position control reached
recall 0.929719 and FPR 0.019321. No superiority or novelty follows.

The measured end-to-end scenario p95 was 30.42 ms against the 10 ms gate.
Feature and scoring p95 were 6.07 and 24.40 ms. Peak working set was
317,771,776 bytes, training took 10.72 s and evaluation 62.08 s. Both the
statistical and resource gates failed. These timings describe this host only.
The [full report](results/causal-convolution-20261216.json) retains all case
counts, coverage, delays, source hashes and checkpoint digest. The independent
count and bootstrap audit is `scripts/verify_causal_convolution.py`. It does
not independently replay every point. The checkpoint remains outside the
repository. The candidate is excluded from product inference, and the test
seeds cannot be used for tuning.
