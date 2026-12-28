# Software design document: OreBridge

Operator engine mappings and evidence admission are specified in [site engine bindings](features/site-engine-bindings/requirements.md), [design](features/site-engine-bindings/design.md) and [validation](features/site-engine-bindings/validation.md).

Operator-specific topology, its authenticated boundary and acceptance are
specified in [site topology](features/site-topology/requirements.md),
[design](features/site-topology/design.md) and
[validation](features/site-topology/validation.md).

The optional site-layout overlay binds operator-supplied metric geometry to
every canonical asset at a specific graph revision. Gateway and browser
validate the entire document before use. The overlay leaves reference
topology, rates and replay unchanged and carries unverified provenance.

Status: revised product design, 2026-12-05. The global-plus-area visual architecture and acceptance criteria are specified in [plant-workbench-sdd.md](plant-workbench-sdd.md) and [plant-workbench-tdd.md](plant-workbench-tdd.md). The previous single-global-diagram behavior does not satisfy this design. The visual and reference review is recorded in [visual-reference-review.md](visual-reference-review.md).

## Problem and non-goals

Provide one connected mine-to-plant workspace with a global overview and distinct, detailed area views in 2D process schematic and 3D. Shared asset/stream identity connects geometry, diagrams, live/replay observations, trends and CAOS engine evidence. The global view must lead to each area's own process composition; selecting an area must not leave the same full-plant diagram on screen.

The public reference plant is an authored copper sulfide/oxide complex with physically distinct concentrator and leach routes, shared ore arrival and water services. It is not an as-built representation of any mine. No actual site data has been supplied. The gateway is read-only; no write, setpoint, PLC method, dispatch or control route is implemented. Displayed tailings observations never establish geotechnical safety. Synthetic replay, CAOS engine artifacts and actual site observations remain separately identified.

## Executive brief

Data file: content/executive.json

The brief frames current energy and water pressures for plant operations, engineering, instrumentation/reliability and water/tailings roles. Cochilco's electricity and water projections are sector context, never claimed savings. Three original, themed bilingual SVGs explain fragmented context, shared asset identity and linked selection. Written before dimensioning and model code.

## Research basis

| decision | what the research found | source |
|---|---|---|
| Do not claim 3D/data binding is a new invention | Azure 3D Scenes and AWS TwinMaker already map scene geometry to twin entities, live data, graph relationships and overlays | https://learn.microsoft.com/en-us/azure/digital-twins/how-to-use-3d-scenes-studio ; https://docs.aws.amazon.com/iot-twinmaker/latest/guide/tm-knowledge-graph-scene.html |
| Preserve instrument semantics | OPC UA Mining General 1.01 supplies mining type definitions, while DataValues carry status, source and server timestamps | https://reference.opcfoundation.org/specs/OPC-40560/full ; https://reference.opcfoundation.org/specs/OPC-10000-4/7.11 |
| Separate site observation and public replay | OPC UA security requires certificate trust and authorization; data access does not imply safe remote exposure | https://reference.opcfoundation.org/specs/OPC-10000-2/full |
| Share process identity without claiming DEXPI conformance | DEXPI 2.0.1 models plant/process engineering exchange; our bounded asset graph is not a full DEXPI implementation | https://dexpi.org/specifications/ |
| Use standard geometry node identity | glTF 2.0 has hierarchical nodes and extras; geometry and instrument mappings remain separate checked contracts | https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html |
| Weighted reconciliation baseline | Linear constrained WLS projects inconsistent measured flows onto conservation constraints; rank/observability limit fault identifiability | https://doi.org/10.1016/j.mineng.2018.04.023 |
| Robust residual estimator | Huber loss reduces large-residual influence; it does not establish causal fault identity | https://doi.org/10.1214/aoms/1177703732 |
| Implemented learned predictor | Histogram gradient boosting is a real trained multivariate causal-lag comparison, not an implementation of GDN | https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.HistGradientBoostingRegressor.html |
| Learned multichannel forecasting comparison | GDN learns sensor relationships and scores deviations; graph-based anomaly localization already has prior art. The conditional linear estimator uses established Ridge regularization; topology-derived edges do not establish causality. | https://arxiv.org/abs/2106.06947 ; https://doi.org/10.1109/TII.2023.3347000 ; https://doi.org/10.1080/00401706.1970.10488634 |
| Shrunk covariance estimator for conditional residuals | Ledoit–Wolf shrinkage stabilizes covariance inversion; the estimator is established prior art and does not guarantee temporal false-alarm calibration | https://doi.org/10.1016/S0047-259X(03)00096-4 ; https://scikit-learn.org/stable/modules/generated/sklearn.covariance.LedoitWolf.html |
| Published transformer anomaly comparator | TranAD (PVLDB 2022) combines transformer sequence reconstruction, residual-focus conditioning, adversarial training and MAML; the authors' BSD-3-Clause supplementary repository is a refactored implementation and warns it is not the exact original baseline code. OreBridge's optional local-window arm documents its departures, uses no field data and claims no exact paper reproduction | https://doi.org/10.14778/3514061.3514067 ; https://github.com/imperial-qore/TranAD |
| Adaptive weighted conformal scoring comparator | W1-ACAS calibrates adaptive weighted conformal p-values with a Wasserstein-1 objective; OreBridge's bounded CPU adapter follows a separately healthy-calibrated, per-channel profile and is not the reference wrapper's default run. Online conformal methods and conformal anomaly-score calibration are related prior art with distinct assumptions and guarantees. | https://openreview.net/pdf?id=7uFbs68MSI ; https://github.com/ibm-granite/granite-tsfm/tree/4033eaee2c5548016bdb7b19f4ab60e4e0971532 ; https://www.jmlr.org/papers/volume25/22-1218/22-1218.pdf ; https://proceedings.mlr.press/v329/hennhofer26a.html |
| Do not hide missing values as healthy | Graph spatiotemporal anomaly detection explicitly studies missing values; data-quality flags are separate from process anomalies | https://arxiv.org/abs/2401.05800 |
| Normal contact experiment | The bounded CrushDEM reference integrates two equal spheres with a damped normal contact. The restitution sweep and time-step study teach the limits of that numerical experiment; the laboratory jaw comparison does not validate site throughput. | https://doi.org/10.1016/0032-5910(92)88030-L ; https://doi.org/10.3390/min10080717 |
| Real source engines | minehaulsim, bedblend, milldem, oreblocks, blastfrag and crushdem are released PyPI packages; app-specific outputs are ingested from exact public source SHAs. BlastFrag contributes one clean external holdout reference. CrushDEM contributes a bounded synthetic contact check and laboratory jaw period, with its negative jaw validation disclosed. Neither is a plant prediction. | https://pypi.org/project/crushdem/0.12.0/ |
| Current problem context | Cochilco projects 20.2 percent electricity growth 2025-2034 and 67.6 percent seawater supply share in 2034 | https://www.cochilco.cl/web/informe-proyeccion-del-consumo-de-energia-electrica-en-la-mineria-del-cobre-periodo-2025-2034-2/ ; https://www.cochilco.cl/web/https-www-cochilco-cl-web-download-1014-2026-15581-informe-proyeccion-de-la-demanda-de-agua-en-la-mineria-del-cobre-en-chile-periodo-2025-2034-pdf/ |

