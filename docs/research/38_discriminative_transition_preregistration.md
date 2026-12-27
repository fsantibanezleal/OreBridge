# Causal discriminative transition filter

## Protocol frozen before evaluation

The conditional-emission HMM in report 35 models discretized successive
classifier outputs. Test whether directly learning the probability of the
next state given the previous state and continuous classifier outputs retains
information lost by binning. This is a discriminative directed filter, not a
globally normalized CRF. Lafferty, McCallum and Pereira describe the
independence assumptions and label-bias limitations of directed sequence
models in [their 2001 paper](https://repository.upenn.edu/cis_papers/159).
The hypothesis is specific to this synthetic benchmark and claims no novelty.

Fit on seeds 901000–901015, calibrate on 902000–902023 and evaluate once on
903000–903015. Use the frozen FACD and forecast checkpoints. For each valid
adjacent channel pair, fit one regularized logistic model to the current
fault label using the current and previous clipped log odds, their difference
and absolute difference, previous true state, channel indicators and state
interactions. During inference marginalize the two possible previous states
using the previous posterior. Reset at missing samples to the current FACD
probability. There is no future context or test-label input.

Use L2 regularization C=1, a fixed solver and at most 10,000 uniformly
sampled adjacent pairs per channel, with a fixed random seed. Calibrate
per-channel thresholds on healthy points only at FPR 0.0159102. Compare
against conditional HMM, FACD and HGB on identical admitted points. Require
recall above 0.8399375 and every comparator, positive paired 16-seed
bootstrap 95% recall lower bounds against all three, FPR at most 0.0159102
and paired FPR upper increase at most 0.002 against the HMM. Require p95
at most 10 ms per scenario, peak working set at most 2 GiB and runtime at
most 300 seconds. Preserve coverage, event metrics, per-case counts and
negative results. No tuning on the test block.

The pooled logistic model limits the cost of independent channel fits and
shares evidence about rare state transitions. A full conditional random
field could model global dependencies but would need a separate causal
inference contract. The filter may double-count temporal evidence already
present in FACD probabilities, or miss nonlinear interactions. Either can
refute the hypothesis. No field validity is inferred.
