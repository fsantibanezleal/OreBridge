# BS-7 Causal Channel Temporal Factorizer

**Comparator correction, 2026-12-16.** The original HGB comparison used
signed innovations. The [corrected audit](12_hgb_comparator_correction.md)
uses absolute residuals and supersedes the HGB recall and paired interval.
The CCTF false-positive and permutation failures remain unchanged.

**State:** preregistered candidate evaluated; rejected by its frozen statistical gates
**Registered:** 2026-12-13  
**Issue:** [OreBridge #35](https://github.com/fsantibanezleal/OreBridge/issues/35)  
**Purpose:** test a falsifiable synthetic candidate against the unchanged HGB reference; not a field detector or a novelty claim. Install the exact offline experiment stack from `requirements-cctf.txt`; none of these dependencies enter the public app bundle.

## 1. Research question and limits

Can a small, shared causal temporal encoder over per-channel measurements, observation quality and authored process-factor residuals detect more injected channel-fault points than the frozen HGB forecaster at the same false-positive rate, while staying inside OreBridge's fixed inference and memory envelope?

The existing BS-6 FACD trains independent HistGradientBoosting classifiers on per-frame features. It passes the preregistered recall/FPR/paired-interval tests on its held-out block but fails the 10 ms/scenario resource limit and has lower event F1 than HGB. BS-7 changes the model class and input use materially: one shared temporal encoder learns cross-channel evolution from causal sequences. It does not change the benchmark gate or imply mine performance.

The fault generator is authored synthetic code. The known labels, stable amplitudes and fixed 16-channel graph make this a narrow falsification environment; a positive result cannot establish field validity, robustness to unmodeled faults, generalization to a new plant, or global scientific priority.

## 2. Prior art and reproducibility boundary

- Miraliakbar, Ma and Jiang, **FARM**, 2025, [arXiv:2504.01276](https://arxiv.org/abs/2504.01276): eCDF statistical process monitoring with an FAR-controlled operating point, followed by diagnosis from covariance windows mapped to a Riemannian tangent space and an SVM. It demonstrates that hierarchical detection and diagnosis, false-alarm targets, and covariance geometry are established prior art. It uses the Tennessee Eastman process (41 measured and 12 manipulated variables) and a staged detection/patience/window protocol. Its results are not interchangeable with OreBridge's pointwise 16-channel, authored-synthetic benchmark. No FARM code is copied or claimed as reproduced.
- **RBC-AD**, 2026, [DOI 10.1080/09540091.2026.2707826](https://doi.org/10.1080/09540091.2026.2707826): a causal temporal convolution/attention forecast, frequency deviation, calibrated score fusion and conformal three-state/FAR decisioning on run-partitioned Tennessee Eastman data. It establishes that temporal convolution, spectral scoring and conformal false-alarm control are not individually novel. Its event stream and TEP scores are not matched evidence for OreBridge.
- Zhao et al., 2024, **LSTM and attention for TEP fault diagnosis**, [DOI 10.1002/cjce.25460](https://doi.org/10.1002/cjce.25460): establishes temporal deep fault-diagnosis prior art. Its bidirectional sequence architecture is not an admissible causal online implementation for this candidate; no result transfers across datasets or splits.
- The public [KitchinHUB/tep-manuscript repository](https://github.com/KitchinHUB/tep-manuscript) is a TEP benchmarking/code reference, not OreBridge training data or a compatible evaluation protocol. No source code or third-party data are imported by this candidate.

These sources falsify a claim that CCTF is new because it uses a CNN, cross-channel learning, a fault classifier, process factors, or a false-alarm threshold. The proposal is retained only as an OreBridge-specific empirical candidate whose combination of causal channel-time encoding, explicit validity refusal and the authored conservation features must prove useful on the frozen benchmark. A passing result would be described as a synthetic benchmark improvement, not global novelty, state-of-the-art generally, or mine efficacy.

## 3. Frozen algorithm

### 3.1 Inputs and data semantics

For each scenario with 16 channels and 160 time steps, construct the same 75 causal inputs as FACD:

1. 16 healthy-fit-normalized observation levels `z_i(t)`;
2. 16 valid-only first differences `z_i(t)-z_i(t-1)`;
3. 16 valid-only four-step differences `z_i(t)-z_i(t-4)`;
4. 11 authored conservation-factor residuals `A z(t)`;
5. 16 explicit validity indicators.

Centers and scales are fitted only on valid healthy samples in the fit split. Invalid values are replaced with the fit center before normalization and their differences are zeroed unless every sample in the difference is valid. A valid observation must be finite. No latent truth, future sample, family name, seed, severity or fault mask enters inference. The validity mask is carried to the scorer so an invalid channel is unscorable, never silently called healthy. Any output channel with no positive labels in fit data is a fixed no-alarm output.

### 3.2 Temporal model and training

Input tensor order is `(batch, 75, time)`; output is `(batch, 16, time)` logits. The model is a single shared CPU PyTorch network:

- causal left-padded `Conv1d(75, 16, kernel=3, dilation=1)`;
- GELU;
- causal left-padded `Conv1d(16, 16, kernel=3, dilation=2)`;
- GELU;
- pointwise `Conv1d(16, 16, kernel=1)` and sigmoid at scoring;
- no symmetric padding, bidirectional layer, temporal normalization, attention cache, or whole-trajectory statistic.

Its receptive field is seven samples. For output time `t`, changing any input after `t` must not change that output. Loss is binary cross-entropy-with-logits, evaluated only where the channel is valid and normalized by the count of valid channel-points. Per-channel positive weight is `min(negative_count / positive_count, 30)` on fit data; a zero-positive channel has no fitted head. Use AdamW (`lr=0.001`, `weight_decay=0.0001`), batch size 32 complete scenarios, 20 fixed epochs, gradient norm clip 1.0, no early stopping, fixed PyTorch/NumPy seed 417/414, one CPU thread, and deterministic algorithms. Model architecture, epoch count and optimizer are not tuned after scoring.

### 3.3 Preimplementation cost estimate (not a measurement)

The model has approximately 4,672 float32 parameters (about 18.7 kB for weights). For one 160 × 75 scenario, the two temporal convolutions and output projection require approximately 0.74 million multiply-accumulates; the frozen 768-scenario held-out matrix therefore requires about 0.57 billion forward multiply-accumulates, excluding framework overhead. One contiguous float32 feature tensor is about 48 kB/scenario; training activations and PyTorch runtime dominate the model file. For a batch of 32, each 16 × 160 hidden activation is about 0.31 MiB. These arithmetic and tensor-size estimates are not runtime or memory results. End-to-end p50/p95/p99, host load, input materialization/copies, working set and total fit/test duration must be measured on the named CPU environment. The 10 ms/scenario and 2 GiB limits remain acceptance caps; the run also has the 300 s total cap.

### 3.4 Calibration, held-out comparison and gates

- Fit scenario seeds: 81000–81015, comprising one healthy scenario per fit seed plus each nonhealthy family at all four severities.
- Threshold-calibration seeds: 82000–82031, healthy only.
- Test seeds: 83000–83015, all 12 registered families (including healthy) and all four severity slots, matching the existing 768-case method harness. The harness repeats each seed's healthy scenario in all four severity slots; preserve this same repetition in CCTF and HGB rows for exact protocol comparability. Do not generate this block until the preregistration and code are committed and the feature/runtime preflight is accepted.
- Choose one global probability threshold from valid healthy calibration points at the fixed FPR target 0.0159102, using the existing finite-sample higher-order statistic rule. Use strict `score > threshold` consistently.
- Compare on the same test rows and identical validity masks with both the unchanged manifest-matched HGB checkpoint and the strongest prior learned arm, FACD. FACD is retrained only on its already frozen fit block (71000–71015) and calibrated only on its already frozen healthy block (72000–72031); CCTF test seeds are disjoint from the earlier FACD holdout. Retain all family, severity, channel, event, coverage, delay and false-alarm counts. Report paired seed-block bootstrap intervals against both comparators, not row-independent intervals.

Acceptance requires **all** of: recall strictly greater than 0.8399375 and the measured FACD and HGB recall on the same frozen CCTF test cells; point FPR at most 0.0159102; paired 16-seed block-bootstrap 95% lower recall-difference bounds above zero against both FACD and HGB; label-permutation negative-control recall at most 0.05; exact-comparator/checkpoint provenance; end-to-end scoring p95 at most 10 ms per scenario; peak process working set at most 2 GiB; and total fit/calibration/test/control runtime at most 300 seconds. Measure CPU load before and after the resource run; both boundaries must be at most 20% for a resource result to count. A loaded run remains diagnostic and cannot establish feasibility. A single failed gate refutes CCTF for this benchmark; never tune against the test block.

## 4. Falsification and independent recomputation

1. Label permutation within each fit channel, followed by its own healthy-only calibration, must collapse held-out recall toward chance; predeclared pass is pooled point recall ≤ 0.05. If it exceeds 0.05, audit leakage and reject the candidate.
2. Time-order shuffle with unchanged marginal values tests whether temporal order contributes. This is an ablation, not a replacement candidate.
3. Remove the 11 conservation residual inputs while retaining all other inputs to test whether the authored process factors contribute.
4. Perturb only future inputs after a chosen time and assert bitwise-identical logits at and before that time.
5. Independently recompute finite masks, threshold, confusion counts, per-seed recall, FPR, paired interval and aggregate recall from preserved case-level output. Recompute is a separate implementation, not a second call to the candidate's aggregator.
6. Compare model parameters, optimizer, model file, environment lock, HGB manifest, code SHA and raw-result SHA. No silently refitted HGB or replaced checkpoint.

Preserve failed results with their manifests and case rows. If the 20-epoch candidate exceeds any runtime or memory cap, do not reduce epochs, shrink the network or change the gate after observing held-out outcomes; specify a materially new candidate with fresh seed blocks instead.

## 5. Alternatives and implementation decision

| Alternative | Strength | Rejection or comparison rule |
|---|---|---|
| Existing per-frame HistGradientBoosting / FACD | Strong tabular baseline; FACD passed its statistical gate | Keep fixed as comparator; do not change its checkpoint or threshold. |
| Sparse logistic / linear classifier on the same 75 features | Small memory and fast scoring; transparent coefficients | Cannot represent temporal order or nonlinear interactions without adding hand-selected features; run as a fixed non-accepted comparator only if resources permit. |
| Causal LSTM or attention encoder | Rich temporal dependencies; direct temporal process prior art exists | More state, matrix operations and fitting cost for 160-step sequences; not chosen because a small causal convolution gives a fixed, inspectable receptive field. FARM/TEP results are not evidence for OreBridge. |
| Causal PyTorch 1D convolution on CPU | Existing pinned research dependency; small local sequence, no GPU transfer, direct tensor model and causal padding | Selected for this candidate; measure imports/startup, data copies, CPU thread count, inference p50/p95/p99, host load, peak working set and full run time. |
| Rust/C++ native scorer | Could reduce interpreter overhead | Rejected before evidence: introduces build/binding and distribution costs; benchmark Python CPU first and only port if a measured profile isolates a bottleneck. |
| GPU/CUDA | Parallel tensor execution | Rejected before evidence: model and sequence are small; host/device transfer, warm-up and synchronization may exceed computation. No GPU is assumed available in browser/static delivery. |
| Browser/WASM | In-browser inference | Not relevant to the current offline benchmark method gate; would add model download and UI execution work. The public app consumes pinned evidence artifacts, not a new in-browser classifier. |

This alternative matrix is an engineering hypothesis, not a speed result. Only recorded benchmark evidence can confirm the choice.

## 6. Frozen evaluation outcome (2026-12-15)

The preregistered run was executed once against all frozen seed blocks without changing the method or thresholds after seeing held-out values. The raw case-level output is `results/orebridge-cctf-20261215.json`; the model and FACD comparator artifacts are the sibling `.pt` and `-facd.joblib` files. The independent verifier `scripts/verify_cctf_artifact.py` recomputed the persisted artifact and passed schema/provenance validation. The JSON SHA-256 is `baec7e457c1d145e69894486e83eded7f14836e0061435f732c5238469f4606b`; model SHA-256 is `bd000a4ab0ec3dffd3e463ee183a9dad56a8afbb53289f6a10a04ec392018065`; FACD comparator SHA-256 is `ba9b49ac7df27a05399205bda7763aa738e5c42c1a8857983baba7e4ae0022fc`.

| Measure | CCTF | Frozen threshold / comparator | Result |
|---|---:|---:|---|
| Point recall | 0.971250 | > 0.8399375 | Pass |
| False-positive rate | 0.0213622 | ≤ 0.0159102 | **Fail** |
| Paired 16-seed recall gain vs HGB | +0.154656 | lower 95% bound > 0 | Pass; corrected HGB recall 0.816594 |
| Paired 16-seed recall gain vs FACD | +0.014875 (95% CI 0.005375 to 0.025438) | lower 95% bound > 0 | Pass; FACD recall 0.956375 |
| Label-permutation recall | 0.0538125 | ≤ 0.05 | **Fail** |
| Inference p95 / peak working set / run time | 1.450 ms/scenario / 610,754,560 bytes / 69.287 s | ≤ 10 ms / ≤ 2 GiB / ≤ 300 s | Pass |
| CPU load before / after | 10.6% / 13.1% | each ≤ 20% | Pass |

The candidate is **not accepted**: both the false-positive-rate gate and label-permutation negative control fail. Its code is excluded from the public app and no field, superiority, or novelty claim follows. These failures stand as the result for this preregistration; do not tune against these test seeds. Any further candidate requires a materially different, preregistered design and fresh held-out seeds.

## 7. Requirements and outputs

Implementation follows `tests/test_cctf.py` and `scripts/verify_cctf_artifact.py`. The frozen run writes a raw JSON result and sibling PyTorch state bundle to the requested output path; both files must be persisted with exact inputs, seed blocks, masks, thresholds, comparator, acceptance results and SHA-256 provenance. A result must be independently schema-validated and bind code SHA, model SHA, split, data provenance and resource environment. The app must not consume the candidate or show it as accepted unless all gates pass and it is promoted by a separately validated PR. Public observations remain synthetic; no live plant claim follows from this experiment.

## 8. Post-evaluation prior-art review (2026-12-15)

This review was added after the frozen CCTF result to update the research boundary. It does not change the candidate, thresholds, test seeds, or acceptance decision.

| Work | Evidence relevant to CCTF | Boundary for OreBridge |
|---|---|---|
| Peng et al., 2026, [TopoCausFormer / TCF-STAE](https://doi.org/10.1016/j.jprocont.2026.103808) | Combines causal and topology priors with graph-embedded spatiotemporal representation and transformer-based fault diagnosis. | Confirms that causal topology plus learned temporal representation is active, direct prior art. The publisher record describes its own industrial-process evaluation; it does not establish performance on OreBridge's synthetic channel-point gate. |
| Lv et al., 2025, [unified Granger causal discovery and fault diagnosis](https://doi.org/10.1016/j.compchemeng.2025.109028) | Jointly learns nonlinear Granger relationships and uses them for detection, root-cause diagnosis and fault-propagation tracing; evaluates synthetic, CSTR and real CCR data. | Establishes prior art for causal discovery integrated with detection and diagnosis, including propagation explanations. Its reported process results are not a matched OreBridge benchmark. |
| Shen et al., 2025, [GVAR with LSTM-GAT root-cause diagnosis](https://doi.org/10.1016/j.cherd.2025.07.041) | Builds and fuses prior-informed generalized VAR graphs, then applies LSTM-GAT and graph pruning for root-cause diagnosis. | Establishes prior art for graph-informed temporal learning and root-cause localization; TEP results do not transfer to OreBridge's fixed synthetic gate. |

Together with the earlier FARM, RBC-AD, temporal-diagnosis and MTCD sources in Section 2, these papers rule out broad novelty claims based on causal graphs, topology priors, temporal convolution or recurrent encoders, graph attention, false-alarm control, reconstruction, or propagation tracing alone. The paper abstracts and publisher records were reviewed; this update does not claim independent reproduction or a full-text/code audit where those materials were not available.

**Decision:** CCTF remains rejected because its preregistered false-positive and label-permutation gates failed. Do not tune it against the frozen test block or describe it as accepted, novel, field-valid, or superior. No replacement method is selected by this literature scan. A future candidate must state a narrower, falsifiable gap against these alternatives, identify the evidence/data it can lawfully use, freeze matched baselines and fresh seeds before implementation, and retain all resource and negative-control gates. If no defensible gap and suitable evidence are found, the correct result is to retain classical methods and document the limitation rather than invent another algorithm.

## 9. Current prior-art and implementation search (2026-12-15)

This targeted search updates the decision above; it does not retroactively tune CCTF or alter its frozen evaluation. The search prioritized publisher/arXiv records for the primary methods, then checked public repositories for executable reference code.

| Work or implementation | Verified method/evidence | OreBridge implication |
|---|---|---|
| Diallo, Homri and Dantan, 2025, [false-alarm comparison of conformal and classical thresholds](https://doi.org/10.1016/j.jprocont.2025.103495) | The publisher reports comparisons of marginal and conditional conformal thresholds with PCA/autoencoder thresholds on two Tennessee Eastman datasets. Conditional methods quantify false-alarm uncertainty and, with enough calibration data, can stay below their predefined risks at some loss of detection. | False-alarm-controlled calibration is established prior art. It is not a new contribution by itself. Different operating regimes and small calibration sets remain material risks for OreBridge's 16-channel synthetic replay.
| [RBC-AD, 2026](https://doi.org/10.1080/09540091.2026.2707826) | The article describes a causal temporal-convolution forecaster, frequency-domain score fusion, finite-sample conformal decisioning, and drift-triggered recalibration on TEP. The publisher landing page was not accessible for full-text or code audit in this search. | This is direct overlap with causal temporal scoring and risk-calibrated alarm decisions. Its reported TEP results are not a matched OreBridge result and are not independently reproduced here.
| Zhang et al., 2026, [CC-Sync-STGCN](https://doi.org/10.1016/j.psep.2026.108749) | The publisher record describes causal constraints on synchronous spatiotemporal graph learning, fused residual monitoring, and variable-level diagnosis, evaluated on a simulated chemical process and an operating hot-strip mill. | Causal topology, graph-temporal representation, residual fusion, and diagnosis overlap with broad CCTF claims. OreBridge cannot claim these elements as new; differences require a specific matched experiment.
| Peng et al., 2026, [TCF-STAE / TopoCausFormer](https://doi.org/10.1016/j.jprocont.2026.103808) | The publisher record describes a directed graph prior, graph centrality and topology-aware attention, an encoder using graph attention, temporal transformer and LSTM, and reconstruction/KL scoring. | It directly removes novelty from broad causal-topology plus transformer or temporal-convolution proposals. The accessible record is not a code reproduction or OreBridge validation.
| Khosravinia, Gama and Veloso, 2026, [Causally-Constrained Probabilistic Forecasting](https://arxiv.org/abs/2604.17998) | The arXiv version describes hard parent-masked probabilistic forecasts, an isolated auxiliary correlation path with safety-gated blending, NLL scores, streaming thresholding, and attribution on ASD/SMD datasets. | Parent-masked probabilistic scoring and a safety-gated noncausal path are already described. Its ASD/SMD results do not establish performance on OreBridge or mineral processing data.
| Brahmbhatt et al. implementation, [TEP GAE/ASTGCN repository](https://github.com/Parth-B7999/TEP-Fault-Detection-Diagnosis-GAE-ASTGCN) | The public README reports graph-autoencoder detection and supervised ASTGCN diagnosis for TEP, with notebooks and an adjacency matrix. The repository page reports one commit; this review did not reproduce the paper or establish a compatible data license. | It is a candidate reading/reference implementation, not evidence that its reported rates transfer to OreBridge. Do not import code or data without license and protocol review.
| [TEP MLP/CNN/GNN comparison repository](https://github.com/faiazu/TEP-fault-diagnosis) | Its README documents 60-step, 52-variable windows, a split by simulation run, and matched MLP, CNN and GNN training scripts. It describes itself as an experimental comparison; its checkpoints are not committed. | It usefully demonstrates run-level splitting and matched model setup. It is TEP-specific and does not provide a verified OreBridge process graph, plant measurements, or proof that a graph model wins.

The targeted repository search did not locate a source repository linked from the reviewed 2026 paper records. This is a search result, not proof that no code exists. No external repository was cloned or executed, and no third-party implementation was copied. The OreBridge input remains an authored synthetic 16-channel sequence, not TEP, ASD, SMD, chemical-plant telemetry, a hot-strip-mill stream, or a mine data set.

**Updated decision:** the candidate remains rejected by its preregistered false-positive and permutation gates. The current prior art further narrows the space: a replacement cannot be justified merely by combining a directed graph, temporal network, residual score, attribution, or conformal threshold. No replacement candidate is selected by this search. Continue only from a narrower OreBridge-specific limitation with a documented falsifier, fresh disjoint seed blocks, matched frozen baselines, and the existing resource/quality caps. Until that candidate passes, the product must continue to expose only the existing accepted method evidence and must not imply all method tiers are complete.

## External real-process dataset candidate (reviewed 2026-12-16)

The NeurIPS 2025 Datasets and Benchmarks paper introduces **NoBOOM**, six real multivariate chemical-process time-series datasets: five laboratory/pilot distillation datasets and one long-running BASF industrial process. The authors report sensor data, metadata, labels, and a richer phase-aware evaluation protocol; the dataset is released under CC BY-SA 4.0. The paper identifies the version used in its experiments as dataset 1.0.0 (DOI: 10.26204/data/13). Its companion code repository is MIT-licensed, but that license does not replace the dataset terms. Sources: [NeurIPS paper and DOI](https://doi.org/10.52202/085713-3499), [paper PDF](https://openreview.net/pdf/b8beab2170455f6b11afe3c19496d41a0f5e7e5d.pdf), [dataset DOI](https://doi.org/10.26204/data/13), [companion repository](https://github.com/wagner-d/noboom), [repository MIT license](https://github.com/wagner-d/noboom/blob/main/LICENSE).

**Relevance decision:** candidate for a separately reported, external *chemical-process cross-domain stress test* after data/version, terms, and split audit. It is not mineral-processing evidence: the described processes are distillation, not mine extraction, crushing/grinding, flotation, leach/SX-EW, thickening/tailings, or plant water balance. It therefore cannot replace OreBridge's frozen acceptance benchmark, establish an ore-domain claim, repair CCTF's failed gates, or demonstrate live-site performance. No dataset was downloaded or executed in this review, and no algorithm was selected from this candidate alone.

Before use, pin the DOI version and downloaded-file hashes; inspect every file's schema, sampling/time-zone conventions, missingness, channel units, label granularity and anomaly phases; assess the industrial subset's anonymization and confidentiality limits; establish a dataset-specific chronological/entity split with leakage checks; and document CC BY-SA attribution/share-alike consequences for any redistributed derivative. Keep this evaluation lane separate from the frozen synthetic mine-process gate, report the domain shift explicitly, and preserve each dataset's source identity rather than mapping distillation tags into OreBridge assets. The repository code's MIT license is not evidence that every code path implements a candidate suitable for this benchmark; inspect source/version, dependencies, protocol, and baselines before reuse.

**Decision remains open:** this prior-art review nominates a candidate information source, not a materially new method. Issue #35 still requires a distinct preregistered method and fresh disjoint ore-process evaluation that passes every frozen gate, or a scientifically justified revision approved before observing the holdout. The two failed CCTF criteria remain failures; NoBOOM does not change them.

## Portable frozen-checkpoint verification

The offline verifier reads the hash-pinned checkpoint through a restricted CPU tensor reader. It checks all four arms for the declared parameter names, shapes, float32 types and finite values. It also recomputes the stored aggregate metrics, paired intervals, calibration thresholds and acceptance flags. The reader does not execute model inference or reproduce training. Training still requires the pinned PyTorch environment.

The frozen result remains rejected. The false-positive rate is 0.0213622 and the label-permutation gate fails. Portable verification does not change the scientific decision or the sealed evaluation evidence.
