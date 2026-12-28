# Operator engine bindings

| ID | Requirement | Acceptance |
|---|---|---|
| EB-001 | WHEN an operator declares an engine binding, the gateway SHALL verify the model, equipment kind and stage, exact required input roles, distinct site tags and units against the frozen site graph. | `tests/test_site_engine_bindings.py` |
| EB-002 | WHEN executing a bound engine, the gateway SHALL preserve site identities in the returned evidence and SHALL project only validated inputs into the engine's canonical contract. | `tests/test_site_engine_bindings.py` |
| EB-003 | WHEN displaying a bound result, the workbench SHALL verify its graph revision, binding and input identities before admitting engine evidence. | `frontend/src/engine/site-engine-bindings.test.ts` |
| EB-004 | WHEN site bindings or inputs are missing, ambiguous, invalid or stale, the gateway and workbench SHALL refuse the result without substituting reference values. | `tests/test_site_engine_bindings.py` |
| EB-005 | WHEN an operator opens engine evidence, the workbench SHALL list only explicitly bound equipment in the current area and retain validated results across views for the connected session. | `frontend/src/engine/site-engine-presentation.test.ts` |
| EB-006 | WHEN input values change or become unavailable, retained snapshot results SHALL distinguish current, earlier and unavailable evidence. Historical windows SHALL remain identified as comparisons. | `frontend/src/engine/site-engine-presentation.test.ts` |
| EB-007 | WHEN the spatial engine layer is active, the workbench SHALL locate bound equipment in the current area and identify the evidence state without presenting model outputs as measurements. | `frontend/src/engine/site-engine-presentation.test.ts` |
| EB-008 | WHEN the gateway disconnects, the workbench SHALL discard session results and mappings. Operator identifiers SHALL NOT imply reference-engine bindings. | `frontend/src/engine/site-engine-presentation.test.ts` |
| EB-009 | WHEN multiple assets use the same model, the gateway SHALL select the exact requested asset and refuse ambiguous model-only requests. | `tests/test_site_engine_bindings.py::test_adversarial_multiple_assets_select_exact_binding_and_private_config` |
| EB-010 | WHEN a model needs equipment settings, the gateway SHALL use the explicitly configured asset settings and SHALL NOT reuse a legacy default across multiple assets. | `tests/test_site_engine_bindings.py::test_adversarial_multiple_mills_never_share_implicit_geometry` |
| EB-011 | WHEN multiple assets share a model, the workbench SHALL retain distinct bindings and reject reused tags or duplicate assets. | `frontend/src/engine/site-engine-bindings.test.ts::adversarial: isolates multiple assets using the same engine` |
| EB-012 | WHEN executing a site model, the gateway SHALL read only its explicitly allow-listed input tags and refuse unknown selections. | `tests/test_site_engine_bindings.py::test_adversarial_site_binding_real_opc_ua_reconciliation` |
| EB-013 | WHEN an instantaneous model is run from the workbench, the gateway SHALL use the exact displayed observation batch or refuse an expired or unknown sequence. Historical models SHALL reject snapshot selection. | `tests/test_site_engine_bindings.py::test_adversarial_site_gateway_binds_displayed_snapshot_and_refuses_bad_configuration`; `frontend/src/engine/site-engine-bindings.test.ts` |
