# Mining data and prior-art intake

**Reviewed:** 2026-12-16

**Scope:** Determine whether public mineral-processing evidence can validate OreBridge's anomaly method or support a distinct real-process validation lane. No data were downloaded, copied, or added to the product.

## Findings

| Source | Verified contents and rights evidence | Decision for OreBridge |
|---|---|---|
| Krumpak et al., [Predicting milling overload based on sensor data](https://doi.org/10.70314/is.2025.siskdd.21), 2025 | The paper describes 4.32 million two-second observations from a 10 kt/day copper SABC plant supplied by BGRIMM. Its overload label is derived from SAG power thresholds and an upward trend. The paper compares three time-series graph encodings and TS2Vec; its abstract reports TS2Vec as strongest across the tested windows. The proceedings copyright says other uses require contacting the owner/authors. The paper does not provide a downloadable data record or data license. | Strong, directly relevant grinding prior art. The data are not presently an admissible OreBridge benchmark: access and reuse permission are unverified, and the threshold-derived label is a process-state rule rather than independently adjudicated fault truth. Do not reproduce or redistribute the data without permission. Do not claim graph/temporal novelty over this work. |
| [OpenMV zinc-lead flotation cell](https://openmv.net/info/flotation-cell), 2012/2018 | The source page states 2,922 rows, five PLC variables, approximately 30-second sampling, actual mining-company data, and “Usage restrictions: None.” It exposes a CSV download. Its page does not state a recognized license name; a third-party DataHub mirror labels it only “Creative Commons.” | Potential small historical process-behavior check after the original terms and file provenance are frozen. It has no event/fault labels, only five variables, and is a zinc-lead cell rather than the authored copper plant. It cannot establish anomaly recall, a beyond-prior-art result, or live-plant connectivity. “No restrictions” is recorded as the source's wording, not upgraded into a specific license. |
| Oliveira, [Quality Prediction in a Mining Process](https://www.kaggle.com/datasets/edumagalhaes/quality-prediction-in-a-mining-process), 2017 | The Kaggle record is referenced by later papers and dataset catalogs as CC0. It contains 737,453 rows from an iron-ore flotation plant, with fast process tags and hourly laboratory quality measurements. A 2026 open-access study independently identifies this same Kaggle source in its data-availability statement. | Credible real-process validation for a separately specified concentrate-quality forecasting task, after checking the live Kaggle license and exact file version at acquisition. It is not anomaly ground truth; hourly lab measurements repeated across 20-second rows create leakage risk unless time alignment and split boundaries are handled explicitly. It is iron ore, not the authored copper plant, and it is historical, not live telemetry. It does not replace the frozen anomaly gate. |

## Method and data implications

1. Keep the frozen OreBridge detector gate unchanged. None of these sources supplies independent fault adjudication for the current 16-channel cases, so they cannot convert a failed synthetic false-positive/permutation result into a passing result.
2. Treat the BGRIMM paper as direct mineral-processing prior art. A method that combines process graphs with temporal embeddings is not by itself a defensible novelty claim; the paper also reports that its TS2Vec comparator outperformed its graph-only and graph-plus-embedding variants on its stated task.
3. Do not use the OpenMV page's informal restriction statement as a substitute for a license review. If later admitted, keep the original bytes, URL, access date, checksum, schema, timestamp gaps, and the exact terms beside any derived result.
4. A separate iron-ore flotation soft-sensor task is feasible in principle, but must have its own outcome definition, lag-aware temporal split, baseline set, horizon, target-quality metric, and held-out evaluation. No quality-prediction code or UI is claimed by this intake note.
5. No replacement beyond-method candidate is selected. Requiring an algorithm to win on a dataset with no adjudicated anomaly labels would produce unsupported acceptance, not stronger evidence.

## Sources checked

- Krumpak et al. (2025), [proceedings paper](https://is.ijs.si/wp-content/uploads/2025/11/IS2025_Volume-C.pdf#page=43), including dataset description, labeling rule, model comparison, copyright statement, and conclusions.
- OpenMV, [source dataset record](https://openmv.net/info/flotation-cell); DataHub was checked only as a mirror and not treated as the rights authority.
- Kaggle, [dataset record](https://www.kaggle.com/datasets/edumagalhaes/quality-prediction-in-a-mining-process).
- Dong, Gong and He (2026), [open-access paper](https://doi.org/10.1371/journal.pone.0336336), which names the Kaggle data in its availability statement. This corroborates provenance, not the Kaggle license.

**No-go conditions:** Do not ingest any of these datasets into a released build or assert a real-process metric until the exact source file, checksum, terms, unit/timestamp schema, target definition, and leakage-safe evaluation are recorded. Do not describe historical public records as live plant data.
