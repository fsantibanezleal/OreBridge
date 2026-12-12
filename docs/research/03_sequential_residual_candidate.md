# BS-3 Sequential Residual Evidence Fusion: frozen candidate design

Status: **refuted on the authored-synthetic OreBridge benchmark**. This is not an improvement claim.

## Research and alternatives

The benchmark's Ridge arm has higher recall but higher pointwise false-positive rate than HGB; BS-2 shows that conditioning innovations on the authored factor graph does not repair that tradeoff. The next question is whether persistent corroborating evidence can preserve the sensitive arm's sustained-fault detections without treating isolated excursions as alarms.

CUSUM is a standard sequential process-monitoring family; a published Tennessee Eastman Process study compares CUSUM fault-detection variants ([DOI 10.3182/20100705-3-BE-2011.00019](https://doi.org/10.3182/20100705-3-BE-2011.00019)). Industrial alarm research has also evaluated persistent decisions instead of single-sample triggers ([Persistence-Based Absolute Relative Error, 2026](https://www.mdpi.com/2227-7390/14/5/868)). A 2026 reproduction study warns that event detection, fragmentation and thresholding can change rankings from point-level scores ([DOI 10.1109/CNIOT69547.2026.11582255](https://doi.org/10.1109/CNIOT69547.2026.11582255)). These sources motivate a test; they do not establish OreBridge performance.

Alternatives considered: (1) selecting Ridge alone is rejected because the current paired held-out evidence has recall 0.92044 but FPR 0.02921, above the frozen budget; (2) graph-conditioned same-time residual regression is rejected by the pinned BS-2 result; (3) a fixed k-consecutive rule has a brittle dependence on an arbitrary run length and discards sub-threshold evidence; (4) a tuned sequential detector or regime-specific thresholds would require nested training folds, which this small synthetic protocol does not provide. SREF instead uses two already-trained forecasters, fixed normalized residual cutoffs and a one-sided cumulative sum with a prespecified reset policy. It is a proposed mechanism, not a novelty or superiority claim.

## Exact algorithm and data separation

For every channel `i`, HGB and Ridge produce causal next-sample absolute innovations already normalized by each model's frozen normal-calibration quantile. Define `x_i(t) = max(s_HGB,i(t), s_Ridge,i(t)) - 1`. The one-sided evidence state is `g_i(t) = max(0, g_i(t-1) + x_i(t))`. Alarm only when `g_i(t) > h`, where `h` is one pooled 0.995 higher empirical quantile over all channels and healthy calibration seeds 300–307. The channel scores are dimensionless because each source model's residuals were already normalized by a channel-specific training/calibration threshold. The pooled calibration does not imply a formal false-alarm guarantee: temporal/channel dependence and synthetic distribution shift remain. Both source models retain their original frozen training/calibration groups (100–107 and 200–203). Evaluation uses only the frozen 1000–1015 held-out seeds across all 12 families and four severity levels.

Reset `g_i` at the start of each independent scenario, at every invalid/rejected channel observation, and at any missing/nonfinite score; a quality failure is recorded separately and must never be converted into a healthy zero. No state carries between cases. Warm-up and transport alignment follow the existing 14-sample evaluation start. If the pooled calibration quantile is zero/nonfinite, fail closed rather than inventing a threshold. No test-set tuning, point adjustment, hindsight event extension, or fault labels enter scoring.

Predeclared ablations: HGB-only CUSUM, Ridge-only CUSUM, and the fused max score with no accumulator. The primary comparison is the frozen HGB forecast method; the SDD's existing criterion is unchanged: recall > 0.8399375, FPR <= 0.0159102, and positive paired 16-seed block-bootstrap 95% lower confidence bound for recall difference. Report event metrics, delay, all confusion counts, coverage and per-family/per-severity outcomes even when the gate fails.

Calibration-only preflight found exact zero channel quantiles for several single-channel thresholds; those diagnostics and the pooled correction are preserved in [`results/orebridge-sref-calibration-preflight-20261212.json`](results/orebridge-sref-calibration-preflight-20261212.json). The first runner unnecessarily materialized held-out predictor arrays before discovering a zero per-channel calibration quantile; it produced no held-out metrics and is discarded. The corrected runner freezes all pooled thresholds on seeds 300–307 before generating or inferring any held-out scenario.

## Pinned held-out result

Environment: Python 3.12.15, NumPy 2.2.6, SciPy 1.18.1, scikit-learn 1.9.1, joblib 1.6.0. HGB checkpoint SHA-256 `b5a2f385c766f696bf6717bce94ec4e7927c65f987adf2767fe226d9dfdfc5fa`; Ridge checkpoint SHA-256 `a1998dbde41140d82454822a1a8909b8b0c7d09ea7d6c0cdb9200934cda42c4a`. Both match the committed model manifests. The unchanged HGB reference has recall 0.83994 and FPR 0.01591.

| Arm | Recall | FPR | Event F1 | TP | FP | FN | TN | score p95/scenario |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HGB reference | 0.83994 | 0.01591 | 0.66838 | 26,878 | 27,780 | 5,122 | 1,718,268 | reference |
| HGB CUSUM | 0.89222 | 0.03929 | 0.49891 | 28,551 | 68,594 | 3,449 | 1,677,454 | 2.683 ms |
| Ridge CUSUM | 0.93869 | 0.06142 | 0.49717 | 30,038 | 107,247 | 1,962 | 1,638,801 | 2.928 ms |
| Fused CUSUM | 0.93800 | 0.06562 | 0.48017 | 30,016 | 114,568 | 1,984 | 1,631,480 | 3.092 ms |
| Fused memoryless max | 0.92528 | 0.03332 | 0.61001 | 29,609 | 58,177 | 2,391 | 1,687,871 | 0.0002 ms |

Fused CUSUM recall gain over HGB is +0.09806 (paired seed-block 95% CI [+0.06738,+0.13431]), but its FPR is more than four times the frozen cap. All ablations also exceed the cap. The candidate fails the joint criterion; high recall alone is insufficient. Full per-case counts are stored in [`results/orebridge-sref-20261212.json`](results/orebridge-sref-20261212.json). The full run took 21.31 s end-to-end with a measured peak working set of 404,520,960 bytes; fused scoring p95 was 3.092 ms per 160-step scenario. These are local synthetic-run measurements, not a production guarantee.

## Implementation and resource contract

Use the existing fitted HGB/Ridge bundles and NumPy arrays only; no new dependency, GPU, external service or model download. For C=16 channels and T=160 steps, score update is O(CT), with O(C) state. Each channel update is deterministic float64 and causal; threshold selection is calibration-only. Measure full matrix wall time, per-scenario p95 update latency, peak process working set and checkpoint hashes in the pinned product environment. Independent tests cover a hand-computed CUSUM oracle, exact reset behavior, invalid and nonfinite values, no future reads, seed leakage, calibration quantile and full-matrix row pairing. The result is synthetic evidence only and cannot establish behavior at a real mine.

Kill or rethink SREF if its complete held-out gate fails, if any test seed influences threshold selection, if missing input leaks across a reset, if coverage differs from the HGB reference, or if the result changes when the score calculation is independently recomputed. Do not revise the criterion after seeing results; a failed candidate is retained before a materially different candidate is considered.

## Checkpoint-identity revalidation

An adversarial provenance check found that the initially committed result recorded HGB digest `54acdb...`, while the benchmark's committed model manifest recorded `b5a2...`. The complete run was repeated with the manifest-matching HGB checkpoint and the manifest-matching Ridge checkpoint. All nonvolatile per-case counts, thresholds, aggregates, paired intervals and decisions matched exactly; the result artifact now records both correct checkpoint digests and remeasured resources. The runner now refuses any checkpoint whose digest or filename differs from its manifest beside the reference benchmark.
