# Aligned peer change evidence

## Frozen protocol

The tree-coupled prior did not establish a paired recall gain. This experiment
adds a different source of evidence: causal, leave-one-out estimates of the
shared process load. For target j, align only peers with delay <= delay[j],
normalize by authored nominal rates, and estimate load with two Huber
reweighting passes. Exclude the target and abstain without two peers.
Standardize the target residual by its declared noise and the uncertainty of
the peer mean. Scan trailing windows of 1, 4 and 12 samples for constant
and linear-ramp shifts using squared normalized projections. Missing data
break windows. These are approximate scores, not calibrated likelihoods.

Fit a pooled L2 logistic model using the conditional HMM log odds, the
step/ramp scores, peer count and channel indicators. Train the conditional
filter on 931000–931015 and the stack on 934000–934015, sampling every fourth
time step deterministically. Calibrate the stack and conditional thresholds
on 932000–932023. Evaluate once on 933000–933015. Use all families and
severities, identical admitted points and 5,000 paired seed-block resamples.
Require recall above 0.8399375 and all FACD, HGB and conditional comparators,
positive paired 95% recall lower bounds against all three, FPR <= 0.0159102
and paired FPR upper increase <= 0.002 versus conditional. Require p95 <=
10 ms per scenario, peak <= 2 GiB and elapsed <= 300 seconds. Preserve
counts, coverage and any failure. No tuning on the test block.

Willsky and Jones describe [generalized likelihood ratio detection](https://doi.org/10.1109/TAC.1976.1101146).
The projections here are a bounded approximation to shift detection, and
stacking is established. The hypothesis concerns whether physically aligned
peer evidence improves this synthetic benchmark. Common-mode changes,
incorrect delays and correlated noise can invalidate the estimate. No
novelty or field superiority is claimed.
