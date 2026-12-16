# Bounded Bayesian change evidence

## Preregistration

Issue #35 tests a finite-window change model on causal leave-one-out peer
residuals. The previous peer method used maxima of standardized window sums.
This candidate integrates unknown signed amplitudes and onset times for
constant and ramp changes. It makes no novelty or field-performance claim.
Bayesian online change detection is established by [Adams and MacKay](https://arxiv.org/abs/0710.3742).
[Matched subspace detection](https://www.mssc.mu.edu/~daniel/mscs6960/spring2010/ScharfFriedlanderTSP94.pdf)
provides related likelihood reasoning. Neither source establishes performance
for this dependent synthetic process.

Fit residual mean and standard deviation on healthy seeds 141000-141031.
Use peer residuals as defined in experiment 20, with a separately fitted
31-step shifted-peer negative control. Require 24 consecutive finite residuals.
At each time consider change ages 1 through 24 with a truncated geometric
prior of hazard 0.04. Give constant and linear ramp templates equal prior
weight. Under the working independent unit Gaussian null, integrate a signed
amplitude with Normal(0, 4) prior. For template g and residual vector z the
log Bayes factor is -log(1 + 4 g'g)/2 + 4(g'z)^2 / (2(1 + 4 g'g)).
Score the log of the prior-weighted sum of Bayes factors. This is bounded
recent-change evidence, not a calibrated posterior probability. Correlation,
peer contamination and load changes violate the working likelihood.

Calibrate per-channel higher empirical quantiles on seeds 142000-142031,
all families and severities 0.5, 1, 2, 4, using negative valid points at
FPR 0.0159102. Test seeds 143000-143015 once, with the same family matrix.
Compare frozen FACD and HGB on identical supported points. Require recall
above both and 0.8399375, FPR at most 0.0159102, positive paired seed-block
95% recall lower bounds against both, and shifted-control recall at most 0.05.
Use 5000 paired seed-block bootstrap replicates. Require scenario p95 at
most 10 ms, peak working set at most 2 GiB, elapsed at most 300 s and host
CPU at most 20% before and after. Preserve failed gates. Exposed test seeds
cannot be used for tuning. Compare CPU vectorization with scalar reference;
GPU transfer and compiled extensions require measured justification.

The experiment uses authored synthetic observations only. No operating-site
validity is inferred. An accepted candidate requires separate product integration
and independent count replay. Rejected candidates stay outside production.
