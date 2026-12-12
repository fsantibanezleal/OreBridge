# BS-6: Fault-Assisted Channel Diagnosis (FACD)

**Status: preregistered; no implementation or held-out result yet.** This is a supervised synthetic-data comparator, not a novelty claim, an accepted detector, or evidence of mine performance.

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
| Frozen HGB forecast on same new seeds | 0.62331 | 0.00721 | 0.74128 | 19,946 | 12,583 | 12,054 | 1,733,465 | comparator |
| FACD with within-channel permuted fit labels | 0.04625 | 0.01788 | 0.21871 | 1,480 | 31,215 | 30,520 | 1,714,833 | 12.347 ms |

FACD's recall difference from the same-block HGB was +0.31891 (paired 16-seed bootstrap 95% CI [+0.30553, +0.33156]); its point recall and FPR also clear the numerical acceptance limits. The label-permutation control collapses, which is consistent with the score depending on label alignment. However, FACD event F1 is materially lower than HGB's, and the candidate exceeds its preregistered 10 ms/scenario p95 limit (16.984 ms). The total run took 34.61 s and peak working set was 354,578,432 bytes, inside their respective ceilings. **The candidate fails the joint acceptance because the resource limit is binding; it is not accepted or eligible for app integration.** No threshold or test-seed configuration was changed after the run.

Independent verification reconstructed all 768 candidate, HGB and label-permutation case cells; all confusion totals, event totals, coverage and paired intervals; and the healthy-only threshold by a deterministic fit/calibration replay. The same-SHA code commit and checkpoint manifest were verified. The retained artifact is [`results/orebridge-facd-20261212.json`](results/orebridge-facd-20261212.json). The result is limited to the authored synthetic plant and the current injected fault families.
