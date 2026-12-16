# Channel conditional calibration of causal temporal scores

## Preregistration, 2026-12-16

Issue [185](https://github.com/fsantibanezleal/OreBridge/issues/185) follows
the rejected CCTF experiment. CCTF detected 97.125% of injected channel points
but its point false-positive rate was 2.136%, above the 1.591% limit. Its
permuted-label control also missed its limit. Neither result is changed here.

The question is whether channel-specific calibration of the frozen temporal
scores on labeled negative points from both healthy and fault scenarios can
reduce false alarms on unaffected channels while preserving recall. This
proposed combination addresses spillover in the authored plant. Conditional
calibration and temporal classification are established ideas. No general
novelty, field validity or superiority is claimed.

## Prior work and alternatives

Vovk's [conditional validity of inductive conformal predictors](https://arxiv.org/abs/1209.2673)
describes conditional calibration and its assumptions.
[RBC-AD](https://doi.org/10.1080/09540091.2026.2707826) uses calibrated
temporal anomaly scores for the Tennessee Eastman process. Neither provides
matched evidence on this plant. Dependent time points and synthetic fault
mixtures prevent an exchangeability guarantee here. The [CCTF report](09_causal_channel_temporal_factorizer.md)
and FACD results supply the fixed comparators. A pooled healthy threshold
ignores channel spillover. Per-family thresholds would require the unknown
fault identity at inference. Retraining the encoder would confound the
calibration comparison. We therefore freeze the encoder and group only by
the known channel identity.

## Frozen procedure

1. Verify the SHA-256 of the CCTF checkpoint and FACD checkpoint against
   `results/orebridge-cctf-20261215.json`. Verify the HGB checkpoint
   against `data/derived/state-model.json`. Load the original CCTF
   candidate and permuted-label control, including their own normalization.
2. Generate all 12 families and severities 0.5, 1, 2, 4 on seeds
   91000 through 91031 for calibration only. Use valid points after the
   14-step warmup and the frozen supported-channel mask. For each channel
   collect scores only where the injected channel label is negative.
   Set its threshold to the sorted order statistic of rank
   min(n, ceil((n+1)(1-0.0159102))), using one-based rank. Require at least
   1,000 negatives per supported channel. Alarm strictly above the threshold.
   Calibrate the permuted-label control independently by the same procedure.
3. Evaluate once on seeds 92000 through 92015, all families and severities.
   Compare frozen HGB, FACD and original CCTF on the identical valid,
   supported point mask. Labels never enter inference. Report per-case
   confusion counts, event counts, delay, coverage and paired 5,000-resample
   seed-block 95% intervals against HGB and FACD.
4. Require recall above both comparators and 0.8399375, false-positive rate
   at most 0.0159102, both paired lower bounds above zero, and permuted
   control recall at most 0.05. Preserve failures and do not tune on test.
   Report p95 scenario latency, peak working set, total time and host CPU.
   Require p95 at most 10 ms, working set at most 2 GiB, elapsed at most
   300 seconds and host CPU at most 20% for resource acceptance.

The frozen CPU encoder uses 75 inputs, 16 outputs and causal convolutions.
The calibration adds one comparison per supported channel and stores 16
thresholds. Compare a pooled threshold and the original CCTF decision as
ablations. No model or threshold is published to the app without acceptance.
The synthetic labels and fixed topology cannot establish site efficacy.
