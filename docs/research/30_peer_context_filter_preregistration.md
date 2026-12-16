# Peer-context conditional fault filter

## Frozen hypothesis

A channel's score transition has different meaning when other channels
simultaneously report elevated fault scores. Condition the categorical
emission on the count of other elevated scores. This can suppress
spillover during coupled process disturbances, but may suppress true
simultaneous faults. The model is a conditional scoring approximation,
with no claim of causal identification or field validity.

[Ide and colleagues](https://ide-research.net/papers/2016_ICDM_Ide.pdf)
study conditional graphical anomaly scores. [MTCD](https://www.sciencedirect.com/science/article/abs/pii/S0959152422002293)
studies time-delayed multisensor fault diagnosis. Neither establishes
performance on this plant. The frozen conditional HMM is the comparator.

Fit on the original 161000–161015 training seeds using frozen FACD scores.
For each target, exclude its own score from the contemporaneous peer count.
Use three contexts, zero, one, or at least two valid peers with score
at least 0.5. Count conditional score-bin transitions by channel, state,
previous bin and context. Smooth each row with 20 pseudocounts from the
original conditional emission. Use the original state transitions and
prior. Reset on missing observations. Current peer observations are
allowed; future observations and labels are excluded at inference.

Calibrate separate pooled thresholds on healthy seeds 252000–252031.
Evaluate once on 253000–253015 over all families and severities.
Compare on identical supported valid points with conditional HMM, FACD
and HGB. Require recall above 0.8399375 and both FACD/HGB, FPR at most
0.0159102, positive paired 95% seed-block recall bounds versus FACD,
HGB and conditional HMM, and FPR no higher than conditional HMM.
Use 5000 paired seed-block resamples. Require p95 at most 10 ms,
peak working set at most 2 GiB and elapsed time at most 300 s.
Report coverage, event scores and resource measurements. Independently
verify counts, intervals, causal behavior and missing-data resets.
Preserve failed gates and never tune on exposed test seeds.

## Held-out result

Rejected. Peer-context recall was 0.96946875 and FPR 0.00703631.
The conditional HMM reached 0.97153125 recall and FPR 0.00688128.
The paired recall difference was -0.0020625, with 95% interval
[-0.00359375, -0.000375]. The resource gate passed at p95 4.37 ms,
peak 191,651,840 bytes and elapsed 12.81 s. The conditional comparison
and FPR comparison failed. The candidate remains research-only.

The [raw report](results/peer-context-filter-20261216.json) retains all
768 cases per arm. Independent count and interval verification is provided
by `scripts/verify_peer_context_filter.py`. The test block is exposed.