| Additional trained linear causal family | Native multioutput Ridge with L2 coefficients and an unpenalized intercept; actual scaled fit and separate original-unit residual calibration | https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.Ridge.html |
| Sequential alarm evidence | CUSUM is established process monitoring; threshold persistence and event-oriented evaluation are existing choices, so BS-3 does not claim either as novel | https://doi.org/10.3182/20100705-3-BE-2011.00019 ; https://doi.org/10.1109/CNIOT69547.2026.11582255 |
| Operating-state-conditioned limits | Multimode process monitoring, trajectory-calibrated learned charts, and risk-budgeted conformal monitoring are established prior art; a new combination is not presumed novel | https://doi.org/10.3390/pr10020335 ; https://doi.org/10.3390/eng7110625 ; https://doi.org/10.1080/09540091.2026.2707826 ; https://scikit-learn.org/stable/modules/generated/sklearn.cluster.KMeans.html |
| Supervised process fault diagnosis and evaluation integrity | Fault-labeled diagnosis is established practice; strict group separation, threshold discipline and reliable metrics are required before claiming performance. FARM and causal temporal fault-diagnosis work establish process-monitoring and temporal-model prior art; PyTorch's Conv1d reference documents the implementation primitive, not scientific evidence. | https://github.com/AIRI-Institute/fddbenchmark ; https://papers.neurips.cc/paper_files/paper/2024/hash/c3f3c690b7a99fba16d0efd35cb83b2c-Abstract-Datasets_and_Benchmarks_Track.html ; https://link.springer.com/article/10.1007/s10994-026-07183-y ; https://doi.org/10.7910/DVN/6C3JR1 ; https://arxiv.org/abs/2504.01276 ; https://doi.org/10.1002/cjce.25460 ; https://pytorch.org/docs/2.15/generated/torch.nn.Conv1d.html |

UNVERIFIED: field performance, site geometry/credentials and global priority/superiority of the proposed method. Published vendor features establish prior art, not independent performance. No site-specific predictive claim is made.

## Sizing and contracts

One coherent plant has at least 35 equipment assets, 40 material/water streams and 16 benchmark observation channels across extraction, stockpiling, crushing, grinding/classification, flotation, thickening/filtering, leaching/SX/EW, utilities and tailings. A procedural engineering scene is authored at real relative dimensions; imported glTF assets bind by an explicit node-to-asset map. The current scene has 36 distinct assets; an unmeasured large-plant scalability claim is not made.

Twelve case scenarios, four severity levels at fixed noise scale 1 and sixteen held-out seeds give 768 paired test scenarios. Training/calibration uses disjoint seeds and normal periods. Every model is evaluated on the same observations, fault truth and event timestamps; metrics are pointwise with no point-adjusted score. Families include healthy load transition, bias, drift, frozen/stale tag, unit mismatch, tag swap, missing data, out-of-order delivery, topology break, engine disagreement, water imbalance and downstream delay.

Raw caches/models/screenshots stay outside the repository via environment roots. Compact derived public artifacts carry SHA-256, source commit, license and synthetic/real class. Every boundary is a catalog row with a schema, producer/consumer checks and missing-data behavior. The new boundaries are plant asset graph, observation, engine capability/evidence, visual snapshot and state-model bundle.

## Technology and versions

The verified runtime is Python 3.12.10 and Node v24.14.1. The product adopts template 0.15.017 and the exact shell package 0.26.4. All direct dependencies below are resolved from the installed environment and lock.

| component | package | version | use | alternative considered |
|---|---|---|---|---|
| Python | asyncua | 2.1.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | blastfrag | 0.8.0 | Offline scientific model or explicit validation tool; one clean external holdout reference is captured with provenance | Separate industrial runtime, rejected for public replay |
| Python | crushdem | 0.12.0 | Bounded contact reference and laboratory jaw period, not a plant prediction | Full jaw run rejected for cost and poor published agreement |
| Python | bedblend | 0.7.3 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | fastapi | 0.162.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | httpx | 0.28.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | ipykernel | 7.4.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | joblib | 1.6.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | jsonschema | 4.26.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | matplotlib | 3.11.2 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | milldem | 0.3.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | minehaulsim | 0.12.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | nbclient | 0.11.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | nbformat | 5.11.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | numpy | 2.2.6 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | openapi-spec-validator | 0.9.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | oreblocks | 0.6.6 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | psutil | 7.2.2 | Offline CCTF CPU-load and process-working-set measurements | Platform-specific ad hoc probes, rejected for reproducible cross-platform resource evidence |
| Python | pytest | 9.2.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | ruff | 0.15.18 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | scikit-learn | 1.9.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | scipy | 1.18.1 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| Python | torch | 2.15.0 | Optional CPU-only TranAD and CCTF experiments; never part of the public replay | NumPy/scikit-learn predictors for the public replay; GPU execution excluded from these benchmarks |
| Python | uvicorn | 0.54.0 | Offline scientific model or explicit validation tool | Separate industrial runtime, rejected for public replay |
| shell | @fasl-work/caos-app-shell | 0.26.4 | Shared workbench, Focus disclosure, visualization frame and build gates | Custom framework, rejected to preserve shared shell |
| Browser | katex | 0.19.1 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | lucide-react | 1.52.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | react | 19.3.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | react-dom | 19.3.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | react-router | 8.4.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | three | 0.187.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | uplot | 1.6.32 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | zustand | 5.0.15 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | @types/node | 24.19.1 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | @types/react | 19.3.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | @types/react-dom | 19.3.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | @types/three | 0.187.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | @vitejs/plugin-react | 6.1.1 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | ajv | 8.20.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | ajv-formats | 3.0.1 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | openapi-typescript | 7.13.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | playwright | 1.63.0 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | typescript | 5.9.3 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | vite | 8.3.5 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | vitest | 5.0.3 | Visual client or build validation | Custom framework, rejected to preserve shared shell |
| Browser | minimatch | 11.0.1 | Visual client or build validation | Custom framework, rejected to preserve shared shell |

