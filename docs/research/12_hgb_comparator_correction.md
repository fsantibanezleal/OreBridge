# HGB comparator correction

The historical FACD and CCTF experiment runners compared signed HGB
innovations to one. The frozen forecast uses absolute normalized residuals.
Negative excursions were therefore omitted from the historical HGB arms.
The corrected [case-level audit](results/orebridge-hgb-comparator-audit-20261216.json)
replays the unchanged checkpoint on the original seeds and masks. It checks
the batched absolute innovations against `forecast_scores`.

| Experiment | Corrected HGB recall | HGB FPR | HGB event F1 | Candidate recall gain, paired 95% interval |
|---|---:|---:|---:|---|
| FACD | 0.847656 | 0.017315 | 0.637147 | +0.094563 [0.058000, 0.134502] |
| CCTF | 0.816594 | 0.018620 | 0.713237 | +0.154656 [0.123219, 0.189720] |

The candidate scores, false-positive rates and rejection decisions remain
unchanged. FACD still misses its resource gate. CCTF still misses its
false-positive and permutation gates. The original JSON files remain
historical records. Their HGB comparison fields are superseded by this
audit. The experiment runners now use the absolute forecast decision.

Run `python scripts/audit_hgb_comparators.py --models-root <directory> --output <report>`
with the pinned experiment environment and the hash-verified forecast
checkpoint from the [v0.02.007 release](https://github.com/fsantibanezleal/OreBridge/releases/tag/v0.02.007).
