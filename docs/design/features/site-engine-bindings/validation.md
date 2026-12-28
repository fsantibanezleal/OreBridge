# Operator engine binding validation

Use a synthetic site with identifiers different from the reference plant.
Exercise every supported role, reject mismatched units and kinds, and verify
that missing or stale observations cannot become valid model evidence.

| requirement | adversarial check | gate |
|---|---|---|
| EB-001 | Substitute another asset, unit, role or duplicate tag. | `tests/test_site_engine_bindings.py::test_adversarial_binding_rejects_semantic_conflicts` |
| EB-002 | Project a site observation and verify the original identity and clock remain intact. | `tests/test_site_engine_bindings.py::test_adversarial_projection_preserves_site_evidence` |
| EB-003 | Change the graph revision or mapping in an otherwise valid response. | `frontend/src/engine/site-engine-bindings.test.ts::adversarial: refuses mismatched site evidence` |
| EB-004 | Remove or duplicate a required observation and refuse projection. | `tests/test_site_engine_bindings.py::test_adversarial_projection_refuses_missing_and_duplicate_inputs` |
| EB-005 | Execute in equipment detail, navigate to area and global engine views and verify the retained result. | `frontend/src/engine/site-engine-presentation.test.ts::adversarial: excludes bindings from unrelated areas` |
| EB-006 | Change sequence, age or remove input evidence; retain historical comparison semantics. | `frontend/src/engine/site-engine-presentation.test.ts::adversarial: distinguishes configured, exact, changed and missing input evidence` |
| EB-007 | Select the spatial engine layer and inspect the mapped equipment and status. | `frontend/src/engine/site-engine-presentation.test.ts::adversarial: excludes bindings from unrelated areas` |
| EB-008 | Disconnect and verify the operator workspace is removed. | `frontend/src/engine/site-engine-presentation.test.ts::adversarial: rejects responses after disconnect or cancellation` |
