# Healthy subsequence evidence

## Hypothesis and boundaries

Test whether a fixed bank of healthy trailing channel subsequences complements
the frozen FACD detector at the same false-alarm budget. Unlike the rejected
random projections, nearest-neighbor distance measures distance to an observed
healthy trajectory. This is a hypothesis for OreBridge, with no novelty or
field-validity claim. The [matrix profile paper](https://www.cs.ucr.edu/~eamonn/PID4481997_extend_Matrix%20Profile_I.pdf)
and [STUMPY AB joins](https://stumpy.readthedocs.io/en/latest/Tutorial_AB_Joins.html)
motivate subsequence matching. This bounded reference join preserves absolute
level, which per-window normalization would discard. It is not a full matrix
profile implementation. Healthy regimes missing from the bank may cause alerts.

Use length 12 trailing windows, normalized with healthy training channel means
and standard deviations. For each channel choose 64 valid windows without
replacement using seed 414 from healthy seeds 221000–221015. Distance is the
minimum mean squared difference to the bank. Abstain when a window is invalid.
Use healthy seeds 222000–222031 to fit per-channel empirical upper-tail ranks
for distance and frozen FACD probabilities. Fuse by the maximum negative log
tail probability. Calibrate one threshold on independent healthy seeds
223000–223031 at pointwise FPR 0.0159102. Evaluate once on seeds
224000–224015, all frozen families and severities 0.5, 1, 2 and 4. Compare
FACD and HGB on identical supported points. No test-seed tuning.

Require recall above 0.8399375 and both comparators, FPR at most 0.0159102,
and positive paired seed-block 95% recall-gain lower bounds against both.
Require scenario p95 at most 10 ms, peak working set at most 2 GiB and
evaluation at most 300 s, using one numerical thread. Report all counts,
coverage, event metrics, latency and negative results. Independently recompute
counts and bootstrap intervals before considering integration.

The fixed bank costs O(channels × 64 × 12) storage and O(samples × channels ×
64 × 12) distance work. A full self-join permits future leakage and growing
state. Approximate indexing may change nearest distances and requires separate
validation. Compiled SciPy distance kernels avoid a new runtime dependency
within the existing scientific environment. GPU transfer and browser ports
are outside this experiment. The frozen FACD comparison cannot isolate all
training effects, and missing healthy regimes or slow faults may defeat it.
