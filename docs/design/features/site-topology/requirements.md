# Operator site topology

| ID | Requirement | Acceptance |
|---|---|---|
| ST-001 | WHEN a site graph is configured, the gateway SHALL validate its identities, geometry, units, bounds and stream endpoints before admitting observations. The authenticated graph SHALL retain unverified operator provenance. | `tests/test_site_graph.py` |
| ST-002 | WHEN connected to a site graph, the workbench SHALL use its assets, tags, streams and area membership in every spatial view, and restore the public reference on disconnect. Absent equipment SHALL remain absent. | `frontend/src/workbench/site-graph.test.ts` |
| ST-003 | WHEN site identities do not match a supported engine's explicit canonical bindings, the engine SHALL remain unavailable. Site geometry and topology SHALL never be presented as surveyed or independently verified. | `tests/test_site_graph.py` |
| ST-004 | WHEN commissioning a site graph, observations, history, alarms, geometry and evidence SHALL use the same graph revision. A malformed configured graph SHALL fail closed. | `tests/test_site_graph.py` |
| ST-005 | WHEN an operator hovers or focuses site equipment or a stream, the workbench SHALL preview its own evidence outside the drawing. Missing or stale measurements SHALL remain unavailable, and declared rates SHALL remain distinct from observations. | `frontend/src/workbench/asset-preview.test.ts::adversarial: separates live evidence from replay and refuses stale or wrong-asset records` |
| ST-006 | WHEN a selected stream crosses schematic pages, the workbench SHALL show both endpoints and the directed connection, marking the off-page endpoint as linked context. | `frontend/src/workbench/site-topology-page.test.ts::adversarial: retains selected cross-page endpoints without duplicating or inventing equipment` |
