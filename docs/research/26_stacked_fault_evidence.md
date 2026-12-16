# Causal stacked fault evidence

## Preregistration

The conditional and independent state filters trade recall against false alarms
in report 25. Test a regularized discriminative stack of their causal scores.
Stacking is established [Wolpert, 1992](https://doi.org/10.1016/S0893-6080(05)80023-1).
The proposed application tests whether disagreement and recent score change
provide useful evidence beyond either filter on this authored plant. It makes
no general novelty or site-validity claim.

Fit the frozen state filters on 161000–161015. Train one pooled logistic
regression on disjoint synthetic seeds 191000–191015 across all families and
severities. Inputs are clipped logits of both state scores, the causal change
in the conditional logit, and absolute score disagreement. Reset change on
missing samples. Use L2 regularization with C=1, no class weighting, and no
test tuning. Fit on supported valid points after warmup. Calibrate the stack on
healthy seeds 192000–192031 at the existing FPR target 0.0159102. Preserve the
original healthy calibration block for the two frozen filters and the original
FACD and HGB thresholds. Test once on 193000–193015 across all 12 families and
four severities, on identical supported points.

Require recall above FACD, HGB and 0.8399375, FPR at most 0.0159102, and
positive paired 95% recall-gain bounds against FACD, HGB and the independent
filter. Require FPR no higher than the conditional filter. Use 5000 paired
seed-block resamples. Measure end-to-end native FACD, both filters and stack
at p95 at most 10 ms per scenario, peak working set at most 2 GiB and total
runtime at most 300 s. Preserve all failures and case counts. No production
adoption follows without separate review and site validation.

## Result

**Rejected.** The stack reached recall 0.97025 and FPR 0.0101824. The
conditional filter reached 0.9698125 and 0.0118650, and the independent
filter reached 0.97196875 and 0.0133037. The paired recall difference against
the independent filter was -0.00171875, with 95% interval
[-0.00234453, -0.001125]. The 11.25 ms p95 also exceeded the 10 ms gate.
Peak working set was 273,383,424 bytes and measured experiment time was
66.33 s after imports. The stack remains research-only.

The [raw report](results/stacked-fault-evidence-20261216.json) has SHA-256
`af45a8289e802d1c4fa8060b2ff13ffa159e20e1f915dca1bfddd686a470310f`.
The independent checker recomputed all 3,840 case counts and paired intervals.
The test block is exposed and cannot be used for successor tuning.
