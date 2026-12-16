# Causal parity reconstruction experiment

## Preregistration

Issue #35 remains open. The existing channel mixture and graph scan failed
their frozen criteria. Reconstruction-based contribution is established prior
art, including [Alcala and Qin](https://www.sciencedirect.com/science/article/pii/S0005109809001277)
and [multivariate reconstruction](https://www.sciencedirect.com/science/article/pii/S0959152412001254).
Structured sparse reconstruction is also prior art
([structured sparsity](https://arxiv.org/abs/2009.02528)). No novelty or
field-performance claim follows from using these techniques.

Test whether causal, delay-aligned conservation parity residuals can isolate
injected channel faults better than the frozen supervised FACD and forecast
comparators. Unlike a forecast innovation, the residual uses the authored
conservation matrix and past observations. Align each channel causally using
the declared transport delays. Score at the current clock without moving
scores back to an earlier observation. This introduces detection delay.
Exclude factors with missing or invalid inputs. Estimate residual location and
scale from healthy fit seeds only. For each channel, project the standardized
available residual onto its signed conservation column and measure the
reduction in squared residual under a single-channel correction. Require at
least one available factor; abstain on zero column norm. This model cannot
uniquely identify channels with identical signatures or simultaneous faults.

Fit healthy seeds 121000-121031, calibrate on disjoint seeds 122000-122031,
and test seeds 123000-123015. Use all 12 families and severities 0.5, 1, 2, 4
on test; calibrate per-channel on valid negative points from the full
calibration family matrix at FPR 0.0159102 using the higher quantile. Compare
FACD and HGB on identical valid, supported points. A column-permuted topology
control with fixed seed 216 tests dependence on authored structure. Retain
the original channel noise scales. A global sign reversal would leave the
squared projection unchanged. Report the control even
if it performs well.

Acceptance requires recall above both comparators and 0.8399375, FPR at most
0.0159102, positive paired seed-block 95% recall lower bounds against both,
and control recall at most 0.05. Require scenario p95 at most 10 ms, peak
working set at most 2 GiB, elapsed at most 300 seconds and host CPU at most
20% before and after. These are unchanged research gates. A failed control,
resource check or statistical criterion rejects the candidate. Preserve raw
counts and independent recomputation; never integrate an unaccepted model.
Synthetic results cannot establish site validity.

## Result

The [raw report](results/orebridge-parity-reconstruction-20261216.json)
records recall 0.28359 and false-positive rate 0.01489. FACD reached
0.96006 and 0.02235 on the same supported points; HGB reached 0.83069 and
0.01578. The paired recall difference against FACD was -0.67647, with
95% interval [-0.68575, -0.66669]. The column-permuted control reached
0.10263, exceeding the 0.05 limit. The candidate is rejected.

Scenario p95 was 0.37 ms, peak working set 212.6 MB, and elapsed time 29.1 s.
Host CPU was 39.6% before and 43.2% after, so the resource qualification
also failed. The common supported mask scored 991,616 points and excluded
974,464. The causal delay and single-fault projection limit coverage and
cannot resolve identical signatures or simultaneous faults.

The original preregistration called the control sign-scrambled while its
specific procedure specified a column permutation. The implementation follows
the column permutation procedure. No sign-scramble experiment is claimed.

Run the evaluator with the hash-pinned v0.02.007 forecast checkpoint and
the pinned offline environment. The aggregate verifier independently checks
counts, intervals, hashes and gates. The replay script independently
recomputes all held-out parity and control point counts:

    python scripts/verify_parity_reconstruction.py <report>
    python scripts/replay_parity_reconstruction.py <report>

No candidate is integrated and issue #35 remains open.
