# Causal multiscale graph residual scan

Status: preregistered, synthetic research only. Issue #178, gate #35.

## Question and prior art

Can persistent signed innovations on the authored process graph improve channel
fault localization over the strongest frozen supervised baseline while meeting
the existing false-positive and resource limits? The published
[high-dimensional multiscale online changepoint method](https://academic.oup.com/jrsssb/article/84/1/234/7056123)
uses multiscale likelihood-ratio aggregation. [Sequential CUSUM research](https://pmc.ncbi.nlm.nih.gov/articles/PMC12002415/)
also establishes accumulation of evidence. Neither temporal scanning nor
graph-conditioned regression is novel by itself. The experiment tests their
specific causal combination on this reference plant. It does not establish
field validity or scientific priority.

## Frozen mechanism

Use the frozen HGB one-step forecast and its signed, threshold-normalized
innovations. Fit per-channel ridge regressions on healthy seeds 100100 through
100131, using the authored factor graph and alpha 1 as in GCRC. Subtract each
neighbor prediction and divide by its fit residual standard deviation.
Keep both marginal and conditional evidence. For each channel and each
window of 1, 4 and 12 consecutive valid observations, take the absolute signed
sum divided by the square root of window length. The score is the maximum
across the two branches and the three windows. A missing required neighbor
invalidates the conditional branch for that window; missing own observations
invalidate both. No future data or labels enter scoring. Reset at scenario
boundaries and abstain until the forecast and window warm-up is complete.

Use healthy-only seeds 101000 through 101031 for a per-channel empirical
higher quantile of the maximum score at FPR 0.0159102. Strict greater-than
raises an alarm. Evaluate once on seeds 102000 through 102015, all families and
four severities. Compare the frozen HGB absolute score and FACD on identical
valid, supported channel points. Report point and event confusion, delay,
coverage and 5000 paired seed-block bootstrap intervals. Include identity graph
and single-window ablations with their own healthy calibration. No test tuning.

## Gates and alternatives

Require recall above both frozen comparators and 0.8399375, FPR at most
0.0159102, positive lower paired recall bounds against both, p95 at most
10 ms per scenario, peak at most 2 GiB, elapsed at most 300 s and host CPU
at most 20% before and after. Record failures. Evaluate with pinned CPU
dependencies, one thread and verified model hashes. Measure feature creation
and scoring, including copies. The scan uses prefix sums in O(TC) per fixed
window count and graph multiplication O(T E). Streaming could use a bounded
12-sample buffer. A full likelihood scan increases cost and needs stronger
distribution assumptions. A single window misses other durations. A learned
temporal model has already failed the fixed false-positive gate. Graph
conditioning can suppress common-mode faults or propagate noise, so the
identity ablation can falsify its usefulness. Neither ablation replaces the
strongest baseline. The exposed test seeds cannot be used to tune a successor.

## Result, 2026-12-16

Rejected. The [full report](results/orebridge-multiscale-20261216.json)
contains five arms on 768 held-out scenarios. The independent sliding-window
oracle verified calibration, all point and event counts, delays, coverage
and paired intervals.

| Arm | Recall | Point FPR | Event F1 |
|---|---:|---:|---:|
| Graph multiscale | 0.95525 | 0.06340 | 0.56749 |
| Identity multiscale | 0.95444 | 0.06573 | 0.55322 |
| Graph single window | 0.87634 | 0.03079 | 0.63631 |
| FACD | 0.94903 | 0.01522 | 0.68805 |
| HGB | 0.84619 | 0.01771 | 0.73795 |

The graph scan exceeds the fixed 0.0159102 false-positive limit. Its paired
recall difference against FACD is +0.00622 with a 95% interval
[-0.01050, +0.02400]. The p95 end-to-end scenario latency was 30.80 ms,
above 10 ms. Peak working set was 204,410,880 bytes and elapsed time
27.80 seconds. Host CPU was 19.2% before and 31.9% after, exceeding the
20% bound. Statistical and resource gates both failed.

The identity graph is nearly as effective on recall, so the evidence does
not support a material graph advantage. The fixed scan amplifies persistent
false alarms. Do not integrate this candidate or tune on these exposed
test seeds. The result is synthetic and does not establish site performance.

Run `python scripts/evaluate_multiscale_scan.py --models-root <directory> --output <report>`
with the pinned offline scientific environment and the hash-verified
[forecast checkpoint](https://github.com/fsantibanezleal/OreBridge/releases/tag/v0.02.007).
Verify with `python scripts/verify_multiscale_scan.py --models-root <directory> <report>`.
