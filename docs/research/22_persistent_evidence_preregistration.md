# Causal persistence of supervised fault evidence

## Frozen proposal

Issue #35 remains open. FACD provides strong supervised per-channel scores.
Test whether a trailing median of three valid FACD probabilities suppresses
isolated false alerts while retaining sustained faults. This is a proposed
combination, with no claim of novelty or field validity. Median filtering is
established robust processing. [Hampel's robustness theory](https://doi.org/10.1080/01621459.1974.10482962)
provides general context. [Page-style sequential monitoring](https://arxiv.org/abs/2203.03532)
motivates persistence, but its run-length guarantees do not apply here.

Freeze the existing FACD checkpoint and normalization. At each channel and
time, take the median of the current and two preceding probabilities only if
all three observations are valid and consecutive. Otherwise abstain. Compare
against unchanged FACD, HGB and an instantaneous no-persistence ablation on
identical supported points. Also shuffle time within each channel as a
diagnostic for temporal dependence, preserving labels and masks. This control
is offline and cannot be deployed causally.

Calibrate one upper empirical threshold on healthy-only seeds 152000–152031 at
pointwise FPR 0.0159102. Evaluate once on seeds 153000–153015 across the frozen
12 fault families and severities 0.5, 1, 2 and 4. Require recall above both
comparators and 0.8399375, FPR at most 0.0159102, positive paired 16-seed
bootstrap 95% lower recall-gain bounds against both, and report coverage and
onset delay. Require p95 at most 10 ms per scenario, peak memory at most 2 GiB
and total runtime at most 300 s. Measure feature inference and filtering costs
separately and end to end, with one numerical thread. Preserve failed results.

The filter is linear in time and channels for fixed width. It needs two prior
scores and validity flags per channel online. Missing data break the window.
The primary alternative is instantaneous FACD, which has no added delay.
An EWMA would retain longer history and require a smoothing parameter. The
fixed median avoids that tuning choice. Sustained false positives and short
faults can defeat the hypothesis. A passing synthetic test would still require
independent recomputation and separate deployment review.

## Held-out result

Rejected. The 768-case evaluation gives persistent recall 0.94753125 and FPR
0.0101854, compared with FACD recall 0.96259375 and FPR 0.0185045.
The paired recall difference against FACD is -0.0150625. The replayed run
exceeded the 10 ms p95 budget at 18.88 ms. No deployment or superiority claim
follows. The complete per-case report is in
esults/persistent-evidence-20261216.json (SHA-256
38a31fdd6b61458e8647d69eab0b47222e65e1e00c7368ea4c6084692156e61f).
Counts and seed coverage were independently recomputed from that report.
