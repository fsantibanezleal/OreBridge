# Conditional state filtering of fault evidence

## Preregistration

The trailing median reduced false alerts but lost recall relative to FACD.
Test a different mechanism that models persistence and dependence between
successive classifier scores. The proposed filter estimates a two-state
fault process per channel and a categorical emission conditioned on the
previous score bin. A causal forward recursion marginalizes the latent state.
The standard forward recursion is described by
[Rabiner](https://www.cs.cmu.edu/~guestrin/Class/10701/readings/hmms-rabiner.pdf).
This adaptation makes no novelty or field-performance claim.

Fit supervised transition and emission counts on synthetic seeds 161000–161015
across all 12 families and severities 0.5, 1, 2 and 4. Freeze the existing FACD
checkpoint. Use fixed score boundaries 0.01, 0.03, 0.07, 0.15, 0.3, 0.5, 0.7,
0.85, 0.93, 0.97 and 0.99. Smooth transitions with one count per outcome and
conditional emissions with ten counts distributed according to the channel's
unconditional state-specific emission. Reset on invalid observations. Use the
class prevalence for initialization. No future observations enter inference.

Calibrate one pooled threshold on healthy seeds 162000–162031 at FPR 0.0159102.
Evaluate once on seeds 163000–163015 across the full frozen matrix. Compare
FACD and HGB on identical supported points. Require recall above both and
0.8399375, FPR at most 0.0159102, and positive paired 16-seed bootstrap lower
95% recall differences against both. Use 5000 resamples. Require p95 at most
10 ms per scenario, peak memory at most 2 GiB and total runtime at most 300 s.
Measure end-to-end score latency and filter latency separately. A transition-
independent emission ablation tests whether temporal state helps. Preserve
failed results and do not tune on the held-out seeds.

The model assumes first-order state transitions and conditional dependence
through the previous score bin. Overlapping FACD features can violate these
assumptions. Sparse fault states and changes in operating regime can defeat
the method. Compare the conditional filter with an independent-emission variant
and the unchanged FACD. A successful synthetic result still requires separate
review before any production integration.

## Inference implementation experiments

The serial implementation exceeded the end-to-end latency gate. Normalized
matrix prefix products preserve the same forward recursion and were checked
against explicit state paths and the serial implementation, including gaps.
An optional native numeric-tree reader evaluates the pinned FACD trees in C++.
The adapter refuses categorical trees and nonfinite inputs. It requires a
locally compiled library and remains research-only until separately validated.

Build `data-pipeline/native/facd_predict.cpp` as a shared library outside the
checkout. For example, use `c++ -O2 -shared -fPIC facd_predict.cpp -o <external>/facd.so`
on Linux or `cl /O2 /LD facd_predict.cpp /Fe<external>\facd.dll` from an x64
Visual Studio developer shell with its working directory outside the checkout.
On Windows direct compiler intermediates and temporary files to external
storage as well. Set `OREBRIDGE_FACD_LIBRARY` to run the native parity test.
The evaluator accepts `--native-library <library>` and records its digest.

## Held-out result

The conditional filter reached recall 0.969375 and FPR 0.014356 against
FACD 0.955469 and 0.018336. Its paired recall gain was 0.013906 with a
95% seed-block interval of [0.006780, 0.022188]. The native replay reached
7.04 ms p95 and passed the predeclared numerical gates. The independent-
emission ablation was stronger at recall 0.971031 and FPR 0.013679.
Consequently the experiment does not establish a benefit from conditioning
emissions on the preceding score. No novelty or field benefit is claimed.

All three reports contain identical aggregate counts. The native report is
`results/conditional-state-filter-native-20261216.json` with SHA-256
`133405d9b281cd0d2014c9efea8c69eefae21b09af58bbe65700686fdedb60b8`.
Counts and all 768 cases per arm were recomputed from each report. The
exposed test block cannot serve as confirmation for a revised method.
