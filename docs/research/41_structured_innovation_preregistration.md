# Structured innovation evidence

## Frozen protocol

Issue #35 remains open after aligned peer evidence failed to improve the
conditional HMM. Test a different hypothesis. A sensor offset changes the
one-step prediction error at onset and changes the following errors through
the learned transition matrix. A causal structured residual can distinguish
this signature from normal shared load movement.

Structured residuals for dynamic sensor isolation are established
[Li and Shah](https://doi.org/10.1016/S0959-1524(01)00046-4).
[Zhang and Basseville](https://doi.org/10.1016/j.automatica.2014.09.004)
study dynamic additive fault isolation using generalized likelihood ratios.
Neither result establishes performance for this plant. The proposed mechanism
combines a healthy-trained regularized transition signature with conditional
HMM evidence. It is a research candidate with no novelty or field claim.

Normalize each channel by its authored nominal rate. Fit a ridge VAR(1) on
healthy training samples with complete adjacent observations. Center on the
training mean and estimate diagonal innovation variances on the same data.
For a unit offset in channel j, the onset signature is column j of I and
the persistent signature is column j of I minus A. For a linear ramp use
the corresponding scaled current and previous signatures. Compute the
one-parameter weighted least-squares improvement g squared over h over
causal windows 1, 4 and 12. Drop invalid observations and break target
windows at missing values. Approximate diagonal covariance and missing
previous vectors can reduce discrimination. No future samples enter scoring.

Fit conditional HMM counts on 1201000 to 1201015. Fit an L2 logistic stack
on separate 1204000 to 1204015 using conditional log odds, maximum
log-transformed structured score, channel indicators and their interaction
with log odds. Use every fourth valid point for the stack. Calibrate on
healthy 1202000 to 1202023 and evaluate once on 1203000 to 1203015,
all families and severities. Use identical admitted points for conditional
HMM, FACD and HGB. Freeze all thresholds before testing.

Require recall above 0.8399375 and all three comparators, positive paired
95 percent seed-block bootstrap recall lower bounds against each, FPR no
greater than 0.0159102 and paired FPR upper increase at most 0.002 against
conditional HMM. Use 5000 resamples. Require scenario p95 at most 10 ms,
peak at most 2 GiB and elapsed at most 300 seconds. Retain failures and
independently recompute counts and intervals. Do not tune on the test block.

The diagonal model is computationally cheaper than full covariance and
does not represent correlated innovations. Full covariance requires careful
missing-data submatrix handling. A static residual omits the transition
signature. GPU transfers and model startup are unjustified at 16 channels
without measured end-to-end benefit. Common-mode faults, model mismatch,
and non-additive faults can invalidate the signature.

## Held-out result

Rejected. Structured innovation achieved recall 0.96596875 and FPR
0.01505035. Conditional HMM achieved recall 0.96690625 and FPR 0.01548444.
The paired recall interval was [-0.00153125, -0.000375], failing the
required positive lower bound. The candidate passed recall comparisons with
FACD and HGB and the FPR and resource limits. Scenario p95 was 8.12 ms,
peak working set 278220800 bytes and elapsed time 25.01 seconds.

The independent count and interval verifier checked 768 paired scenarios
per arm in the [raw report](results/structured-innovation-20261227.json).
The report SHA-256 is
`a73cc48ea0816bdf3d0fe4fc1f5d716253e4d73407a8b32814af2c3a8989e096`.
The test block is now exposed. Do not tune against it or deploy this
candidate as an accepted detector. R-B1 remains open.
