# BS-6: Fault-Assisted Channel Diagnosis (FACD)

**Comparator correction, 2026-12-16.** The original report thresholded
signed HGB innovations and missed negative residuals. The corrected HGB
results and paired interval are recorded in [the audit](12_hgb_comparator_correction.md).
The FACD scores and failed resource gate are unchanged.

**Status: implemented; held-out statistical criteria pass, but the preregistered resource gate fails.** This is a supervised synthetic-data comparator, not a novelty claim, an accepted detector, or evidence of mine performance.

## Rationale and prior art

The existing benchmark's leading detector is trained on normal process histories and has a fixed point threshold. A distinct, practically meaningful comparison is whether explicit knowledge of *authored synthetic fault labels* can improve per-channel detection at the same false-alarm budget. Supervised process fault diagnosis is established prior art; the Tennessee Eastman challenge has a long fault-detection and diagnosis literature. The open-source `AIRI-Institute/fddbenchmark` project makes the dataset/dataloader/evaluator separation explicit and includes Tennessee Eastman based data. This experiment does not reproduce TEP, transfer its results, or claim a new classifier. It asks only whether the current authored simulator's injected fault families can be learned across random seeds.

The benchmark design will retain causal, pointwise predictions and strict disjoint fit/calibration/test seeds. This follows concerns documented in the TSB-AD benchmark about data integrity and measure reliability, and in recent methodological reviews about threshold leakage, point adjustment, and irreproducible comparisons. Primary references and code:

- TSB-AD, NeurIPS 2024 Datasets & Benchmarks: https://papers.neurips.cc/paper_files/paper/2024/hash/c3f3c690b7a99fba16d0efd35cb83b2c-Abstract-Datasets_and_Benchmarks_Track.html
- FDDBenchmark (AIRI Institute): https://github.com/AIRI-Institute/fddbenchmark
- Additional Tennessee Eastman simulation data, Rieth et al. (2017), DOI 10.7910/DVN/6C3JR1 (listed by FDDBenchmark); this artifact is not used in the OreBridge experiment.
- Methodological review: https://link.springer.com/article/10.1007/s10994-026-07183-y

These references support supervised process diagnosis and rigorous data/threshold separation. They do not establish that FACD is novel or that synthetic fault training transfers to a real concentrator.

## Preregistered protocol

1. **Fit block:** simulator seeds 71000–71015. Use all declared non-healthy fault families and severities 0.5, 1, 2, 4 with their injected per-channel truth labels. Include healthy scenarios for negative examples. No test-family labels or test values enter fitting. Group by seed; never split frames from one scenario across data partitions.
2. **Features:** at time `t`, use only the current and earlier observed frames, channel validity flags, robustly scaled per-channel deviations from training-normal channel location/scale, causal first differences and fixed-lag differences, and fixed authored conservation-factor residuals. Feature scaling and all model parameters are fit on the fit block. No latent truth, injected fault flag, family/severity identifier, future frame, or test result is a feature. Invalid rows remain invalid and cannot be classified as healthy.
3. **Classifier:** one deterministic CPU `HistGradientBoostingClassifier` binary model per channel with both positive and negative training labels, and fixed parameters before fitting. Fit rows are sampled deterministically and bounded to equal per-channel positive/negative counts with a fixed cap, so healthy duration cannot swamp rare positives. The simulator has no injected positive label for channels 0, 1, 4, 12, and 15; those channels emit a fixed zero probability/no-alarm and are reported as unmodeled, rather than fitting a degenerate one-class classifier. Any other channel without both classes is a hard fit refusal. Existing scikit-learn compiled CPU code is preferred over custom Rust/GPU/browser code for this offline research workload.
4. **Threshold calibration:** use only healthy scenarios on seeds 72000–72031. Select a single global threshold from pooled valid channel-frame probabilities by the conservative upper empirical quantile at false-positive budget 0.0159102. Freeze it before any held-out scenario is generated or scored. The method is not allowed to adapt thresholds per test family or severity.
5. **Held-out:** evaluate all 12 scenario families × four severities × seeds 73000–73015 exactly once. Match HGB predictions on the same point/channel validity mask. Never change features, class balance, model parameters, calibration quantile, family inclusion, or threshold after viewing any held-out row.
6. **Acceptance:** unchanged project gate: recall strictly greater than 0.8399375, pointwise FPR at most 0.0159102, and a positive lower endpoint for the paired 16-seed block-bootstrap 95% recall-difference interval (5,000 resamples, fixed seed 414). Coverage must equal the comparator mask; invalid points cannot count as correct negatives. Independently recompute every confusion count, threshold, coverage, and interval from per-case rows.
7. **Falsification:** compare with the existing normal-only HGB forecast arm, and with a fixed-seed permutation of the FACD training labels within each channel (same fit/calibration/test seeds and parameter budget). A binary supervised classifier cannot be meaningfully fit to a one-class all-normal label set; the normal-only control is therefore the established HGB arm, not a fake or degenerate classifier. Report per-family/severity results. If the full model's benefit does not depend on valid fault labels, fails any joint gate, or fails exact independent recomputation, the method is refuted for this benchmark.

