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
