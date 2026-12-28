# Contract catalog

All boundaries name typed data, two-sided verification and explicit unavailable behavior. The public site replays synthetic reference evidence; the site-local gateway is independently configured and authenticated.

The live MillDEM example is an illustrative contract fixture with synthetic values, not a plant observation or a simulation result.

## Contracts

| id | version | owner | schema file | example | documents | producer test | consumer test | missing-data behavior | provider | model io | swap test | status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| joint-runtime-model | 1.0.0 | scripts/export_joint_pattern_runtime.py | docs/contracts/schemas/joint-runtime-model.schema.json | data/derived/joint-runtime-model.json | data/derived/joint-runtime-model.json | tests/test_joint_runtime.py | frontend/src/lib/joint-pattern-runtime.test.ts | missing: refuse inference or replay; invalid observations abstain | fixture:data/derived/joint-runtime-model.json | - | tests/test_joint_runtime.py | real |
| joint-runtime-replay | 1.0.0 | scripts/export_joint_pattern_runtime.py | docs/contracts/schemas/joint-runtime-replay.schema.json | data/derived/joint-runtime-replay.json | data/derived/joint-runtime-replay.json | tests/test_joint_runtime.py | frontend/src/lib/joint-pattern-runtime.test.ts | missing: refuse inference or replay; invalid observations abstain | fixture:data/derived/joint-runtime-replay.json | - | tests/test_joint_runtime.py | real |
| params-record | 2.0.0 | data-pipeline/pipeline/io/contract.py | docs/contracts/schemas/params-record.schema.json | docs/contracts/examples/params-record.json | docs/contracts/examples/params-record.json | tests/contracts/test_plant_documents.py | tests/contracts/test_plant_documents.py | missing: no scenario is executed; malformed inputs are rejected with reasons | fixture:docs/contracts/examples/params-record.json | - | tests/contracts/test_plant_documents.py | real |
| case-index | 3.0.0 | data-pipeline/pipeline/stages/bake_plant.py | docs/contracts/schemas/case-index.schema.json | data/derived/manifests/index.json | data/derived/manifests/index.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: the site build fails and no fake cases appear | fixture:docs/contracts/fixtures/data/derived/manifests/index.json | - | tests/contracts/test_plant_documents.py | real |
| case-manifest | 5.0.0 | data-pipeline/pipeline/stages/bake_plant.py | docs/contracts/schemas/case-manifest.schema.json | data/derived/manifests/PL-01.json | data/derived/manifests/*.json, !data/derived/manifests/index.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: selected case refuses with unavailable state | fixture:docs/contracts/fixtures/data/derived/manifests/PL-01.json | - | tests/contracts/test_plant_documents.py | real |
| trace | 3.0.0 | data-pipeline/pipeline/stages/bake_plant.py | docs/contracts/schemas/trace.schema.json | data/derived/PL-01/trace.json | data/derived/PL-*/trace.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: no empty numeric trace is substituted | fixture:docs/contracts/fixtures/data/derived/PL-01/trace.json | - | tests/contracts/test_plant_documents.py | real |
| plant-graph | 2.6.0 | data-pipeline/pipeline/model/plant.py | docs/contracts/schemas/plant-graph.schema.json | data/derived/plant.json | data/derived/plant.json | tests/test_plant.py | frontend/src/lib/contract.test.ts | missing: 3D and diagram cannot be bound, show unavailable | fixture:docs/contracts/fixtures/data/derived/plant.json | - | tests/test_plant.py | real |
| engine-evidence | 1.3.0 | data-pipeline/pipeline/io/engines.py | docs/contracts/schemas/engine-evidence.schema.json | data/derived/engine-evidence.json | data/derived/engine-evidence.json | tests/test_engine_adapters.py | frontend/src/lib/contract.test.ts | missing: affected engine panel declares unavailable; no mock engine result | fixture:docs/contracts/fixtures/data/derived/engine-evidence.json | - | tests/test_engine_adapters.py | real |
| state-model | 1.0.0 | data-pipeline/pipeline/model/learning.py | docs/contracts/schemas/state-model.schema.json | data/derived/state-model.json | data/derived/state-model*.json | tests/test_learning.py | frontend/src/lib/contract.test.ts | missing: no model prediction; exact threshold and raw evidence remain separate | baseline:data-pipeline/pipeline/model/baseline.py | in: four past multichannel observations; out: next-step state and calibrated residual; domain: authored normal reference plant | tests/test_learning.py | real |
| observation | 2.1.0 | app/gateway.py | docs/contracts/schemas/observation.schema.json | docs/contracts/examples/observation.json | docs/contracts/examples/observation.json | tests/test_gateway.py | frontend/src/lib/contract.test.ts | missing: no live source connected; replay remains explicitly replay | fixture:docs/contracts/examples/observation.json | - | tests/test_gateway.py | real |
| readiness | 2.0.0 | data-pipeline/pipeline/core/readiness.py | docs/contracts/schemas/readiness.schema.json | data/derived/readiness.json | data/derived/readiness.json | tests/contracts/test_plant_documents.py | frontend/src/readiness/readiness.test.ts | missing: fail static copy, unknown runtime state stays unknown | fixture:docs/contracts/fixtures/data/derived/readiness.json | - | tests/contracts/test_plant_documents.py | real |
| api | 5.1.0 | app/ | docs/contracts/api.openapi.json | docs/contracts/examples/api-unavailable.json | docs/contracts/examples/api-unavailable.json#UnavailableBody | tests/test_live_gateway_reconciliation.py | frontend/src/lib/api.contract.test.ts | missing: gateway returns 503 without a configured source; unauthorized readers receive 401 | fixture:docs/contracts/fixtures/data/derived | - | tests/test_gateway.py | real |
| benchmark | 2.0.0 | data-pipeline/pipeline/stages/ | docs/contracts/schemas/benchmark.schema.json | data/derived/benchmark.json | data/derived/benchmark.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: related numerical evidence is unavailable | fixture:docs/contracts/fixtures/data/derived/benchmark.json | - | tests/contracts/test_plant_documents.py | real |
| downstream | 1.0.0 | data-pipeline/pipeline/stages/ | docs/contracts/schemas/downstream.schema.json | data/derived/downstream.json | data/derived/downstream.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: related numerical evidence is unavailable | fixture:docs/contracts/fixtures/data/derived/downstream.json | - | tests/contracts/test_plant_documents.py | real |
| benchmark-analysis | 1.0.0 | data-pipeline/pipeline/stages/ | docs/contracts/schemas/benchmark-analysis.schema.json | data/derived/benchmark-analysis.json | data/derived/benchmark-analysis.json | tests/contracts/test_plant_documents.py | frontend/src/lib/contract.test.ts | missing: related numerical evidence is unavailable | fixture:docs/contracts/fixtures/data/derived/benchmark-analysis.json | - | tests/contracts/test_plant_documents.py | real |
| learned-comparison | 1.0.1 | data-pipeline/pipeline/stages/learned_compare.py | docs/contracts/schemas/learned-comparison.schema.json | data/derived/learned-comparison.json | data/derived/learned-comparison.json | tests/test_ridge.py | frontend/src/lib/contract.test.ts | missing: second learned comparison is unavailable; never reuse another model's result | fixture:docs/contracts/fixtures/data/derived/learned-comparison.json | - | tests/test_ridge.py | real |
| model-registry | 1.0.0 | models/registry.json | docs/contracts/schemas/model-registry.schema.json | models/registry.json | models/registry.json | tests/test_ridge.py | tests/test_ridge.py | missing: trained model coverage is unknown and validation refuses the release | fixture:models/registry.json | - | tests/test_ridge.py | real |
| cctf-research-result | 1.0.0 | data-pipeline/pipeline/stages/cctf_experiment.py | docs/contracts/schemas/cctf-research-result.schema.json | docs/research/results/orebridge-cctf-20261215.json | docs/research/results/orebridge-cctf-20261215* | tests/test_cctf.py | scripts/verify_cctf_artifact.py | missing: candidate is unavailable and remains excluded from product inference | fixture:docs/research/results/orebridge-cctf-20261215.json | - | scripts/verify_cctf_artifact.py | real |
| site-layout | 1.0.0 | app/site_layout.py | docs/contracts/schemas/site-layout.schema.json | docs/contracts/examples/site-layout.json | docs/contracts/examples/site-layout.json | tests/test_site_layout.py | frontend/src/workbench/site-layout.test.ts | missing: retain authored reference geometry only when explicitly unconfigured | fixture:docs/contracts/examples/site-layout.json | - | tests/test_site_layout.py | real |
| live-milldem | 1.0.0 | app/services/live_milldem.py | docs/contracts/schemas/live-milldem.schema.json | docs/contracts/examples/live-milldem.json | docs/contracts/examples/live-milldem.json | tests/test_live_milldem.py | frontend/src/engine/live-milldem.test.ts | missing: no simulation is returned without admitted observations and configured geometry | fixture:docs/contracts/examples/live-milldem.json | - | tests/test_live_milldem.py | real |
| live-minehaul | 1.0.0 | app/services/live_minehaul.py | docs/contracts/schemas/live-minehaul.schema.json | docs/contracts/examples/live-minehaul.json | docs/contracts/examples/live-minehaul.json | tests/test_live_minehaul.py | frontend/src/engine/live-minehaul.test.ts | missing: no scenario without confirmed site configuration and admitted truck observations | fixture:docs/contracts/examples/live-minehaul.json | - | tests/test_live_minehaul.py | real |
| live-bedblend | 1.0.0 | app/services/live_bedblend.py | docs/contracts/schemas/live-bedblend.schema.json | docs/contracts/examples/live-bedblend.json | docs/contracts/examples/live-bedblend.json | tests/test_live_bedblend.py | frontend/src/engine/live-bedblend.test.ts | missing: no comparable parcel result is returned | fixture:docs/contracts/examples/live-bedblend.json | - | tests/test_live_bedblend.py | real |
| site-plant-graph | 1.0.0 | app/site_graph.py | docs/contracts/schemas/site-plant-graph.schema.json | docs/contracts/examples/site-plant-graph.json | docs/contracts/examples/site-plant-graph.json | tests/test_site_graph.py | frontend/src/workbench/site-graph.test.ts | missing: retain reference graph only when no site graph is configured; invalid configured graphs refuse connection | fixture:docs/contracts/examples/site-plant-graph.json | - | tests/test_site_graph.py | real |
| site-engine-bindings | 1.0.0 | app/site_engine_bindings.py | docs/contracts/schemas/site-engine-bindings.schema.json | docs/contracts/examples/site-engine-bindings.json | docs/contracts/examples/site-engine-bindings.json | tests/test_site_engine_bindings.py | frontend/src/engine/site-engine-bindings.test.ts | missing: no site engine result is inferred or substituted | fixture:docs/contracts/examples/site-engine-bindings.json | - | tests/test_site_engine_bindings.py | real |
| site-engine-bindings-v2 | 1.0.0 | app/site_engine_bindings.py | docs/contracts/schemas/site-engine-bindings-v2.schema.json | docs/contracts/examples/site-engine-bindings-v2.json | docs/contracts/examples/site-engine-bindings-v2.json | tests/test_site_engine_bindings.py | frontend/src/engine/site-engine-bindings.test.ts | missing: no site engine result is inferred or substituted | fixture:docs/contracts/examples/site-engine-bindings-v2.json | - | tests/test_site_engine_bindings.py | real |
| site-engine-result | 1.0.0 | app/site_engine_bindings.py | docs/contracts/schemas/site-engine-result.schema.json | docs/contracts/examples/site-engine-result.json | docs/contracts/examples/site-engine-result.json | tests/test_site_engine_bindings.py | frontend/src/engine/site-engine-bindings.test.ts | missing: no site engine result is inferred or substituted | fixture:docs/contracts/examples/site-engine-result.json | - | tests/test_site_engine_bindings.py | real |

