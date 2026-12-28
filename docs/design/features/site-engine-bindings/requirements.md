# Operator engine bindings

| ID | Requirement | Acceptance |
|---|---|---|
| EB-001 | WHEN an operator declares an engine binding, the gateway SHALL verify the model, equipment kind and stage, exact required input roles, distinct site tags and units against the frozen site graph. | `tests/test_site_engine_bindings.py` |
| EB-002 | WHEN executing a bound engine, the gateway SHALL preserve site identities in the returned evidence and SHALL project only validated inputs into the engine's canonical contract. | `tests/test_site_engine_bindings.py` |
| EB-003 | WHEN displaying a bound result, the workbench SHALL verify its graph revision, binding and input identities before admitting engine evidence. | `frontend/src/engine/site-engine-bindings.test.ts` |
| EB-004 | WHEN site bindings or inputs are missing, ambiguous, invalid or stale, the gateway and workbench SHALL refuse the result without substituting reference values. | `tests/test_site_engine_bindings.py` |
