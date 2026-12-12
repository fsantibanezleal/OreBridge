# Mode-Conditioned Residual Envelope candidate

Status: implemented and evaluated; refuted by its preregistered joint acceptance gate. No novelty, superiority, or field-performance claim is made.

## Research basis and question

OreBridge's current predictor compares a global per-channel residual threshold across all operating states. Its authored scenarios include repeated source-load transitions. A single pooled limit can spend false-alarm budget in a high-variance operating state while being unnecessarily conservative in a lower-variance state. This candidate asks whether fitting a causal operating-state partition on normal histories and calibrating residual envelopes separately within each state improves held-out detection at the unchanged false-alarm constraint.

Multiple-mode process monitoring is established prior art. The process-monitoring review by Ge et al. discusses why pooling operating modes can distort normal-state models and why transitions and unseen modes complicate monitoring ([Processes 10(2), 335](https://doi.org/10.3390/pr10020335)). Campuzano et al. (2026) compare learned score charts with independently calibrated control limits and a three-consecutive-exceedance rule; their study emphasizes that nominal calibration does not imply identical realized false-alarm rates ([Eng 7(11), 625](https://doi.org/10.3390/eng7110625)). Risk-budgeted conformal detection for TEP is also recent prior art ([RBC-AD, 2026](https://doi.org/10.1080/09540091.2026.2707826)). The implementation uses scikit-learn's documented K-means estimator ([KMeans API](https://scikit-learn.org/stable/modules/generated/sklearn.cluster.KMeans.html)). These methods are not reproduced here. They make mode-aware calibration a relevant comparator, not a novelty claim.

The candidate's specific testable mechanism is to condition the per-channel absolute one-step forecast-error limit on a regime assigned from the causal lag vector available before the target observation. It retains the frozen OreBridge HGB predictor and changes only how normal residual limits are represented. It does not infer operating modes from fault labels, future values, or site telemetry.

## Preregistered algorithm and data separation

The model bundle and its per-channel normalizer are immutable inputs. The HGB predictor is the exact checkpoint in `data/derived/state-model.json`; its digest is checked against that manifest before fitting, scoring, or export.

1. Generate healthy authored-synthetic trajectories for regime fitting with seeds 700–707. Build each causal feature vector from the frozen predictor's four-lag window, normalized by its frozen channel scales. Fit an eight-centroid k-means partition (`n_init=20`, fixed seed 614, Euclidean distance) on these vectors only. No labels or future observations enter regime assignment. Keep the common first-14-sample evaluation warm-up used by the process benchmark; it is not the predictor's lag count.
2. Generate separate healthy calibration trajectories with seeds 4000–4255. For each scored time after the common warm-up, assign the pre-target four-lag vector to its nearest frozen centroid and collect the absolute HGB innovation already normalized by the frozen per-channel threshold. For each of the eight regimes and 16 channels, set the limit to the empirical `higher` 0.995 quantile. A cell with fewer than 1,000 finite calibration values fails closed; no global fallback or held-out retuning is allowed.
3. Evaluate once on all 12 authored scenario families, four fixed severities, and 16 untouched seeds 2000–2015. At each valid scored time, use only the prior four-lag vector to choose the regime, then flag channel `j` when its normalized absolute innovation exceeds that regime/channel's frozen limit. Invalid observations keep the existing explicit quality exclusion; they are not replaced by healthy scores.
4. On the same fresh test cells, reconstruct the fixed HGB comparator with its original global threshold of 1.0. Acceptance remains joint and unchanged: recall strictly greater than 0.8399375, pointwise FPR at most 0.0159102, and a positive 95% lower endpoint for the paired 16-seed block-bootstrap recall difference (5,000 resamples, seed 414). The candidate cannot pass on event metrics alone.

The fitting, calibration and test seed sets are disjoint from each other and from the predictor's original train/calibration seeds. The calibration range is also disjoint from the older 1000–1015 test range already exposed by earlier candidates. The new test range is reserved for this candidate because earlier candidates repeatedly exposed that older matrix; all earlier results remain valid for their recorded experiments, but any later candidate receives a different held-out range. No result on seeds 2000–2015 may be used to choose another configuration.

## Alternatives and failure conditions

Alternatives considered before implementation: keep one pooled HGB threshold (the comparator); fit a Gaussian mixture to residuals (rejected because its score and covariance tail assumptions change more than the regime-conditional empirical limit); use a fixed persistence rule (rejected because it cannot adapt the limit to the current causal operating state); and fit a supervised mode classifier (rejected because state labels are unavailable at inference and would leak scenario taxonomy). K-means is chosen as a small, deterministic, CPU baseline for a low-dimensional, fixed channel set; a native/GPU implementation is not justified for eight centroids and 224 features. NumPy/scikit-learn compiled kernels avoid an interpreted per-feature implementation. Record end-to-end fit and evaluation time, scoring p95, peak working set, cluster occupancy and threshold distributions.

## Frozen result and independent verification

The MCRE runner completed the full 768-case matrix in the pinned environment: Python 3.12.10, NumPy 2.2.6, SciPy 1.18.1, scikit-learn 1.9.1, joblib 1.6.0. The HGB checkpoint SHA-256 is `b5a2f385c766f696bf6717bce94ec4e7927c65f987adf2767fe226d9dfdfc5fa`, exactly matching `data/derived/state-model.json`. All regime/channel calibration cells exceeded the 1,000-value minimum (range 1,185–7,596). The fitted thresholds ranged from 0.26590 to 2.01889 normalized residual units.

| Method on fresh seeds 2000–2015 | Recall | FPR | Event F1 | TP | FP | FN | TN |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fixed HGB global limit | 0.82181 | 0.01679 | 0.65677 | 26,298 | 29,313 | 5,702 | 1,716,735 |
| MCRE regime/channel limits | 0.82644 | 0.01703 | 0.65630 | 26,446 | 29,740 | 5,554 | 1,716,308 |

The paired recall gain was +0.004625 with a 95% 16-seed block-bootstrap interval of [+0.002656, +0.006532]. This positive interval does not rescue the joint decision: MCRE remains below the fixed 0.8399375 recall floor and above the 0.0159102 FPR cap. Compared with the same-block HGB, it adds 148 true-positive points and 427 false-positive points. Event F1 is slightly lower. Coverage is identical (1,778,048 scored and 16,000 explicitly unscorable points).

Family-level results show that calibration did not remove false alarms in frozen-tag, unit, mapping, delayed-delivery and water cases; MCRE's FPR on those groups was 0.02641, 0.02204, 0.02781, 0.01803 and 0.02467 respectively. It improved the bias-family recall (0.7191 vs 0.7075) and engine-family recall (0.8264 vs 0.8189), but lost recall on drift (0.6169 vs 0.6225), imbalance (0.9928 vs 0.9959) and water (0.9772 vs 0.9791). These are descriptions of this fixed result, not a tuning basis.

End-to-end run time was 15.40 s, peak working set 375,484,416 bytes, and regime-assignment plus channel-scoring p95 was 0.4273 ms per scenario. This remains a workstation synthetic measurement, not a production SLA. `scripts/verify_mcre_artifact.py` independently reconstructed every confusion aggregate, the paired interval, coverage and acceptance flag from the committed case rows; verification passed with `accepted=false`. The compact result artifact is [`results/orebridge-mcre-20261212.json`](results/orebridge-mcre-20261212.json).

The candidate is refuted because it misses the joint gate. The run retains every case row, family/severity metrics, paired seed-block uncertainty, checkpoint digest, fit/calibration identities and resource measurements. Do not tune on seeds 2000–2015. The evidence remains synthetic and does not qualify a live process.