## Resources

| stage | memory | disk | time | where it runs |
|---|---|---|---|---|
| bake | 2 GiB budget, CPU threads bounded to one | 1 MiB checkpoint and less than 20 MiB compact replay; external cache | Full matrix measured 146.8 s; training budget 5 min | External Python environment on workstation |
| tests | 2 GiB budget per worker | Temporary fixtures outside repository | Core and gateway measured under 30 s; full suite budget 15 min | Workstation and cheap CI |
| build | 2 GiB Node budget | Static output budget 20 MiB | Vite measured 2.4 s after type checking | Workstation and GitHub Actions |
| deploy | Static host, no model process | GitHub Pages artifact budget 100 MiB | Deployment budget 10 min | GitHub Pages |

## Contracts

1. Plant graph: stable equipment and directed stream IDs, stage, equipment type, coordinates/dimensions, diagram coordinates, units, semantic tag bindings and provenance. Reject duplicate/dangling IDs, non-finite geometry and wrong units.
2. Observation: tag/asset/quantity, finite value or explicit absent state, canonical unit, UTC source/receipt times, monotone source sequence and quality code. Reject future time beyond tolerance; stale and out-of-order values cannot replace newer healthy state.
3. Engine evidence: engine source/release/SHA, artifact SHA-256 or package version, input configuration, actual output paths, units, validity and execution/replay lane. Import refuses changed source hash and missing numeric path. No private engine modules are imported.
4. Twin snapshot: graph revision, selected time, aligned observations, engine evidence, quality states, model results and reasons. The same snapshot drives the 3D view, process diagram, asset table and trends.
5. State bundle: training seeds, normalization, baseline/learned parameters, calibration threshold, source hash and environment. The held-out case never tunes these fields.

## Lanes

Offline: download exact public source artifacts, execute real released engine packages, build the authored plant, prepare disjoint normal/fault scenarios, fit/calibrate, infer, compare, export and validate. Full benchmark/training stays outside CI. Public replay: immutable, versioned, compact snapshots and model evidence. Browser live: selection, timeline, thresholds and bounded topology checks, with Python parity fixtures. Site observation: an operator-configured read-only local gateway serves the same typed snapshot contract; actual site access is separate from public release evidence. No live-site connection is claimed.

## Method ladder

