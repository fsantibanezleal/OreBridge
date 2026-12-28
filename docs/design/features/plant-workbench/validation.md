# Adversarial validation

| requirement | adversarial check | gate |
|---|---|---|
| WB-109 | Supply coincident equipment with unequal dimensions and verify label placement never moves or enlarges footprints. | `frontend/src/workbench/metric-site-layout.test.ts::adversarial: preserves coincident equipment and unequal physical dimensions despite label collisions` |
| WB-108 | Check all water transfer endpoints and route points against the fitted frame. Exercise detail and plant context at desktop and phone widths. | `frontend/src/workbench/site-plan-spatial.test.ts::adversarial: fits every selected water transfer and its endpoint labels without moving equipment` |
| WB-101 | Plant a cyclic stream graph and switch identity; verify traversal terminates and selection remains exact. | `frontend/src/workbench/model.test.ts::adversarial: keeps traversal bounded despite recirculation` |
| WB-102 | Plant missing values and expired live timestamps; verify neither becomes a healthy zero. | `frontend/src/workbench/model.test.ts::adversarial: keeps source change age separate from server confirmation` |
| WB-103 | Plant external glTF buffers and an unknown asset mapping; verify both are rejected. | `frontend/src/workbench/scene.test.ts::adversarial: external resources and unknown mappings are refused` |
| WB-104 | Exercise a narrow viewport, language switch and Focus return with shared selection retained; local-only: the complete browser toolchain runs during workstation release validation. | `tests/adversarial/test_plant_ui.py::test_adversarial_phone_focus_and_selection` |
| WB-105 | Execute the pinned public wheel, verify contact rebound and jaw period, retain the negative upstream validation limitation, and reject an incompatible installed version. | `tests/test_engine_adapters.py::test_adversarial_crushdem_runs_bounded_contact_reference_without_plant_claims` |
| WB-106 | Verify duplicate, nonfinite, unbound and malformed sweep records are rejected in the inspector. | `frontend/src/workbench/CrusherContactPlot.test.tsx::adversarial: rejects unbound, duplicate and malformed sweep data` |
| WB-107 | Check the reference graph for orthogonal routes, area clearance and separate labels. | `frontend/src/workbench/global-overview-routing.test.ts::adversarial: keeps all reference transfers and labels outside area content` |
| WB-110 | Check badge clearance against equipment, other routes and labels. Exercise all area routes and water context in both languages. | `frontend/src/workbench/diagram-layout.test.ts::adversarial: refuses badges over equipment, other routes and existing labels` |
| WB-111 | Render server-confirmed, expired and rejected observations in both languages; preserve clock evidence and withhold invalid values. | `frontend/src/workbench/SiteTrendStatus.test.tsx::adversarial: withholds expired or rejected values while retaining the reason and clock` |