## Missing-data states

Use the base vocabulary available, partial, stale, provider, training and missing. Invalid measurements never become zero or a healthy model estimate. The static site has no live plant connector; actual gateway status is inspected at runtime.


## History

| contract | version | date | change | kind |
|---|---|---|---|---|
| params-record | 1.0.0 | 2026-10-30 | inherited template boundary | initial |
| params-record | 2.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| case-index | 2.0.0 | 2026-10-30 | inherited template boundary | initial |
| case-index | 3.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| case-manifest | 4.0.0 | 2026-10-30 | inherited template boundary | initial |
| case-manifest | 5.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| trace | 1.0.0 | 2026-10-30 | inherited template boundary | initial |
| trace | 3.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| plant-graph | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| plant-graph | 2.0.0 | 2026-10-31 | semantic bindings and explicit timestamp policy | major |
| engine-evidence | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| engine-evidence | 1.1.0 | 2026-12-15 | add explicit deferred-engine state | minor |
| engine-evidence | 1.2.0 | 2026-12-15 | add bilingual evidence disclosure fields | minor |
| engine-evidence | 1.3.0 | 2026-12-27 | type optional bounded terrain geometry | minor |
| state-model | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| observation | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| observation | 2.0.0 | 2026-10-31 | semantic bindings and explicit timestamp policy | major |
| observation | 2.1.0 | 2026-12-16 | optional bounded per-tag refusal reason | minor |
| readiness | 1.0.0 | 2026-10-30 | inherited template boundary | initial |
| readiness | 2.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| api | 1.0.0 | 2026-10-30 | inherited template boundary | initial |
| api | 3.0.0 | 2026-10-31 | replace domain schema with connected plant contract | major |
| benchmark | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| benchmark | 2.0.0 | 2026-10-31 | semantic bindings and explicit timestamp policy | major |
| downstream | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| benchmark-analysis | 1.0.0 | 2026-10-31 | first plant boundary | initial |
| surrogate-model | 1.0.0 | 2026-10-30 | inherited template slot | initial |
| surrogate-model | 2.0.0 | 2026-10-31 | removed and replaced by state-model contract | major |
| learned-comparison | 1.0.0 | 2026-11-01 | paired Ridge extension with explicit reused test-seed design | initial |
| api | 3.1.0 | 2026-11-01 | add typed paired learned comparison component | minor |
| model-registry | 1.0.0 | 2026-11-01 | explicit two-family checkpoint and evaluation completeness | initial |
| cctf-research-result | 1.0.0 | 2026-12-15 | preserve the frozen candidate's result and model artifacts as rejected research evidence | initial |
| api | 3.2.0 | 2026-11-01 | add typed model registry component | minor |
| learned-comparison | 1.0.1 | 2026-11-01 | correct pair aggregate cardinality to exactly two families | patch |
| api | 3.3.0 | 2026-12-16 | add opt-in snapshot-bound gateway WLS evidence | minor |
| api | 3.4.0 | 2026-12-16 | add snapshot-bound Huber evidence and bounded uncertainty inputs | minor |
| api | 3.5.0 | 2026-12-16 | add bounded authenticated OPC UA historian reads | minor |
| api | 3.6.0 | 2026-12-16 | add read-only OPC alarm event observation | minor |
| api | 4.0.0 | 2026-12-16 | synchronize retained OPC UA alarm conditions and change coverage semantics | major |
| plant-graph | 2.1.0 | 2026-12-16 | add optional read-only crusher power tag in kW | minor |
| site-layout | 1.0.0 | 2026-12-16 | authenticated canonical asset geometry overlay | initial |
| api | 4.1.0 | 2026-12-16 | add authenticated optional site layout | minor |
| plant-graph | 2.2.0 | 2026-12-21 | add optional crusher product P80 in mm | minor |
| plant-graph | 2.3.0 | 2026-12-27 | add optional site tag envelopes across plant stages | minor |
| plant-graph | 2.5.0 | 2026-12-27 | add optional SAG dry-solids feed | minor |
| plant-graph | 2.6.0 | 2026-12-27 | add optional ROM parcel assay bindings | minor |
| plant-graph | 2.4.0 | 2026-12-27 | add optional SAG charge filling observation | minor |
| api | 4.2.0 | 2026-12-27 | add bounded on-demand MillDEM endpoint | minor |
| live-milldem | 1.0.0 | 2026-12-27 | first snapshot-bound MillDEM result | initial |
| api | 4.3.0 | 2026-12-27 | add authenticated BedBlend parcel comparison | minor |
| live-bedblend | 1.0.0 | 2026-12-27 | initial bounded site parcel comparison | initial |
| api | 4.4.0 | 2026-12-27 | add snapshot-bound cleaner flotation reconciliation and uncertainty | minor |
| joint-runtime-model | 1.0.0 | 2026-12-27 | frozen portable synthetic detector | initial |
| joint-runtime-replay | 1.0.0 | 2026-12-27 | synthetic observations and independent score references | initial |
| live-minehaul | 1.0.0 | 2026-12-28 | initial bounded truck scenario comparison | initial |
| api | 4.6.0 | 2026-12-28 | add authenticated MineHaul scenario comparison | minor |
| api | 4.6.1 | 2026-12-28 | add authenticated operator site topology | patch |
| site-plant-graph | 1.0.0 | 2026-12-28 | add bounded operator graph with explicit stream bindings | initial |
| api | 4.7.0 | 2026-12-28 | add explicit site engine binding and execution routes | minor |
| api | 5.0.0 | 2026-12-28 | expose multi-asset binding responses and explicit asset selection | major |
| api | 5.1.0 | 2026-12-28 | add explicit observation sequence selection for site engines | minor |
| site-engine-bindings | 1.0.0 | 2026-12-28 | initial operator engine evidence contract | initial |
| site-engine-bindings-v2 | 1.0.0 | 2026-12-28 | initial multi-asset binding contract | initial |
| site-engine-result | 1.0.0 | 2026-12-28 | initial operator engine evidence contract | initial |
