# Causal channel mixture likelihood experiment

## Preregistration

Issue #212 tests whether a supervised, channel-specific likelihood ratio over
causal local features can distinguish injected faults from unaffected channels.
The proposed combination uses local temporal features and a signed conservation
projection. Gaussian mixtures and likelihood ratios are established methods.
This experiment makes no novelty or field-performance claim.

Prior art includes [multimode Gaussian process monitoring](https://www.sciencedirect.com/science/article/pii/S0098135403002606),
[Bayesian mixture contributions](https://www.sciencedirect.com/science/article/pii/S0952197612002199)
and [the EM algorithm](https://doi.org/10.1111/j.2517-6161.1977.tb01600.x).
The earlier graph scan amplified false alarms and did not improve paired recall
reliably over FACD. A single Gaussian assumes unimodality. Per-channel boosted
trees are the strong existing comparator. A multivariate mixture ratio can
represent multiple local modes while keeping inference bounded.

Fit separate two-component, full-covariance Gaussian mixtures for positive
and negative points of each channel. Normalize using healthy fit scenarios.
Features are current standardized value, one- and four-step changes, a
four-step mean, signed conservation projection and fraction of available
conservation factors. Channels with fewer than 100 points in either fit class abstain, matching the comparator support policy. Use only complete own-channel windows; omit incomplete
factors. Use 0.01 covariance regularization, 60 EM iterations, one
initialization and fixed random seeds. Sample at most 3,000 points per class
per channel. Score log p(x|fault) minus log p(x|unaffected).

Fit seeds 111000–111015, calibration 112000–112031 and test
113000–113015 are disjoint. Generate all 12 families and severities
0.5, 1, 2 and 4, with a 14-step warmup. Calibrate channel thresholds on
negative calibration points across all families using the higher empirical
quantile at FPR 0.0159102. Strictly exceed the threshold to alarm. Fit a
separate permuted-label control with the same procedure. Compare frozen
FACD and HGB on the identical valid supported points. No test tuning.

Require recall above both comparators and 0.8399375, FPR at most 0.0159102,
positive paired seed-block 95% recall lower bounds against both, and
permuted control recall at most 0.05. Require p95 end-to-end scenario
latency at most 10 ms, peak working set at most 2 GiB, elapsed at most
300 s and host CPU at most 20% before and after. Report failures and
retain the raw evidence. No candidate enters the app without separate
acceptance and promotion. Synthetic results cannot establish field validity.

## Result

Rejected on the frozen test block. The [report](results/orebridge-channel-mixture-20261216.json)
contains 768 cases per arm. The mixture achieved recall 0.49053 and
point FPR 0.01957, compared with FACD 0.95566 and 0.01938 and HGB
0.85456 and 0.01570 on the identical supported mask. The paired recall
difference versus FACD was -0.46513, with a 95% seed-block interval
[-0.49822, -0.42947]. The within-scenario permuted-label control retained
recall 0.33834, above the 0.05 limit.

The measured scenario p95 was 4.14 ms and peak working set was 204.7 MB.
The 48.8 s run had host CPU 34.2% before and 28.8% after, exceeding the
20% resource qualification limit. The model is excluded from the app.
The report audit independently recomputes aggregate counts, paired
intervals, hashes and gate decisions. The unit test checks the density
calculation against SciPy and tests causal and missing-data behavior.
These checks do not independently regenerate every scored point.

The local feature set and two-component density model did not separate
faults sufficiently. The exposed test block cannot be used for tuning.
Run the experiment with the pinned offline environment and the verified
forecast checkpoint from the v0.02.007 release. The FACD checkpoint is
hash-pinned by the CCTF report. Use
`python scripts/evaluate_channel_mixture.py --models-root <directory> --output <report>`
and `python scripts/verify_channel_mixture.py <report>`.