| id | tier | method | acceptance criterion | gate |
|---|---|---|---|---|
| M-1 | classical | Independent engineering thresholds and freshness/units validation | Exact channel-specific alarms and invalid-input refusal under hand-worked boundary cases | `tests/test_observations.py` |
| M-2 | classical | Linear constrained weighted least-squares reconciliation | Exact solution agrees with independent constrained solve, conservation residual below 1e-9 and no singular solve on deficient graphs | `tests/test_models.py` |
| M-3 | sota | Huber robust reconciliation using SciPy optimization | Independent objective checks, finite convergence and correct degeneracy on zero residual, with held-out detection results | `tests/test_models.py` |
| M-4 | sota | Calibrated multichannel normal-state prediction | Real trained normal-state model, held-out forecast errors and calibration threshold; next-step inputs never use future observations | `tests/test_learning.py` |
| M-5 | classical | Trained causal ridge autoregression with SVD and an unpenalized intercept | Independent augmented/normal-equation agreement, physical output units, refused leaking/invalid history and paired held-out counts with its own checkpoint | `tests/test_ridge.py` |
| M-6 | sota | TranAD released-code-derived self-conditioned transformer reconstruction comparator | Implemented and measured against all eight frozen benchmark arms. Recall 0.324031 and FPR 0.017515 fail the preregistered HGB gate (0.839938 recall, 0.015910 FPR); seed-paired 95% recall-delta CI [-0.598970, -0.417999]. Negative result and independent checkpoint replay are retained; this local-window adaptation is not an exact paper reproduction or an accepted replacement | `tests/test_tranad.py`; `scripts/verify_tranad_artifact.py` |
| M-7 | sota | W1-ACAS adaptive weighted conformal anomaly scoring, Granite TSFM implementation audited at pinned commit `4033eaee2c5548016bdb7b19f4ab60e4e0971532` | Implement the published weighted conformal p-value and Wasserstein-1 adaptation with separate healthy calibration blocks; no test labels or fault-contaminated prefix may initialize calibration. First demonstrate causal/missing-data behavior and an end-to-end CPU resource pilot, then run the frozen 12-family × 4-severity × 16-seed matrix only if resource bounds are met. Require byte-exact checkpoint verification or exact replay of all 768 previously reported HGB count/coverage rows from a seed- and version-matched deterministic refit, recording non-byte identity explicitly. Compare point recall/FPR, paired seed-block uncertainty and valid coverage to fixed HGB; retain a negative or infeasible result without calling it an OreBridge improvement | `tests/test_w1acas.py`; `scripts/verify_w1acas_artifact.py` |
| BS-1 | beyond | Topology-Aware State Coherence | A temporal validity mask and robust fusion of compatible fixed OreFlow-reference ratio pseudo-observations with conservation factors; declared source/graph metadata, same-matrix evaluation and topology/engine/freshness ablations | `tests/test_tasc.py` |
| BS-2 | beyond | Graph-Conditioned Residual Coherence (GCRC), research candidate only | On untouched test seeds, beat the forecast arm's recall of 0.8399375 while keeping pointwise false-positive rate at or below 0.0159102; paired seed-block 95% bootstrap lower bound for recall difference must exceed zero. Preserve the candidate result even if it fails. | `tests/test_gcrc.py` |
| BS-3 | beyond | Sequential Residual Evidence Fusion (SREF), research candidate only | Using frozen HGB/Ridge checkpoints, exceed the same forecast recall 0.8399375 while pointwise false-positive rate stays at or below 0.0159102 and the paired 16-seed bootstrap 95% lower recall-gain bound exceeds zero. Preserve all results and ablations. | `tests/test_sref.py` |
| BS-4 | beyond | Dense Shrinkage-Precision Residual (DSPR), research candidate only | Fit Ledoit-Wolf covariance from signed HGB innovations on seeds 300–303; calibrate per-channel conditional-innovation cutoffs only on 304–307; evaluate untouched 1000–1015 seeds once. Must exceed recall 0.8399375, FPR ≤ 0.0159102, and paired seed-block 95% recall-gain lower bound > 0. Preserve full counts, ablations, checkpoint provenance and resource measurements. | `tests/test_dspr.py`; `scripts/verify_dspr_artifact.py` |
| BS-5 | beyond | Mode-Conditioned Residual Envelope (MCRE), refuted research candidate | Fit an eight-centroid regime partition on healthy seeds 700–707; calibrate each regime/channel empirical higher 0.995 limit on healthy seeds 4000–4255 with at least 1,000 values per cell; compare the exact frozen HGB baseline on the new untouched 2000–2015 test seeds. Must exceed recall 0.8399375, FPR ≤ 0.0159102 and paired seed-block 95% recall-gain lower bound > 0, with valid coverage loss ≤ 1%. | `tests/test_mcre.py`; `scripts/verify_mcre_artifact.py` |
| BS-6 | beyond | Fault-Assisted Channel Diagnosis (FACD), preregistered synthetic supervised comparator; no novelty claim | Fit independent channel fault-probability classifiers from only known injected-fault labels on scenario seeds 71000–71015, using predeclared causal per-frame plant features; select one global score threshold from healthy-only seeds 72000–72031 to keep pointwise FPR ≤ 0.0159102; evaluate once on disjoint seeds 73000–73015. Compare to the unchanged HGB arm on identical valid points. Require recall > 0.8399375, FPR ≤ 0.0159102 and paired 16-seed block-bootstrap 95% lower recall-difference bound > 0. Preserve coverage, event metrics, family/severity counts, ablations and resource evidence; if the labeled synthetic setup cannot be justified or any gate fails, retain the result as a failed comparator. It is not a proposed mine-valid detector or a novelty claim. | `tests/test_facd.py`; `scripts/verify_facd_artifact.py` |
| BS-7 | beyond | Causal Channel Temporal Factorizer (CCTF), preregistered candidate; no novelty claim | Shared causal convolution over the 16-channel sequence and 75 declared inputs (normalized levels, 1/4-step deltas, 11 factor residuals and validity mask); per-channel fault logits with invalid/unmodeled channels explicitly abstaining. Fit only fault-labeled scenarios on seeds 81000–81015; threshold once on healthy-only seeds 82000–82031; evaluate once on disjoint seeds 83000–83015. Compare with the unchanged manifest-matched HGB and strongest prior learned arm FACD on identical valid points. Require recall greater than 0.8399375 and both measured comparator recalls, FPR ≤ 0.0159102, paired 16-seed block-bootstrap 95% recall-gain lower bounds > 0 against both arms, label-permutation control recall ≤ 0.05, inference p95 ≤ 10 ms/scenario, peak working set ≤ 2 GiB, and complete fit/evaluate/control runtime ≤ 300 s. Preserve coverage, event metrics, per-family/severity/channel counts, ablations, model/environment/checkpoint hashes and resource evidence. Any failed gate refutes this candidate; no field validity or novelty is claimed. | `tests/test_cctf.py`; `scripts/verify_cctf_artifact.py` |
| BS-8 | beyond | Joint fault-pattern mixture, synthetic-only proposed detector | Fit conditional state evidence and bounded empirical pattern prior on 1801000–1801015, stack on 1804000–1804015, calibrate on healthy 1802000–1802023. Compare on 1803000–1803015 and confirm without refitting on 1903000–1903015 against conditional HMM, FACD and HGB. Require recall above all comparators, positive paired 95% lower recall bounds, FPR ≤ 0.0159102, paired FPR increase upper bound ≤ 0.002, p95 ≤ 10 ms, peak ≤ 2 GiB and elapsed ≤ 300 s. Preserve event-quality tradeoffs and abstain on missing or unsupported channels. Portable Python and browser replay must match the frozen calculation. No site validity or novelty is established. | `tests/test_joint_runtime.py`; `frontend/src/lib/joint-pattern-runtime.test.ts`; `scripts/verify_joint_confirmation.py` |

BS-4 was preregistered in `docs/research/05_dense_shrinkage_precision_candidate.md` before implementation and held-out execution. It fits Ledoit-Wolf precision on healthy seeds 300–303, calibrates per-channel conditional-innovation thresholds on 304–307, and evaluates the untouched 1000–1015 matrix against the unchanged recall/FPR/paired-bootstrap gate. This is a proposed, non-novelty claim research candidate. Candidate approval is not assumed.

M-7 is an executable published comparator, not a beyond-state proposal. Its protocol, data separation, exact reference implementation profile and infeasibility conditions are frozen in `docs/research/07_w1_acas_reproduction.md` before any held-out score is examined.

## Cases

The twelve scenario families above apply to the same connected reference plant. They are not different isolated calculators. Variants change only a declared fault magnitude, source-noise level or load. Zero fault is an explicit negative control. The accounting graph distinguishes water and dry solids. Circulating-load ratios are authored reference quantities. No dynamic inventory state is inferred; the sixteen-channel benchmark uses steady-state factors only after declared causal alignment. The leach route and concentrator share ore arrival via explicit routing and do not imply all ores are chemically interchangeable.

## Oracles

The recovery-relation perturbation is balanced at simultaneous raw time. Unequal alignment can introduce transient factor residuals at its boundaries, so that family does not isolate prior compatibility. Event latency starts at first comparable aligned-label availability and excludes alignment wait from raw fault onset.

Stable asset ID and graph adjacency come from the authored graph manifest. Exact closed balances and independent constrained optimization check reconciliation. Known injected faults establish detection truth; delay events are scored after declared transport time, not treated as simultaneous contradictory values. Engine output is compared with its source artifact or actual package result, never with a hand-invented expected win. Neither TASC nor a language model is an oracle. Metrics retain missed faults and false alerts.

## Beyond the state of the art

