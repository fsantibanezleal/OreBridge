# Connected plant workbench

The graph, scene and diagram share one selected asset and replay position. Source provenance is part of the display state. The public build starts paused on a synthetic case.

| ID | statement | gate |
|---|---|---|
| WB-109 | WHEN operator geometry is admitted, the 2D site plan SHALL preserve x/z coordinates and footprint dimensions at uniform scale, keep labels separate from equipment, and support global and area inspection without claiming reference links are surveyed pipes. | `frontend/src/workbench/metric-site-layout.test.ts::adversarial: preserves coincident equipment and unequal physical dimensions despite label collisions` |
| WB-108 | WHEN viewing the water site plan, the workbench SHALL fit the selected transfer and both endpoint labels without moving equipment, preserve access to the full plant context, and update the inspector on transfer selection. | `frontend/src/workbench/site-plan-spatial.test.ts::adversarial: fits every selected water transfer and its endpoint labels without moving equipment` |
| WB-101 | WHEN an asset is selected the scene, diagram, evidence and trend SHALL use its stable graph identity. | `frontend/src/workbench/model.test.ts` |
| WB-102 | WHEN a source is absent, stale or malformed the display SHALL expose unavailable values and SHALL refuse a healthy state. | `frontend/src/workbench/model.test.ts` |
| WB-103 | WHEN a glTF scene is imported it SHALL reject external resources, unknown asset identities and excessive geometry before binding. | `frontend/src/workbench/scene.test.ts` |
| WB-104 | The app SHALL provide language, keyboard asset selection, timeline and Focus controls on desktop and phone. | `frontend/scripts/check-plant-ui.mjs` |
| WB-105 | WHEN the released CrushDEM reference is shown for the crusher, the app SHALL distinguish the synthetic contact check and laboratory jaw period from plant measurements and disclose the failed upstream jaw validation. | `tests/test_engine_adapters.py::test_adversarial_crushdem_runs_bounded_contact_reference_without_plant_claims` |
| WB-106 | WHEN CR1 has a valid executed CrushDEM sweep, the inspector SHALL allow keyboard selection of an actual run and show requested restitution, computed rebound and their difference against the ideal reference. It SHALL refuse malformed or duplicate sweep records. | `frontend/src/workbench/CrusherContactPlot.test.tsx` |

| WB-107 | THE global overview SHALL route transfers outside selectable area footprints and keep labels clear of all area footprints, strokes and other labels. | `frontend/src/workbench/global-overview-routing.test.ts::adversarial: keeps all reference transfers and labels outside area content` |
| WB-110 | The reference area site plan SHALL show graph-derived process connections by default, preserve equipment labels, and place route badges without covering equipment or other routes. Water detail SHALL retain explicit access to plant context. | `frontend/src/workbench/diagram-layout.test.ts::adversarial: refuses badges over equipment, other routes and existing labels` |
| WB-112 | WHEN Focus hides the explorer rail, area, equipment, visualization and contextual replay configuration SHALL remain operable within the focused workspace at desktop and phone widths. | `frontend/src/workbench/FocusControls.test.tsx::adversarial: keeps area equipment view and configuration available in both languages` |
| WB-111 | WHEN viewing a connected trend, the workbench SHALL show reported quality, declared freshness clock and time, gateway receipt and bounded refusal evidence, while withholding inadmissible values. | `frontend/src/workbench/SiteTrendStatus.test.tsx::adversarial: withholds expired or rejected values while retaining the reason and clock` |
