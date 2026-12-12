# BS-4 Dense Shrinkage-Precision Residual: frozen candidate design

Status: **refuted on the authored-synthetic OreBridge benchmark**. No novelty, superiority, field or product-acceptance claim follows.

## Question and evidence

BS-2's factor-neighbor Ridge misses the recall gate and exceeds its false-positive cap. Its identity and permuted-graph ablations show that the authored adjacency alone does not explain the outcome. BS-4 asks a different statistical question: does a full, data-estimated covariance of the frozen predictor's signed residuals contain useful cross-channel information that a sparse process-factor graph misses?

Ledoit and Wolf's linear covariance shrinkage forms a well-conditioned combination of sample covariance and an identity target; their 2004 analysis motivates it when a raw inverse covariance is noisy or unstable ([Journal of Multivariate Analysis, DOI 10.1016/S0047-259X(03)00096-4](https://doi.org/10.1016/S0047-259X(03)00096-4)). The already pinned scikit-learn `LedoitWolf` implementation follows that estimator ([API and reference](https://scikit-learn.org/stable/modules/generated/sklearn.covariance.LedoitWolf.html)). Classical multivariate process monitoring motivates covariance-weighted departures, but Gaussian/independent-sample control limits do not apply automatically to temporally dependent residuals; we use an empirical held-out normal calibration threshold and make no formal false-alarm guarantee.

Credible alternatives: raw empirical covariance is rejected as the primary estimator because inverse sensitivity can amplify finite-sample error; Oracle Approximating Shrinkage adds a Gaussian-oriented estimator but would introduce another tuning/selection arm without a prior reason to prefer it; a diagonal covariance discards cross-channel evidence and is retained as a falsification ablation; GCRC's local graph Ridge was already tested; GDN and GSC-MAD remain cited prior art, not reproduced methods, because they require learned graph/prediction architectures and their reported results cannot be transferred to this 16-channel synthetic residual matrix. Ledoit-Wolf is selected as a small CPU baseline with an explicit condition check and no new dependency.

## Frozen data separation and algorithm

Use the exact forecast checkpoint whose SHA-256 matches `data/derived/state-model.json`. Do not refit or alter the comparator. Generate signed, channel-normalized causal HGB one-step innovations `r_t` with the existing four-lag predictor; the first 14 aligned samples stay unscored.

1. Fit `LedoitWolf(assume_centered=False)` to concatenated finite innovations from healthy seeds 300–303 only. Refuse nonfinite inputs, fewer than 17 fit rows, nonpositive covariance eigenvalues, or condition number above 1e12. Do not silently switch estimators.
2. Let the fitted location be `mu`, covariance `Sigma`, and precision `Omega = inverse(Sigma)`. For each frame, calculate the Gaussian conditional innovation `z_i(t) = [Omega @ (r_t - mu)]_i / sqrt(Omega_ii)`. This is a classical partial-regression residual standardized by its conditional precision scale; no Gaussian distributional calibration is assumed.
3. Compute one higher empirical 0.995 absolute-score quantile per channel from normal-only seeds 304–307. Freeze these thresholds before generating or scoring any held-out scenario. A zero, nonfinite or unsupported threshold refuses the run.
4. Evaluate once on the complete frozen matrix: 12 scenario families × 16 held-out seeds (1000–1015) × four severities (0.5, 1, 2, 4). Keep validity masks, point and event metrics, coverage, per-case TP/FP/FN/TN, delay, paired seed-block bootstrap, checkpoint digest and resource measurements.

The existing gate remains unchanged: pointwise recall must be strictly above 0.8399375, false-positive rate must be no more than 0.0159102, and the 5,000-resample paired 16-seed recall-difference 95% interval must have a lower bound above zero. No threshold selection, model fitting, feature choice, severity selection or acceptance change may use test labels or test metrics.

## Falsification and ablations

Predeclared ablations use the same residual groups, scoring and matrix: diagonal covariance (no cross-channel terms); unshrunk empirical covariance when SPD and condition number ≤1e12, otherwise explicit refusal; and a fixed seed-414 permutation of the fitted location and both precision-matrix axes, applied at scoring/calibration while observations retain their original channel order. This orthogonal relabeling preserves eigenvalues but breaks the mapping between dependency structure and physical channel IDs. Compare full per-channel counts with the exact HGB reference, prior GCRC/SREF/TranAD artifacts, and the same eight original benchmark arms. Independently recompute aggregates and paired intervals from case-level rows. Keep negative results; no superiority, novelty or mine-validity claim follows from passing a synthetic gate.

Falsify the candidate if it fails any joint gate, changes when the committed checkpoint is verified, fails positive-definite/conditioning refusal, leaks fit or calibration seeds, mishandles invalid observations, or if ablations show the gain does not depend on cross-channel covariance. Do not tune after seeing held-out outcomes.

## Resource contract

For C=16 channels and about 600 normal fit rows, fitting costs O(N C² + C³), calibration storage is O(N C), and per-frame score computation is O(C²) with O(C²) model memory (at most 256 covariance/precision coefficients plus vectors). Use the existing CPU scientific stack and bound BLAS threads to two. No GPU, browser inference, network service or new dependency is justified. Measure full matrix wall time, fit time, score p95 per 160-step scenario, peak process working set and exact source/model hashes; report local measurements as synthetic benchmark evidence only.


## Frozen held-out result

The runner used HGB checkpoint SHA-256 `b5a2f385c766f696bf6717bce94ec4e7927c65f987adf2767fe226d9dfdfc5fa`, which the runner verified against `data/derived/state-model.json` before loading. The full matrix produced 1,778,048 comparable channel-points and 16,000 unscorable points. Thresholds were frozen from seeds 304–307 before the 768 held-out scenarios were scored.

| Arm | Recall | FPR | Event F1 | TP | FP | FN | TN | Score p95/scenario |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| HGB reference | 0.83994 | 0.01591 | 0.66838 | 26,878 | 27,780 | 5,122 | 1,718,268 | reference |
| DSPR Ledoit-Wolf | 0.90622 | 0.02361 | 0.66572 | 28,999 | 41,219 | 3,001 | 1,704,829 | 0.0316 ms |
| Diagonal covariance | 0.85016 | 0.01633 | 0.66640 | 27,205 | 28,507 | 4,795 | 1,717,541 | 0.0359 ms |
| Permuted channel identity | 0.86381 | 0.02789 | 0.63951 | 27,642 | 48,696 | 4,358 | 1,697,352 | 0.0303 ms |
| Empirical covariance | 0.90709 | 0.02737 | 0.65773 | 29,027 | 47,797 | 2,973 | 1,698,251 | 0.0336 ms |

DSPR increased recall by +0.06628 over HGB (paired 16-seed bootstrap 95% CI [+0.04334,+0.09331]) but exceeded the fixed FPR limit by 0.00770. Its event F1 was slightly below HGB. The diagonal ablation also narrowly exceeded the FPR cap; permutation and unshrunk empirical covariance increased false alarms further. Therefore BS-4 fails the unchanged joint gate and is not an accepted detector. Do not adjust its thresholds against these test outcomes. Full per-case counts, four calibration thresholds, covariance conditioning, all ablations and runtime evidence are retained in [`results/orebridge-dspr-20261212.json`](results/orebridge-dspr-20261212.json).

The four-arm run took 8.97 s end-to-end on this Windows host; peak working set was 352,743,424 bytes. The full covariance condition number was 5.6805, with Ledoit-Wolf shrinkage 0.2241. Per-scenario scoring p95 was 0.0316 ms. These are local synthetic benchmark measurements, not a production guarantee.