BS-1 proposes Topology-Aware State Coherence (TASC). Hypothesis: explicitly aligning source quality, process transport time and engine validity before robust constrained state projection reduces false localization under asynchronous observations while retaining detection of process imbalance. The method is not simply a benchmark: it changes state inference by treating compatible fixed-reference relations as uncertain pseudo-observations, excluding stale/misunit data, aligning source time to each process factor, and solving a robust constrained fusion problem. Its batch score is a calibrated standardized measurement adjustment. Exported trace metadata identifies channels, method evidence times and source reference cases; it does not export per-alarm causal diagnosis paths. The reusable single-frame function can report algebraic factor membership, which is not proof of physical root cause.

For state x, accepted observations y, observation map H, engine prior m and process constraints A x=b, minimize the sum of Huber losses on normalized measurement innovations and compatible engine-prior innovations subject to valid conservation constraints. Freshness/units/identity gates define the admissible rows; compatibility and model variance weight the fixed reference relative to observations, without a universal guarantee that its influence is appropriate. The benchmark has eleven fixed homogeneous steady-state factors. Dynamic inventory estimation is not implemented; a site with accumulation needs additional state equations before those balances apply. With no admissible engine prior it reduces to robust observation reconciliation. With identity topology it reduces to independent residuals.

Novelty is a proposed combination with a precise algorithm; global priority and improvement over industrial twin platforms are unverified. Existing robust reconciliation, graph diagnosis and model fusion are cited. Compare thresholds, WLS, robust reconciliation and the learned baseline under identical held-out cases. Ablate timing alignment, engine priors and graph factors. Publish neutral/negative results. Public reader-facing names never call the method by its internal tier.

BS-2 is a falsifiable follow-on candidate, not an established improvement or a novelty claim. Graph-based multivariate anomaly detection such as GDN (Deng and Hooi, AAAI 2021) motivates using inter-channel dependencies; graph structure change detection in industrial processes (IEEE TII 2024, DOI 10.1109/TII.2023.3347000) motivates checking dependency consistency. Neither is reproduced here. GCRC conditions each channel's signed, normalized causal forecast innovation on the channels that share authored conservation factors. Fit those small conditional regressions on seeds 300–303, calibrate each channel's maximum of marginal and conditional innovation on seeds 304–307, and evaluate only on the frozen 1000–1015 test seeds. Freeze Ridge penalty at 1.0; no test-seed tuning. Reject nonfinite inputs and singular/rank-deficient fits rather than silently changing the graph. The model is O(C d²) to fit and O(C d) per frame for C=16 channels and maximum neighborhood degree d; record measured build time, inference p95, and peak memory. Compare to the same-trained HGB forecast arm and retain channel/family/severity, coverage, event latency and all false alerts. The predeclared acceptance rule is in the Method ladder. An identity-graph ablation and graph-neighbor permutation falsify whether any gain depends on authored topology. Synthetic data only; site validity and global novelty remain unestablished.

The pinned-environment result for BS-2 is negative (SciPy 1.18.1, scikit-learn 1.9.1; HGB checkpoint SHA-256 `b5a2f385c766f696bf6717bce94ec4e7927c65f987adf2767fe226d9dfdfc5fa`, matching the committed model manifest). The factor graph achieved recall 0.8200 and FPR 0.01762, versus forecast recall 0.83994 and FPR 0.01591; the paired 16-seed bootstrap difference was -0.01994 (95% CI [-0.02566, -0.01438]). The identity and degree-preserving graph ablations also failed the joint gate. Results are retained at `docs/research/results/orebridge-gcrc-20261212.json`. A checkpoint-identity audit found and corrected a stale digest in the first result record; complete re-execution with the manifest-matching model reproduced all nonvolatile counts and decisions exactly. Experiment runners now fail closed on a checkpoint/manifest mismatch. BS-2 is refuted for this benchmark; it is not presented as an improvement.

BS-3 follows a distinct temporal-evidence hypothesis: combine the separately calibrated HGB and Ridge channel innovations as `x_i(t)=max(|r_HGB,i(t)|, |r_Ridge,i(t)|)-1`, accumulate `g_i(t)=max(0,g_i(t-1)+x_i(t))`, and alarm above one pooled 0.995 calibration quantile of `g` across all channels and healthy seeds 300–307. These innovations are already normalized by each model's channel-specific train/calibration quantile. The accumulator resets at scenario start and on an invalid channel sample. Model checkpoints remain frozen; no parameters or thresholds use test seeds. Run HGB-only and Ridge-only CUSUM plus fused memoryless max as ablations. This draws on established CUSUM process monitoring (including a Tennessee Eastman evaluation; DOI 10.3182/20100705-3-BE-2011.00019) and evidence that event-oriented industrial evaluation can rank alarm extraction differently from point metrics (DOI 10.1109/CNIOT69547.2026.11582255); it does not claim to reproduce either. The fixed acceptance gate is in the Method ladder. The full design, alternatives, reset semantics, and kill criteria are frozen in `docs/research/03_sequential_residual_candidate.md` before any valid BS-3 held-out run.

BS-3's pinned held-out run missed its frozen FPR cap: fused CUSUM reached recall 0.9380 but FPR 0.06562 (limit 0.01591); its paired recall-gain CI was positive, yet all four arms exceeded the false-alarm limit. Full results and resource measurements are in `docs/research/03_sequential_residual_candidate.md` and `docs/research/results/orebridge-sref-20261212.json`. HGB and Ridge checkpoint digests in the result are enforced against their manifests, and replaying with those exact checkpoints reproduced every nonvolatile count and decision. Do not report BS-3 as accepted.

BS-4 Dense Shrinkage-Precision Residual (DSPR) is refuted on the synthetic matrix. It reached recall 0.90622 with FPR 0.02361, exceeding the fixed 0.0159102 cap; the paired recall-gain CI was positive, but the joint gate fails. The diagonal ablation also slightly exceeded the cap; channel permutation and empirical covariance increased false alarms. The full per-case artifact and measured resources are in `docs/research/05_dense_shrinkage_precision_candidate.md` and `docs/research/results/orebridge-dspr-20261212.json`. It is not an accepted product detector; preserve this negative result and do not tune against held-out outcomes.

