# Source-anchored measurement likelihood

## Frozen protocol

Test whether a causally delayed upstream feed measurement improves the
conditional HMM's fault decisions. The authored simulator shares a load
trajectory among dry-solids channels with declared delays. Unlike the peer
median in report 40, the candidate treats the upstream reading as a noisy
measurement and estimates the variance of the difference on healthy data.
The source is not an independent ground truth. A silent source fault, differing
material properties or incorrect delay can invalidate every downstream score.
This is a proposed application mechanism, with no claim of novelty or field
validity. Willsky and Jones describe innovation-based fault signatures in
[their primary paper](https://willsky.lids.mit.edu/publ_pdfs/15_pub_AUTO.pdf).

For each dry-solids channel 1 through 11, subtract the causally aligned ROM
feed normalized by its nominal rate from the target normalized by its nominal
rate. Estimate each difference's mean and standard deviation on healthy seeds
1701000–1701015. The source itself and water channels have no supported
anchor. Invalid source or target observations break the residual history.
Use trailing windows of 1, 4 and 12 valid differences. For constant and ramp
signatures, integrate a signed unit-variance Gaussian amplitude under a
working independent standardized Gaussian residual model. The log Bayes
factor is -log(1+g'g)/2 + (g'z)^2/(2(1+g'g)). These are features, not
calibrated fault probabilities. Correlation and load changes violate the model.

Fit the conditional HMM on the training family matrix and a pooled L2 logistic
stack on independent seeds 1704000–1704015, every fourth valid point. Features
are conditional log odds, log evidence, availability and channel identity.
Calibrate thresholds on healthy seeds 1702000–1702023. Evaluate once on
1703000–1703015 across all families and severities. Compare on identical
admitted points against conditional HMM, FACD and HGB. Require recall above
0.8399375 and every comparator, positive paired 95% recall lower bounds
against each, FPR at most 0.0159102 and paired FPR upper increase at most
0.002 versus conditional HMM. Use 5,000 seed-block resamples. Require
scenario p95 at most 10 ms, peak at most 2 GiB and elapsed at most 300 s.
Retain counts, coverage and failed gates. No tuning on the test block.

Test source-time alignment, missing data, causality and the likelihood formula
against an independent covariance calculation. Test a corrupted source as a
falsification of the common-load assumption. A pass requires a fresh independent
confirmation before any product adoption. The bounded CPU implementation uses
prefix sums and does not require a GPU. A full state-space filter would model
temporal covariance more faithfully at greater implementation cost.

## Held-out result

Rejected. Anchored recall was 0.96925 and FPR 0.01048316. Conditional HMM
recall was 0.96921875 and FPR 0.01048109. The paired recall interval against
conditional HMM was [-0.00071875, 0.0006875], including zero. The paired
FPR increase interval was [-0.00057467, 0.00047749]. Recall comparisons
against FACD and HGB passed. Scenario p95 was 9.75 ms, peak working set
281161728 bytes and elapsed 41.67 s. Host load was not controlled, so the
timing is a single observation.

The independent verifier recomputed counts, paired intervals and gates for
768 cases per arm in the [raw report](results/source-likelihood-20261227.json).
Its SHA-256 is `4ee850dd9392e0580ce819873b57661d84a10a061de82f3290869eec385eec1a`. This is an aggregate audit, not independent
pointwise replay. The exposed test block cannot be reused for tuning.
The candidate remains research-only and R-B1 stays open.
