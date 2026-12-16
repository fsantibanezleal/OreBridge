# Joint temporal trees

## Frozen experiment

Test whether sharing tree partitions across channel outputs and including
cross-channel causal lags improves pointwise fault localization. The mechanism
can represent propagation across channels that independent target classifiers
may miss. It can also suppress rare faults when shared splits favor common
outputs. This is a test of a plant-specific hypothesis without a novelty claim.

[Geurts et al.](https://doi.org/10.1007/s10994-006-6226-1) describe randomized
tree splits. The [scikit-learn ExtraTrees classifier](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.ExtraTreesClassifier.html)
supports multioutput classification. Independent FACD classifiers remain the
strongest frozen comparator. A neural sequence model would require a new
training and deployment stack. Shared trees use the existing compiled CPU
implementation. Neither approach guarantees better fault localization.

Use FACD causal features plus all channel levels at lags 2, 8 and 12. Require
complete valid training targets and abstain on incomplete 13-frame histories
at inference. Fit healthy normalization on seeds 231000–231015. Train on
healthy and all fault families and severities 0.5, 1, 2 and 4 for those seeds.
Sample at most eight positive and eight negative rows per scenario using seed
414, then cap each class at 6,000. Fit 64 shared trees, maximum depth 18,
minimum leaf size 4, max_features 0.5, seed 41, one worker. Label each output
by its channel fault state. No future observations enter features.

Calibrate the pooled score threshold on healthy seeds 232000–232031 at FPR
0.0159102. Evaluate once on disjoint seeds 233000–233015 across the frozen
family/severity matrix. Compare FACD and HGB on identical supported points.
Require recall above 0.8399375 and both comparators, FPR at most 0.0159102,
and positive paired seed-block 95% recall-gain lower bounds against both.
Require scenario p95 at most 10 ms, peak working set at most 2 GiB and
evaluation at most 300 s. Record counts, event metrics, resource usage and
failures. Independently recompute counts and intervals. Never tune on the test
block or claim field validity from synthetic data.

The feature matrix and forest consume bounded CPU memory. Shared partitions
reduce separate model dispatch but multioutput probability arrays and tree
depth add cost. Full valid-history admission reduces coverage. No GPU or new
runtime dependency is required. A passing experiment still needs separate
product review before adoption.