BS-5 Mode-Conditioned Residual Envelope (MCRE) was preregistered and refuted on a new held-out synthetic test block. The candidate achieved recall 0.82644 and FPR 0.01703; its same-block frozen HGB baseline achieved recall 0.82181 and FPR 0.01679. The paired recall difference was +0.00463 (95% seed-block CI [+0.00266, +0.00653]), but both the absolute recall and false-alarm gates failed. Its event F1 (0.65630) was marginally below HGB (0.65677), and it gained only 148 true-positive channel points while adding 427 false positives. The exact checkpoint-matched case-level result and resource measurements are in `docs/research/06_mode_conditioned_residual_envelope.md` and `docs/research/results/orebridge-mcre-20261212.json`. Do not retune on seeds 2000–2015 or present MCRE as an accepted detector, a novel method, or field evidence.

BS-6 Fault-Assisted Channel Diagnosis (FACD) evaluates a distinct supervised synthetic-data paradigm, not a novel classifier. Nine channel classifiers were fit with fault labels; five channels with no authored positive fault label explicitly emit no alarm. On the disjoint 73000–73015 block, its recall was 0.94222 and FPR 0.01385; paired gain over same-block frozen HGB was +0.09456 (95% CI [+0.05800, +0.13450]), passing the statistical limits. The label-permutation control fell to recall 0.04625, but the FACD event F1 (0.57123) was below corrected HGB (0.63715). Its inference p95 was 16.984 ms/scenario, exceeding the preregistered 10 ms limit. Therefore statistical criteria pass but resource feasibility fails: BS-6 is **not accepted** and is not integrated into the app. All 768 case rows per arm and independent verification are stored in `docs/research/08_fault_assisted_channel_diagnosis.md` and `docs/research/results/orebridge-facd-20261212.json`. The result uses only authored synthetic fault labels and does not establish live-site validity.

BS-7 Causal Channel Temporal Factorizer (CCTF) is preregistered as a materially different shared temporal model from BS-6's independent HistGradientBoosting estimators. It consumes only causal observations and declared graph/quality features, uses a fixed two-layer left-padded 1D convolution (16 hidden channels; kernel 3; dilations 1 and 2; GELU; 16 per-channel outputs), and trains with masked weighted binary cross-entropy. No temporal or batch normalization is allowed because it can expose future samples. The receptive field is seven samples; the four-step feature lag remains inside it. Use AdamW (`lr=0.001`, `weight_decay=0.0001`), batch size 32 complete scenarios, 20 fixed epochs, gradient norm clip 1.0, positive weight `min(negatives/positives, 30)`, fixed seed 417/414 and one CPU thread. Fault probabilities on invalid channels are excluded from loss/scoring; channels without any positive fit labels emit fixed no-alarm.

Fit seeds 81000–81015, healthy-only threshold calibration seeds 82000–82031, and test seeds 83000–83015 are disjoint from each other and prior candidate test blocks. Hyperparameters, architecture, epoch count, positive-weight cap, seed, optimizer and stopping rule are frozen in `docs/research/09_causal_channel_temporal_factorizer.md` before any fit/calibration/test generation. One healthy-only global threshold targets the fixed FPR; no threshold, feature, checkpoint or epoch changes may be selected from test outcomes. The scorer runs every registered family and severity with the same valid-point mask and manifest-matched HGB comparator, paired by seed. Required falsifiers are label permutation, time-order/shuffle negative control, and a no-factor-residual ablation. Record CPU-only cold start, warm-up, tensor conversion/copy, scenario p50/p95/p99, total runtime, peak working set and host load. Compare the existing Python/PyTorch CPU path with the fixed HGB/FACD reference and a linear feature model; do not assume GPU, Rust/C++ or browser/WASM is faster for this 16 × 160 sequence. No result is accepted unless every frozen statistical and resource condition passes. TEP temporal-CNN, FARM and conformal false-alarm methods are established prior art; a passing synthetic result alone would not establish global novelty or mine validity.

BS-8 proposes the Joint fault-pattern mixture. Its frozen protocol, paired confirmation and limitations are recorded in [the research dossier](../research/45_joint_fault_patterns.md). The portable implementation is restricted to synthetic replay.

