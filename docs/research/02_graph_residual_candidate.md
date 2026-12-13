# BS-2 Graph-Conditioned Residual Coherence: predeclared test and result

Status: **refuted on the authored-synthetic OreBridge benchmark**. No industrial-site or novelty claim follows.

## Research question and prior art

The failed TASC result motivated a narrower test: can the existing causal HGB forecast residual be improved by conditioning each residual on channels connected by the authored conservation factors? Graph Neural Network-Based Anomaly Detection (GDN) learns inter-sensor structure to predict normal behavior and diagnose deviations ([Deng and Hooi, AAAI 2021](https://arxiv.org/abs/2106.06947)). GSC-MAD combines variable prediction errors with changes in learned propagation structure and includes a chemical-industry case ([IEEE Transactions on Industrial Informatics, 2024, DOI 10.1109/TII.2023.3347000](https://doi.org/10.1109/TII.2023.3347000)). These are prior art, not replications or results on OreBridge's synthetic matrix.

Credible alternatives were: (1) reproduce a published GDN implementation, which requires a substantially larger training/model pipeline and is not automatically comparable to this 16-channel authored graph; (2) graph-structure-change detection, which asks for changing inferred propagation and a suitable ground-truth graph sequence not present in the frozen benchmark; (3) dense covariance/Mahalanobis residual scoring, which would test all-channel correlation but not the authored topology hypothesis; and (4) the existing TASC robust constrained projection, whose negative outcome is already retained. BS-2 selected per-channel factor-neighbor Ridge conditional residuals because they directly falsify whether the authored factor graph contributes signal at low implementation and inference cost. This is not claimed novel.

## Frozen method and acceptance

For each channel `i`, fit a Ridge predictor (alpha 1, SVD solver, intercept) from the signed, channel-normalized one-step HGB residuals of channels sharing any authored conservation factor. Use seeds 300–303 for fit, 304–307 for threshold calibration, and the untouched 1000–1015 seeds for test. Score each channel with the maximum of its marginal and conditional residual magnitude, calibrated at the 0.995 higher empirical quantile. Compare the factor graph against an empty identity graph and a seeded degree-preserving edge-swap graph. No test-seed tuning; rejected inputs are not made healthy by imputation.

Before running this candidate, the SDD fixed the gate at pointwise recall strictly above 0.8399375, pointwise FPR no greater than 0.0159102, and a paired 16-seed block-bootstrap 95% lower bound for recall gain greater than zero. These values are the frozen HGB forecast arm on the same published matrix. This preserves the operating point instead of allowing an after-the-fact threshold to select a win.

## Reproducible evidence

Environment: Python 3.12.15, NumPy 2.2.6, SciPy 1.18.1, scikit-learn 1.9.1, joblib 1.6.0. HGB checkpoint SHA-256: `b5a2f385c766f696bf6717bce94ec4e7927c65f987adf2767fe226d9dfdfc5fa`, matching `data/derived/state-model.json`. Held-out matrix: 12 families × 16 test seeds × 4 severities; 1,778,048 comparable channel-points and 16,000 explicitly unscorable points. Paired bootstrap uses 5,000 resamples, seed 414, with whole test seeds kept as blocks.

| Variant | TP | FP | FN | TN | Recall | FPR | Event F1 | Incremental scoring p95 per scenario |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Forecast reference | 26,878 | 27,780 | 5,122 | 1,718,268 | 0.83994 | 0.01591 | 0.6684 | same published arm |
| BS-2 factor graph | 26,240 | 30,759 | 5,760 | 1,715,289 | 0.82000 | 0.01762 | 0.6710 | 0.307 ms |
| Empty graph | 27,144 | 28,625 | 4,856 | 1,717,423 | 0.84825 | 0.01639 | 0.6632 | 0.072 ms |
| Degree-preserving permutation | 27,256 | 34,495 | 4,744 | 1,711,553 | 0.85175 | 0.01976 | 0.6607 | 0.377 ms |

The factor-conditioned candidate misses the recall reference and exceeds the false-positive cap. Its paired recall difference is -0.0199375 with 95% CI [-0.0256563, -0.0143750]. The topology ablations do not rescue the method; the permuted graph also increases false alarms. Therefore BS-2 fails its predeclared gate. The complete per-scenario confusion counts and ablations are retained in [`results/orebridge-gcrc-20261212.json`](results/orebridge-gcrc-20261212.json).

## Measurement and resource interpretation

The full matrix run took 15.76 s end-to-end on the current Windows host, excluding HGB training; measured peak working set was 351,510,528 bytes. Incremental score p95 was 0.307 ms per 160-step scenario for the factor graph, 0.072 ms for identity, and 0.377 ms for the degree-preserving permutation; it excludes HGB inference, which is shared with the reference arm. C is fixed at 16 and the authored graph's maximum degree is 4, so the local regressions have at most four predictors. The fitted experiment stores only per-channel coefficients/intercepts; no GPU, browser runtime, or new native dependency is warranted for this rejected candidate. These are local synthetic-protocol measurements, not a production latency guarantee.

### Checkpoint-identity revalidation

An adversarial provenance check found that the initially committed result recorded HGB digest `54acdb...`, while the benchmark's committed model manifest recorded `b5a2...`. The complete run was repeated with the manifest-matching checkpoint from the pinned software release. All nonvolatile per-case counts, thresholds, aggregates, paired intervals and decisions matched exactly; the result artifact now records the correct checkpoint digest and remeasured resources. The runner now refuses any checkpoint whose digest or filename differs from the manifest beside the reference benchmark.

The complete result is generated by `python data-pipeline/run.py gcrc-experiment --models-root <external-model-root> --output data/derived`, after the exact pinned training stage has created `forecast-model.joblib`. `data/derived/benchmark.json` must be the complete frozen matrix; the runner rejects partial or leaked seed groups.