## Alternatives, risks, and resources

Alternatives are (a) retain the current normal-only HGB detector (primary comparator); (b) PCA/Q/SPE with normal-only limits, established but less channel-specific; (c) a per-channel calibrated residual threshold, simpler but already represented by thresholding arms; and (d) a deep temporal model, rejected initially because it adds data appetite, tuning degrees of freedom and resource cost without a justified 16-channel need. FACD is itself an established classifier family, not a proposed algorithmic advance. Its differentiator is only a properly separated supervised-vs-normal-only experiment on the same authored process and alarm budget.

The synthetic simulator repeats known fault mechanisms across random seeds, so success can mean memorization of this generator's signatures. The normal healthy calibration block controls the alarm operating point but does not prove a real-world false-alarm guarantee. Missing/tag/unit/ordering faults are explicitly invalid and remain unscorable under the comparator mask; report those separately as quality-gate cases. The authored `delay` family is a negative control with no injected channel fault; it must not be falsely relabeled as a positive fault by the classifier.

The current environment's CPU scikit-learn implementation is the selected backend: per-channel boosted trees over 16-channel causal features; no new dependency, accelerator, network call, or production service. Expected feature storage is bounded by a small number of rows × (16 channels × fixed lag/quality features). Measure peak working set, fit time, threshold calibration time, per-scenario inference p95, and complete held-out run time. Preregister a 2 GiB working-set ceiling, 5-minute total offline runtime ceiling, and 10 ms per-scenario inference p95 ceiling. The latency allowance reflects up to 16 independent tree ensembles evaluated at each of 146 scored time steps; the benchmark is offline, so this is a workload feasibility gate, not a live monitoring SLA. Exceeding one makes the candidate infeasible, not an excuse to revise the protocol.

## Decision

This experiment is authorized by the existing open issue #35 gate. It must be evaluated before deciding whether any performance claim is warranted. Even a pass only establishes performance on this authored synthetic benchmark. Site data, unseen-fault evaluation, operator acceptance, and independent external replication remain absent.

## Frozen result and decision

The preregistered full matrix ran under Python 3.12.15, NumPy 2.2.6, SciPy 1.18.1, scikit-learn 1.9.1, and joblib 1.6.0. The HGB checkpoint SHA-256 matched the committed manifest. A separate first attempt with the system scikit-learn 1.5.2 was stopped and discarded before use; it is not the result below. The pinned run evaluates 12 families × four severities × 16 held-out seeds and includes a same-seed HGB replay and a label-permutation negative control.

| Arm | Point recall | Point FPR | Event F1 | TP | FP | FN | TN | Score p95/scenario |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| FACD supervised synthetic labels | 0.94222 | 0.01385 | 0.57123 | 30,151 | 24,181 | 1,849 | 1,721,867 | 16.984 ms |
| Frozen HGB forecast, corrected | 0.84766 | 0.01732 | 0.63715 | 27,125 | 30,233 | 4,875 | 1,715,815 | comparator |
| FACD with within-channel permuted fit labels | 0.04625 | 0.01788 | 0.21871 | 1,480 | 31,215 | 30,520 | 1,714,833 | 12.347 ms |

FACD's recall difference from the corrected same-block HGB was +0.09456 (paired 16-seed bootstrap 95% CI [+0.05800, +0.13450]); its point recall and FPR also clear the numerical acceptance limits. The label-permutation control collapses, which is consistent with the score depending on label alignment. However, FACD event F1 is materially lower than HGB's, and the candidate exceeds its preregistered 10 ms/scenario p95 limit (16.984 ms). The total run took 34.61 s and peak working set was 354,578,432 bytes, inside their respective ceilings. **The candidate fails the joint acceptance because the resource limit is binding; it is not accepted or eligible for app integration.** No threshold or test-seed configuration was changed after the run.

Independent verification reconstructed all 768 candidate, HGB and label-permutation case cells; all confusion totals, event totals, coverage and paired intervals; and the healthy-only threshold by a deterministic fit/calibration replay. The same-SHA code commit and checkpoint manifest were verified. The retained artifact is [`results/orebridge-facd-20261212.json`](results/orebridge-facd-20261212.json). The result is limited to the authored synthetic plant and the current injected fault families.