Research basis for the joint detector: [Classifier Chains](https://researchcommons.waikato.ac.nz/entities/publication/c292b860-86e4-4661-b337-0069d2d8128b), [hidden Markov models](https://doi.org/10.1109/5.18626), [gradient boosting](https://doi.org/10.1214/aos/1013203451), and [bootstrap uncertainty](https://doi.org/10.1201/9780429246593).

## Deploy driver

Public GitHub Pages at orebridge.fasl-work.com is the candidate for static Three.js code and compact replay artifacts. A local gateway is a site deployment tool, not a second public hosted copy. Measure compressed JS, total scene/artifact payload, triangle count, workstation memory, frame times and p95 observation projection latency. If static delivery cannot meet them, choose a supported service target based on measurement before release. Domain and deployment remain unclaimed until verified.

## Risks and kill criteria

Incorrect asset mapping: reject duplicate bindings and expose source node IDs. Misleading live labeling: synthetic/replay remains explicit in every view and export. Missing observations: explicit invalid/stale state, never zero or retained healthy color. Ill-conditioned state estimation: SVD rank/condition check and refusal, not silent inversion. Unsupported engine input: enforce capability envelopes and preserve upstream caveats. Scene overload: measured stress profile and bounded label/LOD budgets. OT boundary: read-only tags, no method/write calls, local secrets and explicit origins. No site-specific/live performance claim without an authorized measured connection.

## ADR fit

| ADR | Rule | Carried by |
|---|---|---|
| ADR-0057 | Instantiate frozen product substrate | Template 0.15.017 adoption; named offline stages and versioned data contracts |
| ADR-0058 | Five bilingual themed architecture diagrams | `frontend/src/architecture/` |
| ADR-0069 | Complete scientific method verticals | Offline stages, checkpoint manifests, same-matrix benchmark and notebooks |
| ADR-0070 | Plant explorer Focus and return state | `CaseWorkbench` Focus presents the selected plant visualization with a docked equipment inspector and preserves shell controls in the disclosure rail |
| ADR-0071 | Viewport, reachable controls and stage dimensions | Shared shell and full browser gate |
| ADR-0074 | CI never trains | Cheap artifact/contract/model smoke only |
| ADR-0075 | Design and named verification gates before code | This SDD and feature requirements |
| ADR-0078 | Fix base issues in base | Exact shared-shell pin, no frame CSS overrides |
| ADR-0080 | Dimensioned typed contracts with missing behavior | Contract catalog, examples and two-sided tests |

## Commands

| purpose | command | expected result |
|---|---|---|
| bake | `python data-pipeline/run.py all` | Versioned, hashed complete reference plant and benchmark artifacts |
| tests | `python -m pytest` | Contracts, source adapters, algebraic oracles and adversarial cases pass |
| build | `cd frontend && npm run build` | Generated contract types, TypeScript and static routes pass |
| deploy | GitHub Actions deploy-pages on the reviewed main release | Exact commit and artifact hashes reachable at the sole public host |

## Pre-implementation design review

Reviewed 2026-10-31 against actual CAOS sources and current twin-platform documentation. Finding D1: ordinary 3D/live binding already exists; no novelty claim for that feature. D2: app engines are not libraries; consume versioned exported artifacts, public APIs or real released packages, never private-module imports. D3: a mill power model is not a flotation model and does not predict an actual plant; retain each source's support and calibration limits. D4: dynamic process storage invalidates naive steady-state balances; include inventory derivatives or refuse that factor. D5: synthetic plant examples cannot validate live operating efficacy. D6: asynchronous data must be checked before model residuals, with out-of-order arrival tested independently. Each finding is incorporated in the contracts, method definition and kill criteria. The subsequent independent numerical/source review and corrected-candidate recheck are recorded below; final release checks remain separate.

## Notebook method entrypoints

The didactic notebooks invoke these canonical implementations directly. They do not define replacement methods.

- `pipeline.model.scenarios.generate`
- `pipeline.model.scenarios.align`
- `pipeline.model.scenarios.conservation_matrix`
- `pipeline.model.scenarios.engine_prior`
- `pipeline.model.learning.lagged`
- `pipeline.model.learning.forecast_scores`
- `pipeline.model.thickener.simulate_thickener`
- `pipeline.stages.plant_evaluate.batch_projection`
- `pipeline.stages.plant_evaluate.calibrate`
- `pipeline.stages.plant_evaluate.raw_scores`
- `pipeline.stages.plant_evaluate.confusion`
- `pipeline.stages.analysis.analyze`
- `pipeline.stages.facd_experiment.fit_facd`
- `pipeline.stages.facd_experiment.features`
- `pipeline.stages.facd_experiment.score`
- `pipeline.stages.facd_experiment._calibrate`
- `pipeline.stages.facd_experiment._evaluate`

## Corrected independent review

An independent read-only review reproduced all four released package digests and all ten pinned artifact hashes/metrics, checked 48 robust objectives against an independent optimizer and reconciled every aggregate count. Its corrected-candidate recheck resolved eleven identity, timing, boundary, causality, geometry and numerical-resolution findings. Claim scope is bounded here: fixed noise scale one, fixed dry-solids ratio prior, eleven steady-state factors, explicit evidence times and no dynamic-inventory or automatic causal-diagnosis claim. Full local release checks, exact-commit CI and served-artifact verification remain separate evidence.

## Additional learned family, release extension

The first implementation and published eight-method study used one trained HGB family. The depth review identified the requirement for a second actual trained family. Release0.01.001 adds regularized linear causal prediction, preserving the original6144-cell study, paired analysis and12trace bytes. The additional comparison has768reused HGB rows and768new Ridge evaluations on the same original protocol slots. It is a post-publication extension using already known test seeds, not prospectively untouched selection. Alpha1, native multioutput SVD and an unpenalized intercept were fixed before viewing Ridge aggregate results. Each target is independent conditional on shared features; no correlated-output covariance is fitted.

Primary source: [scikit-learn Ridge](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.Ridge.html), verified2026-11-01. Ridge minimizes an unaveraged squared error plus alpha times coefficient squared norm. Target standard deviations from training scale all four lag vectors and targets; this does not itself subtract the mean. Predictions and calibration residuals return to each channel's original units. Training100..107, normal calibration200..203, first14 common evaluation rows withheld, higher99.5th normal residual quantile.

Model boundary: separate real checkpoints and manifests for HGB and Ridge, a typed learned-comparison artifact with exact protocol joins, all counts/coverage and seed-block uncertainty. A malformed mask admitting nonfinite target data is refused. Missing source values are filled only inside input history; numerical targets remain unavailable. Ridge may gain recall at a higher false-alert rate and lower precision; no uniform superiority or field efficacy follows. `tests/test_ridge.py`, two-sided contract tests and independent review verify this extension.

## Duration filter research result

The preregistered two-phase duration filter in `docs/research/29_duration_filter_preregistration.md` fails the false-positive and paired conditional-HMM gates. Its independently verified results are retained in `docs/research/results/duration-filter-20261216.json`. The filter is research-only and does not satisfy R-B1. Tests are in `tests/test_duration_filter.py` and `scripts/verify_duration_filter.py`.

The peer-context filter in `docs/research/30_peer_context_filter_preregistration.md` failed its paired conditional-HMM and FPR comparison gates. The independently audited negative result remains research-only.

The cardinality correction in `docs/research/31_cardinality_filter_preregistration.md` passed absolute false-positive and paired recall limits but failed the frozen no-increase FPR comparison. Its independently verified negative result remains research-only.

The prospective confirmation in `docs/research/32_cardinality_confirmation.md` failed the absolute FPR gate. The frozen model remains research-only.

The fault-aware calibration in `docs/research/33_fault_aware_calibration.md` failed the absolute FPR gate on its fresh test block. Its independently checked evidence is research-only.

The seed-block risk calibration in `docs/research/34_seed_block_risk_calibration.md` reduced false alarms but failed the paired FACD recall gate. Its evidence remains research-only.

The independently risk-validated cardinality experiment in `docs/research/35_validated_risk_calibration.md` failed paired recall bounds against FACD and conditional HMM. Its result remains research-only.

The causal discriminative transition experiment in `docs/research/38_discriminative_transition_preregistration.md` failed the paired recall gate against conditional HMM and FACD on fresh synthetic seeds. Resource limits passed. The candidate remains research-only.

The tree-coupled experiment in `docs/research/39_tree_coupled_state_preregistration.md` failed the positive paired recall lower bound against conditional HMM. It passed the resource bounds and remains research-only.

The aligned peer change experiment in [protocol 40](../research/40_aligned_peer_change_preregistration.md) failed the paired recall and latency gates. It is research-only.

For scenes above 100 assets, repeated equipment uses spatial instances, streams use spatial geometry batches, and flow markers use shared instances. Asset identity, scope, selection and geometry remain available. The [capacity diagnostic](../architecture/09_browser-capacity.md) records visual differences and timing limits.

The selected BedBlend ROM evidence includes a synthetic regular elevation grid. The engine workspace renders its plan and an orthographic surface with vertical exaggeration. Pointer and keyboard controls inspect original cell-centre samples using row-major indexing. The surface is a separate model reference and does not replace surveyed plant geometry. Invalid or mismatched evidence is refused.

The MillDEM SAG reference exposes signed toe and shoulder angles from downward vertical toward positive x. The angular view displays directions from the released synthetic run, without reconstructing particle positions or surveyed charge geometry. Ball and regrind sections use separate illustrative longitudinal drawings and do not inherit the SAG model result.

Plant graph 2.3.0 adds optional site-bindable process variables for every asset. These definitions do not create observations or change the 16-channel synthetic replay. Site mappings specify authorized nodes, canonical units and timestamp policy. Grade bounds and signed displacement are validated at the gateway and browser. Flotation copper rate ratios require aligned dry-solids flows and assays, explicit basis confirmation and valid denominators. The OreFlow comparison uses its pinned reference and is not a plant prediction.

Historian responses are independently checked against the canonical tag bounds before the browser plots them, including signed values and bounded percentages.

On demand, the authenticated gateway executes MillDEM 0.3.1 in an isolated worker from aligned SAG speed and solid-area filling observations and operator-supplied geometry. It refuses unsupported inputs, enforces a 500-particle estimate and 120-second time budget, and records input and source hashes. The inspector labels the result as an uncalibrated reduced 2D simulation. The gateway never writes to the plant.

The live equipment inspector calculates drive specific energy for CR2, SAG, BAL and RGM from aligned measured kW divided by dry-solids t/h. The operator must confirm the common equipment and dry-mass boundary. SAG uses the dedicated `SAG.dry_feed` tag because the reference `SAG.feed` represents combined circuit feed. The ratio retains input times and is unavailable for missing, stale, mismatched or zero-feed observations.

The causal score shapelet candidate failed the paired recall, paired false-positive and latency gates on its frozen holdout. The [protocol and audited result](../research/43_causal_shapelets_preregistration.md) remain research-only. R-B1 stays open.

The live EW and cathode inspectors compare aligned current, mean cell voltage and deposited copper rate against the Faraday limit. The operator supplies the energized series-cell count and confirms the current, voltage and production share the same cell and time boundary. The ratio is an apparent current efficiency, and electrical energy covers cell power only. Values exceeding the Faraday limit are refused. The calculation matches the hydromet reference with total cell current represented as current per string times the series-cell count.

The site-local ROM inspector can request a pinned BedBlend comparison of confirmed equal-mass parcel assay histories. The bounded comparison reports observed window statistics with source timestamps and explicit comparability limits. See [the design and validation contract](features/read-only-gateway/bedblend.md).

The global overview routes aggregated transfers outside area footprints and places their labels clear of transfer strokes and other labels. The detailed process schematic retains its separate routing.

Both flotation banks now expose separate read-only WLS and Huber gateway evidence from the same snapshot. Each bank uses its own bounded uncertainty controls and refuses mismatched identities, times and sequences. The browser cross-checks the numerical result.

The [source-anchored likelihood experiment](../research/44_source_anchored_likelihood.md) failed the paired conditional-HMM recall gate. It is excluded from production inference and R-B1 remains open.

## Joint fault-pattern integration

The frozen joint-pattern detector passed its exploratory and fresh synthetic confirmation gates. Recall 0.9725 versus conditional HMM 0.9715 gives a paired 95% difference interval [0.00040625, 0.001625]. FPR increased from 0.00961602 to 0.00988164; event F1 and precision decreased. The browser and portable Python implementation reproduce the frozen calculation from observations and explicitly abstain on missing or unsupported channels. The [protocol and limits](../research/45_joint_fault_patterns.md) document the result. The detector is restricted to synthetic replay. No operating-site acceptance or automatic plant action is implied.

## Water transfer inspection

The water schematic exposes each aggregate transfer as expandable equipment-to-equipment streams with reference water contribution, material and navigation to both endpoints. Internal uses are included. Every water-bearing stream must occur once and aggregate totals must match the authored graph. The [area tests](../../frontend/src/workbench/areas.test.ts) check identity and conservation of the displayed aggregate. These values are reference contributions and do not establish balance closure or live telemetry.

The water site plan lets the operator select one authored transfer and highlights its source, destination and illustrative route. Routing protects the other equipment footprints and labels. The [spatial tests](../../frontend/src/workbench/site-plan-spatial.test.ts) cover every positive water contribution. Routes represent the reference graph and do not establish surveyed pipe locations.

In water Focus mode, the schematic retains its aspect ratio and the complete expandable transfer list is available in the inspector. The [browser check](../../frontend/scripts/check-water-focus.mjs) verifies desktop and phone layouts in both languages.

## Site truck scenario comparison

The optional MineHaul gateway adapter runs a pinned, operator-supplied single-truck open-pit scenario. The configured route, loader and truck class are not inferred from telemetry. Fresh aligned TRK payload and complete cycle duration produce a cycle-equivalent rate of 3600 times payload divided by cycle seconds. The one-hour simulated tonnes are a separate scenario result, subject to startup transients and catalog defaults. A payload within 10% of the catalog mean is required. Structural scenario checks must pass. The engine's throughput sanity check is reported separately because a single truck may underutilize the loader. No calibration or plant prediction is implied. The isolated worker has a 30-second timeout, a bounded input and a fixed seed. The scenario and installed engine source hashes identify the computation without exposing site geometry.

## Process schematic material and recycle routing

Schematic stroke colors represent the stream material, independent of its water contribution. The flotation cleaner and regrind loop use separate directional ports and lanes. The product and tailings boundaries use distinct cleaner ports. The synthetic reference graph remains the source of stream identity and rates.

Shared equipment boundaries distribute stream ports by stable stream identity. Leach extraction and recycle loops use separate tracks. The geometry remains illustrative and preserves the authored stream endpoints.

Schematic streams can be selected with pointer or keyboard. The selected stream shows its authored rate, water contribution, delay and endpoints. The full stream table remains available below the drawing.
