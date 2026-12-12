# TranAD published-method comparator: preregistration

Status: **implemented and measured; failed the preregistered joint gate**. Tracked by [issue #37](https://github.com/fsantibanezleal/OreBridge/issues/37), under beyond-method gate [issue #35](https://github.com/fsantibanezleal/OreBridge/issues/35). The exact 768-case result is retained in [`results/orebridge-tranad-20261212.json`](results/orebridge-tranad-20261212.json).

## Literature and implementation review

TranAD (Tuli, Casale and Jennings, PVLDB 15(6), 1201–1214, 2022, [DOI 10.14778/3514061.3514067](https://doi.org/10.14778/3514061.3514067)) is a published multivariate time-series anomaly detector. The paper specifies causal prefix and local-window context, two transformer encoders/decoders, residual-focus self-conditioning, an evolving adversarial objective and a MAML step. It evaluates on public telemetry/industrial datasets; those results do not establish mining or OreBridge performance. The paper specifies window size 10, one encoder layer, 64 feed-forward hidden units and dropout 0.1; attention heads equal the data dimension. Its threshold method is POT, which is unsuitable for direct substitution into this product's fixed, disjoint calibration protocol.

The authors' supplementary repository, [imperial-qore/TranAD](https://github.com/imperial-qore/TranAD), is BSD-3-Clause and is pinned for review at commit `7ffb98d0c18189cc3d9ab732b4cb0278200a0af0`. Its README calls the code a refactored reproduction and warns that its bundled baseline implementations may not match the original ones. Inspection of `src/models.py` and `main.py` shows a 10-step local-window two-decoder implementation; the public training path does not perform the paper's MAML update. The official installation documents PyTorch 1.8.1 CPU, which predates this product's Python 3.12 environment. This experiment therefore implements a documented, CPU-only **TranAD released-code-derived comparator**, not a claim of exact paper reproduction: it uses the released 10-step self-conditioning architecture and objective structure, discloses deviations, and does not import the legacy project or its unrelated DGL-based models.

Alternatives considered: keep only HGB/Ridge (no current transformer comparator); port all official repository dependencies and dataset loaders (unnecessary and incompatible with this synthetic contract); implement a fresh full-prefix/MAML variant (would be a different, under-specified adaptation and materially more costly). We choose the narrow, inspectable released-code-derived arm, using PyTorch `2.15.0` CPU in a separate optional environment. The dependency is not added to the public app/runtime. PyPI's CPython 3.12 Windows wheel is 126,738,207 bytes; measure install, model, and run costs before deciding whether to retain the optional path.

## Frozen implementation and data protocol

- Input is the same 16-channel authored reference plant. Each inference example is the trailing 10-point window available at timestamp `t` and target point at `t`; no point after `t` is read. Training windows are assembled independently within each healthy scenario; no window crosses a scenario boundary.
- The network has a 32-dimensional (2×16) representation, 16 attention heads, one transformer encoder and two transformer decoders, sinusoidal position encoding, 16-unit feed-forward blocks, dropout 0.1, and sigmoid channel reconstruction. Phase two conditions on squared phase-one reconstruction error. These released-code-derived dimensions (including 16-unit feed-forward) intentionally follow the inspected implementation, not the paper's 64-unit paper configuration.
- Use only healthy synthetic scenarios with training seeds 100–107 for fitting, healthy seeds 200–203 for checkpoint selection, and healthy seeds 304–307 for threshold calibration. Test only the frozen 12-family × 4-severity × 16-seed (768-case) matrix with seeds 1000–1015. Fit channel min/max on training seeds only; preserve out-of-range test values rather than clipping. Use explicit validity masks, exclude unscorable channel-times from metrics, and report coverage. No test-set POT fit, point adjustment, test tuning, or fault labels enter training or calibration.
- Score the current sample by the mean of the two phase-wise per-channel absolute reconstruction errors, consistent with the reported two-stage scoring principle. Select one fixed per-channel threshold from the predeclared 0.995 higher empirical quantile of the disjoint normal calibration residuals. No threshold is selected to optimize held-out labels.
- Seed model initialization, data shuffling, and CPU thread count; record exact package/platform, all seeds, checkpoint digest, input count, train/validation losses, threshold source and every per-case confusion count. Preserve all numerical results, including failures.

## Acceptance and resource contract

The primary SOTA comparison is the current HGB forecast result: recall `0.8399375`, pointwise FPR `0.0159102`. Also report paired comparisons against Ridge and every existing eligible arm in the pinned benchmark. Report recall, FPR, precision, event F1, detection delay, case-level counts, scored/invalid coverage, and paired 16-seed block-bootstrap confidence intervals (5,000 resamples, RNG seed 414). A comparator may be called better under the existing joint gate only if recall is strictly above `0.8399375`, FPR is at most `0.0159102`, and the paired recall-gain 95% CI lower endpoint exceeds zero. A failure is a valid result and does not relax the gate or satisfy the separate beyond-method acceptance.

Measure fitting wall time, full 768-case inference wall time, p50/p95 per-scenario inference, peak working-set bytes, checkpoint size and CPU thread count in the pinned environment. The experiment budget is 2 GiB peak process memory, 10 minutes training, 10 minutes complete held-out run, and no GPU/network access after dependency installation. Fail closed if memory, data-separation, deterministic replay, finite-score, complete-matrix, or independent-recalculation checks fail. These are workstation acceptance limits, not a production SLA.

The report must explicitly state that the artificial scenarios cannot verify field efficacy, causal diagnosis, live telemetry quality, or a global state-of-the-art ranking. A comparator passing this gate would still not constitute the required beyond-method advance.

## Implementation deviations and measured result

The preregistered matrix was evaluated once after implementation. The released-code-derived CPU arm uses a deterministic five-epoch AdamW fit (`lr=1e-4`, `weight_decay=1e-5`, batch 128) and selects the lowest healthy validation loss over seeds 200–203. Gradient norm clipping at 10 was added as an implementation safeguard, which is a deviation from the published/released description and is recorded rather than hidden. The released code uses its second reconstruction at evaluation; this comparator instead averages the two current-point absolute reconstruction errors, matching the paper's two-phase scoring definition. No MAML update or full-series prefix encoder is claimed; this is the inspected public released-code-derived local-window variant.

| metric | result | gate/reference |
|---|---:|---:|
| recall | 0.324031 | strictly above 0.839938 |
| pointwise false-positive rate | 0.017515 | at most 0.015910 |
| precision | 0.253205 | descriptive |
| event F1 | 0.412624 | descriptive |
| recall delta vs HGB | -0.515906 | improvement required |
| paired 16-seed recall-delta 95% CI | [-0.598970, -0.417999] | lower endpoint > 0 |
| evaluated points | 1,778,048 | HGB has identical coverage |
| unscorable points | 16,000 | excluded by the shared validity mask |
| fit time | 3.38 s | 5 epochs; CPU, 2 threads |
| 768-case inference time | 26.09 s | CPU, 2 threads |
| per-scenario inference p95 | 24.38 ms | final all-arm run on this workstation |
| peak process working set | 459,632,640 bytes | 2 GiB limit |
| checkpoint size | 122,925 bytes | external reproducibility artifact |

The comparison matrix includes the separately trained Ridge arm (recall 0.920438, FPR 0.029211), TASC (0.341906, 0.008882), the HGB forecast, thresholds, WLS, robust reconciliation and all TASC ablations. TranAD's paired recall difference is -0.596406 against Ridge (95% CI [-0.648252, -0.537372]); it is also materially below HGB. It exceeds the threshold-only and WLS recall in paired comparisons, but its FPR is higher than the threshold baseline and it fails both parts of the HGB joint gate. Complete metrics and all nine paired intervals are in the result JSON.

Independent recalculation verified the 768 unique rows, disjoint seed groups, confusion totals, all nine paired intervals and exact first-case replay from the saved checkpoint. The final all-arm run took 18.61 s total (13.33 s inference), with 24.38 ms per-scenario inference p95 and 459,632,640-byte peak working set. Two earlier identical primary-result runs took 38.49 s and 27.84 s total, indicating workstation latency variation; use the final run as the reproducible acceptance record, not as a production SLA. This is a negative synthetic result, not a field-performance conclusion. The external model checkpoint is retained at `D:\_Data\OreFlow\training\orebridge-tranad-20261212\tranad-model.pt`; SHA-256 `ade716ed973330726dbcdde54ab9ce09a5b4627bf1127269d9dc0822f593cdf8`.

Run the pinned offline training and full comparison with:

```powershell
$env:PYTHONPATH = 'data-pipeline'
& 'D:\_Data\OreFlow\training\orebridge-tranad-20261212\.venv-tranad\Scripts\python.exe' -m pipeline.stages.tranad_experiment `
  --reference data/derived/benchmark.json `
  --learned-reference data/derived/learned-comparison.json `
  --output docs/research/results/orebridge-tranad-20261212.json `
  --checkpoint 'D:\_Data\OreFlow\training\orebridge-tranad-20261212\tranad-model.pt'
```

Then run `scripts/verify_tranad_artifact.py` with the same result, both reference files and checkpoint paths. It recalculates the comparisons independently and replays the first held-out scenario.