## Post-result implementation-profile experiment (preregistered 2026-12-13)

The statistical result, model, feature definition, fit/calibration/test seed groups, calibrated threshold, and acceptance limits above are frozen. A timing-only implementation study will check whether independent per-channel `predict_proba` calls can be scheduled concurrently without changing any score. This is an implementation feasibility study; it is not a new detection method and cannot establish novelty or superiority.

- **Question:** can channel-level CPU parallelism bring FACD's existing per-scenario inference p95 below the already-fixed 10 ms ceiling while preserving exact scores, coverage, thresholds, and all held-out counts?
- **Compared profiles:** the current sequential scorer with two native threads; channel-level `ThreadPoolExecutor` with 2, 4, or 8 workers and one native thread per worker. Each channel model, input matrix, model checkpoint and arithmetic are identical. The 4- and 8-worker profiles spend more CPU concurrency; that cost will be recorded, not hidden.
- **Performance-only selection block:** seeds 74000–74015, all authored families and severities, 768 scenarios. These seeds are disjoint from fit (71000–71015), calibration (72000–72031), and held-out acceptance (73000–73015). Do not read fault labels or compute detection metrics for profile selection. Run every profile twice over the same deterministic scenario order, reversing the profile order on the second repetition to reduce order effects; report per-profile p50/p95, total wall time, maximum resident set, actual worker/native-thread limits, and failures.
- **Correctness gate:** every finite probability must be bitwise identical to the sequential profile on the performance-only block. No missing or nonfinite input may be converted to a numeric score. A mismatch rejects the profile.
- **Selection rule:** choose the lowest-concurrency profile whose two performance-block p95 observations are both at most 10 ms and whose peak working set and total experiment time remain under the existing 2 GiB and 300 s ceilings. If none qualifies, retain the negative resource result and do not relax the limits.
- **Frozen confirmation:** after selecting one profile, run the unchanged 73000–73015 held-out matrix once, without inspecting its results to change the profile. Independently recompute all 768 rows, score identity, threshold, confusion counts, coverage, paired interval, and resource gate. Acceptance still requires the original statistical criteria plus the unchanged resource gate. Report the original and new measurements; do not replace or erase the first failed run.

This profile experiment cannot make FACD a proposed advance: the classifier family is established prior art. Even if its exact scorer clears the resource gate, issue #35 remains open until the required beyond-state method evidence and all other acceptance conditions are met.

### First profile screen: diagnostic only

The first 768-scenario screen completed on the frozen FACD checkpoint and the score-profile implementation. It used the performance-only seeds above; no fault labels or detection metrics were read. All four profiles produced bitwise-identical 768×160×16 score arrays on both repetitions. The common SHA-256 of the ordered score arrays was `1e8645fedd5eadc46d184ab04b27aa724788fbda3392da100e3d178b0faeb64a`.

| Profile | p95 run 1 (ms) | p95 run 2 (ms) | scoring wall run 1/2 (s) | exact score match |
|---|---:|---:|---:|---|
| Sequential, 2 native threads | 36.435 | 35.319 | 27.85 / 24.52 | yes |
| 2 channel workers, 1 native thread each | 54.271 | 61.737 | 37.73 / 23.54 | yes |
| 4 channel workers, 1 native thread each | 91.431 | 30.870 | 42.12 / 18.67 | yes |
| 8 channel workers, 1 native thread each | 45.771 | 39.251 | 32.19 / 28.19 | yes |

The run took 249.21 s end to end with a 348,626,944-byte peak working set, within the 300 s and 2 GiB ceilings. However, measured system CPU load was 76% at start and 77% at end, and every p95 exceeded 10 ms. The observed profile ordering was unstable, with the 4-worker p95 moving from 91.431 to 30.870 ms. The raw report is [`results/orebridge-facd-score-profile-20261213.json`](results/orebridge-facd-score-profile-20261213.json); it includes package versions, power scheme, checkpoint SHA, run timing, exact score digests, and SHA-256 fingerprints for the exact working-tree source files used. The recorded base commit is `2454731`; the source-file fingerprints bind the measurement to the implementation subsequently committed in this PR.

No profile was selected and no held-out confirmation was run. This first screen is diagnostic evidence under a heavily loaded host, not target-device acceptance. Before choosing a backend, repeat the same frozen performance block twice with start/end system CPU load at or below 20%, record the host state for each repetition, and require the unchanged 10 ms p95 criterion. Do not use the held-out block to choose a profile. The FACD statistical result and its failed initial resource gate remain unchanged.
