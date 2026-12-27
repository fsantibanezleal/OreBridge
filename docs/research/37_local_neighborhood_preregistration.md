# Causal local-neighborhood fault evidence

## Preregistration

The Gaussian likelihood bank in report 36 lost paired recall comparisons.
Test whether local, nonparametric class neighborhoods preserve multimodal
fault structure better than a Gaussian. Nearest-neighbor classification is
established ([Cover and Hart, 1967](https://doi.org/10.1109/TIT.1967.1053964)).
The proposed contribution is the application of a bounded neighborhood score
to causal temporal and incident conservation evidence. Novelty is unverified.

Use the eight causal features defined in report 36. For each supported channel,
fit on seeds 612000–612015. Draw at most 2,048 examples per class using a fixed
random generator seeded with 37. Standardize by the pooled median and median
absolute deviation, flooring the scale at 0.001. Query the five nearest
examples in each class using exact Euclidean distance. Score the log ratio of
mean healthy distance to mean faulty distance, with a 1e-6 distance floor.
Reject invalid inputs and insufficient class support. Bound memory by the
prototype cap. SciPy's [cKDTree query](https://docs.scipy.org/doc/scipy/reference/generated/scipy.spatial.cKDTree.query.html)
uses a single worker and exact search. A dense distance matrix offers simpler
implementation but allocates queries by prototypes. Approximate search and GPU
transfers introduce additional error or overhead and are excluded here.

Calibrate per-channel thresholds on seeds 613000–613023 at FPR 0.0159102.
Evaluate once on seeds 614000–614015 across all families and severities.
Compare against unchanged FACD, HGB and conditional HMM on identical
admitted points. Require recall above 0.8399375 and every comparator, positive
paired seed-block 95% recall lower bounds against all three, FPR at most
0.0159102 and paired FPR upper increase at most 0.002 against conditional HMM.
Use 5,000 seed-block resamples. Require scenario p95 at most 10 ms, peak
working set at most 2 GiB and elapsed time at most 300 seconds. Preserve counts,
coverage, runtime and failed evidence. No held-out tuning or field claims.
