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

## Held-out result

Rejected. Candidate recall was 0.961875 versus FACD 0.961594, with paired
95% difference interval [-0.010031, 0.011407]. Candidate FPR was 0.033607
versus the 0.0159102 limit. Event F1 fell to 0.573412 from FACD 0.688516.
The complete-history restriction left 844,416 supported points. Scenario p95
was 11.57 ms, peak working set 209,412,096 bytes and evaluation 29.24 s.
The false-alert, uncertainty and latency gates failed.

The [raw report](results/joint-temporal-trees-20261216.json) contains all
case counts and hashes. `scripts/verify_joint_temporal_trees.py` independently
checks counts, intervals and gates. The checkpoint is stored outside the
repository. The exposed test block is unavailable for tuning. The candidate
remains excluded from production inference.
