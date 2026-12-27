# Causal score shapelets

## Frozen protocol

Test whether short ordered score trajectories discriminate persistent faults
from isolated healthy excursions better than the conditional HMM. Ye and
Keogh describe [time series shapelets](https://doi.org/10.1007/s10618-010-0179-5).
This adaptation uses class-specific cluster prototypes rather than the
original discriminative shapelet search. It makes no novelty or field claim.

Fit the conditional filter and channel-specific prototypes on seeds
1211000–1211015 across all families and severities. Build causal eight-point
windows of clipped FACD log odds. Require all eight observations to be valid.
For each channel and class, sample at most 512 windows with a fixed random
seed and fit four Euclidean cluster centers. Unsupported classes abstain from
shapelet scoring. Compare the nearest squared distance to each class. Raw
levels retain amplitude information. Missing windows reset the history.

Fit an L2 logistic stack on separate seeds 1214000–1214015, using conditional
log odds, class distances and channel indicators at every fourth valid point.
Calibrate candidate and conditional thresholds on healthy 1212000–1212023.
Evaluate once on 1213000–1213015 across all families and severities on
identical admitted points. No future values or test labels enter inference.

Require recall above 0.8399375 and all conditional HMM, FACD and HGB
comparators, positive paired 95 percent recall lower bounds against each,
FPR at most 0.0159102 and paired FPR upper increase at most 0.002 against
conditional HMM. Use 5000 seed-block resamples. Require scenario p95 at
most 10 ms, peak at most 2 GiB and elapsed at most 300 s. Preserve counts,
coverage and failures and independently recompute the gates. Any pass
requires fresh independent confirmation before adoption.

Fixed windows can miss slow changes, and class centroids can average distinct
fault shapes. Exact bounded distances avoid a large prototype index. Test
causality, missing-data resets and the distance calculation against a scalar
oracle. No GPU or new runtime dependency is required.

## Held-out result

Rejected. Shapelet recall was 0.9718125 versus 0.97303125 for conditional
HMM. The paired 95 percent interval was [-0.00159375, -0.00084375].
The candidate FPR was 0.01459870, below the absolute limit, but the paired
FPR upper increase of 0.00290840 exceeded 0.002. Scenario p95 was
10.36 ms, above the 10 ms limit. Peak working set was 278970368 bytes
and elapsed time was 44.06 s.

The independent verifier recomputed counts, paired intervals and gates for
768 cases per arm. The [raw report](results/causal-shapelets-20261227.json)
has SHA-256 `18da2ef37d7bef3764dbf04d827621973b85309872aac1d629669a865be59e2d`.
The test block is exposed and cannot be reused for tuning. The candidate
remains research-only and R-B1 remains open.
