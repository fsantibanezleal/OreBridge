# Run-length evidence

## Frozen protocol

The structured innovation candidate failed the conditional HMM recall gate.
Test whether uncertainty about the time of a score-distribution change
provides information beyond the conditional HMM's fixed two-state memory.
[Adams and MacKay](https://arxiv.org/abs/0710.3742) derive Bayesian online
changepoint inference over run length. Their independent-segment assumptions
need not hold for correlated fault scores. A change can be normal process
movement, so change probability is not a fault probability.

Use the FACD score bins, with a categorical Dirichlet prior centered on
healthy training frequencies and concentration 16. Update the run-length
posterior causally with constant hazard 1/64. Cap run length at 32 and
merge overflow using the most recent 32 observations as an approximation.
Reset on missing data. Extract posterior masses at lengths at most 4 and
12 and predictive surprise. Fit an L2 logistic classifier with these
features, conditional HMM log odds and channel indicators on disjoint
training examples. No future observations or labels enter inference.

Fit the conditional filter and healthy bin frequencies on 1205000 to
1205015, fit the classifier on 1208000 to 1208015 using every fourth valid
point, and calibrate on healthy 1206000 to 1206023. Evaluate once on
1207000 to 1207015 across all families and severities. Use identical admitted
points for all arms. Require recall above 0.8399375 and all three comparators,
positive paired 95 percent recall lower bounds against conditional HMM,
FACD and HGB, FPR at most 0.0159102 and paired FPR upper increase at most
0.002 against conditional HMM. Use 5000 seed-block resamples. Require p95
at most 10 ms, peak at most 2 GiB and elapsed at most 300 seconds.

Retain failures and verify counts and intervals independently. The test
block cannot be reused for tuning. A passing exploratory result would need
a new independently frozen confirmation because repeated candidate selection
inflates the chance of a false positive. A fixed hazard and bounded history
may miss gradual or long faults. The model is research-only until the
original acceptance and independent confirmation pass.

## Held-out result

Rejected. Run-length evidence reached recall 0.9693125 and FPR 0.02113581.
Conditional HMM reached recall 0.96990625 and FPR 0.02139833. The paired
recall interval [-0.00134375, 0.00015625] includes zero. The candidate also
exceeded the fixed FPR limit and 10 ms latency limit at 22.10 ms p95.
Peak working set was 276721664 bytes and elapsed time was 47.97 seconds.

The independent count and interval verifier checked 768 paired scenarios
per arm in the [raw report](results/runlength-evidence-20261227.json).
The exposed test block cannot be used for tuning. No production adoption
or improvement claim is supported.
