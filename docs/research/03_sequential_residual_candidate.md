# BS-3 Sequential Residual Evidence Fusion: frozen candidate design

Status: specified before the held-out experiment; no result or improvement claim yet.

## Research and alternatives

The benchmark's Ridge arm has higher recall but higher pointwise false-positive rate than HGB; BS-2 shows that conditioning innovations on the authored factor graph does not repair that tradeoff. The next question is whether persistent corroborating evidence can preserve the sensitive arm's sustained-fault detections without treating isolated excursions as alarms.

CUSUM is a standard sequential process-monitoring family; a published Tennessee Eastman Process study compares CUSUM fault-detection variants ([DOI 10.3182/20100705-3-BE-2011.00019](https://doi.org/10.3182/20100705-3-BE-2011.00019)). Industrial alarm research has also evaluated persistent decisions instead of single-sample triggers ([Persistence-Based Absolute Relative Error, 2026](https://www.mdpi.com/2227-7390/14/5/868)). A 2026 reproduction study warns that event detection, fragmentation and thresholding can change rankings from point-level scores ([DOI 10.1109/CNIOT69547.2026.11582255](https://doi.org/10.1109/CNIOT69547.2026.11582255)). These sources motivate a test; they do not establish OreBridge performance.

Alternatives considered: (1) selecting Ridge alone is rejected because the current paired held-out evidence has recall 0.92044 but FPR 0.02921, above the frozen budget; (2) graph-conditioned same-time residual regression is rejected by the pinned BS-2 result; (3) a fixed k-consecutive rule has a brittle dependence on an arbitrary run length and discards sub-threshold evidence; (4) a tuned sequential detector or regime-specific thresholds would require nested training folds, which this small synthetic protocol does not provide. SREF instead uses two already-trained forecasters, fixed normalized residual cutoffs and a one-sided cumulative sum with a prespecified reset policy. It is a proposed mechanism, not a novelty or superiority claim.

## Exact algorithm and data separation

For every channel `i`, HGB and Ridge produce causal next-sample absolute innovations already normalized by each model's frozen normal-calibration quantile. Define `x_i(t) = max(s_HGB,i(t), s_Ridge,i(t)) - 1`. The one-sided evidence state is `g_i(t) = max(0, g_i(t-1) + x_i(t))`. Alarm only when `g_i(t) > h_i`, where `h_i` is the 0.995 higher empirical quantile of that channel's CUSUM state on healthy calibration seeds 300–307. Both source models retain their original frozen training/calibration groups (100–107 and 200–203). Evaluation uses only the frozen 1000–1015 held-out seeds across all 12 families and four severity levels.

Reset `g_i` at the start of each independent scenario, at every invalid/rejected channel observation, and at any missing/nonfinite score; a quality failure is recorded separately and must never be converted into a healthy zero. No state carries between cases. Warm-up and transport alignment follow the existing 14-sample evaluation start. If a calibration quantile is zero/nonfinite, fail closed rather than inventing a threshold. No test-set tuning, point adjustment, hindsight event extension, or fault labels enter scoring.

Predeclared ablations: HGB-only CUSUM, Ridge-only CUSUM, and the fused max score with no accumulator. The primary comparison is the frozen HGB forecast method; the SDD's existing criterion is unchanged: recall > 0.8399375, FPR <= 0.0159102, and positive paired 16-seed block-bootstrap 95% lower confidence bound for recall difference. Report event metrics, delay, all confusion counts, coverage and per-family/per-severity outcomes even when the gate fails.

## Implementation and resource contract

Use the existing fitted HGB/Ridge bundles and NumPy arrays only; no new dependency, GPU, external service or model download. For C=16 channels and T=160 steps, score update is O(CT), with O(C) state. Each channel update is deterministic float64 and causal; threshold selection is calibration-only. Measure full matrix wall time, per-scenario p95 update latency, peak process working set and checkpoint hashes in the pinned product environment. Independent tests cover a hand-computed CUSUM oracle, exact reset behavior, invalid and nonfinite values, no future reads, seed leakage, calibration quantile and full-matrix row pairing. The result is synthetic evidence only and cannot establish behavior at a real mine.

Kill or rethink SREF if its complete held-out gate fails, if any test seed influences threshold selection, if missing input leaks across a reset, if coverage differs from the HGB reference, or if the result changes when the score calculation is independently recomputed. Do not revise the criterion after seeing results; a failed candidate is retained before a materially different candidate is considered.
