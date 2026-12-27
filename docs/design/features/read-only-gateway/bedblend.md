# Site historian stockpile comparison

## Contract and limits

An operator may bind `ROM.stack_grade` and `ROM.reclaim_grade` to parcel assays in the same mass-percent copper basis. Enable the comparison only after confirming that each historian sample represents one equal-mass parcel of the configured tonnage and that both streams use the same assay and sampling support. The confirmation is a site assertion, not an independent calibration. Source timestamps must identify distinct parcels. Server-confirmation timestamps cannot establish parcel identity.

The authenticated endpoint reads at most 120 raw samples per bound tag over the preceding hour. Both histories must be complete, good, finite and strictly time ordered, contain at least eight parcels spanning five minutes, and end within 15 minutes of evaluation. The shorter span must overlap at least five minutes of the other history. Reject zero input variance. Output variance zero has a defined zero variance ratio and an unavailable finite mixing effect. No interpolation or missing-value replacement is performed.

The pinned BedBlend 0.7.3 public `tonnage_weighted_mean`, `tonnage_weighted_variance`, `vrr` and `mixing_effect` functions compute population statistics using the confirmed parcel tonnage. The ratio compares observed windows. Material residence time, comparable sampling design, assay uncertainty and inventory changes can confound it. It cannot establish causal homogenization or predict stockpile performance. Source times, weights, package version and source digest accompany the result.

Primary sources include [Kumral 2004](https://doi.org/10.1016/j.chemolab.2004.03.010) and [BedBlend 0.7.3](https://pypi.org/project/bedblend/0.7.3/). Spatial simulation and equal-layer theoretical bounds require additional geometry and are outside this comparison. Bounded direct evaluation is sufficient for 120 parcels per stream. A database or GPU would introduce unnecessary transfer and startup costs.

GW-117 requires the gateway and inspector to refuse missing, truncated, unsupported, stale, non-parcel or invalid history and to distinguish site assertions from measured assays. Test the pinned implementation against independent population-moment calculations, including constant input/output, unequal support, malformed data and unauthorized requests. Exercise the real OPC UA historian and browser journey before release.
