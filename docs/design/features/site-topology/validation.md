# Operator site topology validation

Use a synthetic site with different identifiers, fewer assets, a recycle
stream and a missing reference area. Verify graph admission, unit and tag
binding, rejection of duplicate identities and dangling endpoints, and
authenticated graph access. Check graph revision consistency for observations
and history. Exercise global, area, site-plan, schematic and 3D selection,
then disconnect and verify the reference is restored. A passing synthetic
fixture does not establish an operating-site survey or acceptance.

| requirement | adversarial check | gate |
|---|---|---|
| ST-001 | Plant duplicate identities, dangling endpoints, invalid bounds, wrong units and nonfinite geometry. | `tests/test_site_graph.py::test_adversarial_site_graph_refuses_invalid_identity_and_geometry` |
| ST-002 | Remove reference assets and introduce a different site topology; verify reference equipment cannot leak into the selected area. | `frontend/src/workbench/site-graph.test.ts::adversarial: prevents reference equipment leaking into site areas` |
| ST-003 | Change a canonical tag unit and omit a supported engine's inputs; verify identity refusal and unavailable results. | `tests/test_site_graph.py::test_adversarial_site_graph_preserves_canonical_engine_binding_and_refuses_absent_inputs` |
| ST-004 | Change the graph file after startup and request it without credentials; verify the frozen authenticated boundary. | `tests/test_site_graph.py::test_adversarial_site_graph_is_frozen_and_authenticated` |
| ST-005 | Supply wrong-asset, stale and missing records; verify no replay fallback. Hover equipment and focus a stream in the operator schematic, then select it with the keyboard. | `frontend/src/workbench/asset-preview.test.ts::adversarial: separates live evidence from replay and refuses stale or wrong-asset records` |
| ST-006 | Select a stream spanning two pages, navigate to the destination page and verify the source remains linked. An unrelated page and unknown endpoint must not create equipment. | `frontend/src/workbench/site-topology-page.test.ts::adversarial: retains selected cross-page endpoints without duplicating or inventing equipment` |
