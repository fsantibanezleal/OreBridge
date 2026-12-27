# Learning connected plant state inference

Work through this single topic in order. Every notebook executes the implemented methods on actual OreBridge synthetic
inputs. The sequence moves from one conservation equation to the limitations of an entire inference experiment.
The [Spanish tree](../es/README.md) has matching paths and computations with its own Spanish prose, comments and figures.

| Topic | Level | Notebook | What the worked lesson teaches |
|---|---|---|---|
| 01 Plant state | 1 · Fundamentals | [Reconcile a flotation parcel](01-plant-state/01-reconcile-a-flotation-parcel.ipynb) | Distribute a measured closure correction with WLS and test sensitivity to feed-meter confidence. |
| 01 Plant state | 2 · Method in practice | [Time, storage and robustness](01-plant-state/02-time-storage-and-robustness.ipynb) | Separate a healthy transport transient and modeled solids accumulation from an injected feed bias, then compare WLS and Huber. |
| 01 Plant state | 3 · Comparison with published methods | [Causal prediction and robust estimation](01-plant-state/03-causal-prediction-and-robust-estimation.ipynb) | Fit histogram gradient boosting, inspect causal lags and disjoint calibration, and compare Huber and TranAD on identical observations. |
| 01 Plant state | 3 · Comparison with published methods | [Adaptive conformal scoring](01-plant-state/04-adaptive-conformal-scoring.ipynb) | Run per-channel W1-ACAS on healthy-calibrated synthetic residuals and inspect its full paired comparison with frozen HGB. |
| 01 Plant state | 4 · Proposed methods | [TASC evidence and refusal](01-plant-state/05-tasc-evidence-and-refusal.ipynb) | Run fusion and quality boundaries, expose ambiguous localization, evaluate timing/engine/topology ablations, and recompute paired uncertainty without concealing negative results. |
| 01 Plant state | 4 · Proposed methods | [Graph residual refutation](01-plant-state/06-graph-residual-refutation.ipynb) | Recompute factor-graph and topology-control evidence, verify the committed counts, and inspect the negative held-out result. |
| 01 Plant state | 4 · Proposed methods | [Sequential evidence refutation](01-plant-state/07-sequential-residual-refutation.ipynb) | Recompute reset-on-invalid CUSUM variants, inspect point and event detection, and retain their false-alarm gate failures. |
| 01 Plant state | 4 · Proposed methods | [Dense precision residual refutation](01-plant-state/08-dense-shrinkage-precision-refutation.ipynb) | Reproduce all covariance arms and preserve the false-alarm gate failure. |
| 01 Plant state | 4 · Proposed methods | [Mode-conditioned residual limits](01-plant-state/09-mode-conditioned-residual-envelope.ipynb) | Refit causal regimes and healthy limits, then reproduce the full negative held-out comparison. |
| 01 Plant state | 4 · Proposed methods | [Supervised diagnosis and causal temporal modeling](01-plant-state/10-fault-assisted-channel-diagnosis.ipynb) | Compare measured FACD results with the unmeasured, preregistered CCTF temporal candidate; test causal structure and inspect the refusal boundary. |
| 01 Plant state | 4 · Proposed methods | [Joint fault patterns](01-plant-state/11-joint-fault-patterns.ipynb) | Inspect causal joint inference, its paired confirmation and threshold tradeoffs. |
| 02 Crusher contact | 1 · Fundamentals | [Contact rebound](02-crusher-contact/01-contact-rebound.ipynb) | Run an equal-mass collision and compare requested and computed restitution. |
| 02 Crusher contact | 2 · Sensitivity | [Time-step sensitivity](02-crusher-contact/02-time-step-sensitivity.ipynb) | Compare contact speed and energy across time steps. No level 3: a matched published crusher comparator is unavailable. |

The fitting example uses scikit-learn's actual maintained estimator. GDN is cited as sensor-relationship prior work and is
not represented as an implemented comparator. The complete matrix is a committed synthetic benchmark; lesson 04 executes
fresh selected scenarios and recomputes analysis from all of its counts. No lesson claims field accuracy or operator benefit.

For setup and execution, start at [the bilingual entry](../README.md). Source definitions and scope live in
`docs/design/SDD.md` and `docs/problem-types/02_state-coherence-experiment.md`.
