# Test-driven acceptance: CAOS Mineral Plant Explorer workbench

These are product acceptance tests, not only code checks. A test fails if a different area selection leaves the same complete asset/stream diagram on screen.

## A. Model and graph tests

| ID | Acceptance test |
|---|---|
| TDD-01 | Every required area ID exists; each required core asset is assigned exactly once; all authored assets are assigned to an area or explicitly classified as shared context. |
| TDD-02 | For each area, the selected asset set is strictly smaller than the global set where appropriate, and its internal stream set differs from every other detail area. Boundary streams resolve to explicit connector nodes; dangling IDs fail validation. |
| TDD-03 | Water view includes every stream with a positive `water_m3_h`, including streams whose material is slurry, solution or electrolyte. It labels m³/h and never treats internal recycle as an external input. |
| TDD-04 | Water-balance closure is unavailable when any required boundary/value is missing, stale, invalid, or unit-incompatible. No missing value is imputed as zero. |
| TDD-05 | Plant snapshot and all engine observations retain asset/stream identity, units, source, version/hash, provenance and timestamp. Incompatible or stale adapter data is refused or visibly unavailable. |

## B. View behavior tests

| ID | Acceptance test |
|---|---|
| TDD-06 | Global process schematic shows every area boundary and the connected mine-to-plant flow. Selecting `flotation` replaces the graph with the flotation detail and its boundaries; grinding and leaching produce their own different nodes, lines, labels and layouts. |
| TDD-07 | The global area selector routes every one of the nine required areas to its own overview, 2D site plan, process schematic, 3D scene, trends and evidence. |
| TDD-08 | Switching among global/area, 2D schematic, 3D and evidence views preserves compatible selected area, asset, source and time cursor. Browser back/forward restores view state. |
| TDD-09 | Selecting a symbol or 3D asset synchronizes inspector, values, trends and engine evidence by the same stable ID. Hovering a 3D asset opens an uncluttered, readable card with identity, state, value/unit and evidence class. Area-boundary assets remain inspectable. |
| TDD-10 | Equipment uses recognizable, ported symbols by kind, not generic ID rectangles. Stream family, direction and status remain separately distinguishable in monochrome and color. |
| TDD-11 | Global overview has an intentional mine-to-plant composition, visible process-area boundaries, distinct solids and water/solution circuits, no clipped areas and no illegible all-plant knot. |
| TDD-12 | Every required area has distinct compositions in 2D site plan, 3D spatial view and process schematic. At 1440×900 the full view remains reachable in the workbench stage; at 390×844 SVG labels keep desktop-scale readability inside a keyboard-accessible horizontal pan region, with a visible scroll hint and no page-level horizontal overflow. Area name, selected asset, values/units, source and status stay visible. |
| TDD-13 | A selected 3D area frames recognizable equipment, process context and declared boundaries; unrelated assets are hidden or de-emphasized. Global 3D frames the entire mine-to-plant extent; empty grid cannot dominate the view. Asset status and selection use the inspector/card and integrated material emphasis, never detached floating status spheres. The ROM stockpile is a low-relief terrain form, not a cone or flat pad. |
| TDD-14 | Each area information panel shows its purpose, input/output boundaries, relevant source-supported metrics, related streams, linked CAOS evidence and trends. Every number has a source, timestamp/time basis, unit and evidence class. Unsupported KPIs are absent. |
| TDD-15 | Replay motion animates only valid flowing streams in the selected view; pausing stops it; no ambient spin or continuous decorative pulsing; reduced-motion disables nonessential animation. |
| TDD-16 | With no real gateway configured, the app states synthetic replay. A configured live source labels source, freshness and quality; stale, bad and missing inputs are visibly unavailable. |
| TDD-16a | Hovering/focusing an overview area reveals its useful preview; activating it from the global overview opens the selected area's detailed process page. The page contains the selected area's own graph, boundaries, equipment and area-specific information. Keyboard activation works. |
| TDD-16b | Opening an area from a global 2D plan keeps the 2D plan active and replaces its global spatial composition with the selected area's spatial composition. The same rule holds for schematic and 3D views; URL, area selector, equipment list and view label agree. Returning to Whole plant opens the global overview. |
| TDD-16c | Selecting an area filters CAOS engine links and method-comparison channels to its core assets; the water-balance scope uses its participating water-bearing assets. Global scope retains all evidence, and areas with no bound engine show an explicit empty state. |
| TDD-16d | In each area schematic, stream-label boxes do not overlap equipment, boundary ports or other labels; boundary cards do not overlap cards on the same side; labels and boundary text stay inside their cards. Oversized diagrams scroll horizontally and show a visible scroll hint. Water-transfer labels do not overlap area cards or one another. The browser geometry sweep requires the expected core equipment count (or expected water-participating area count), verifies the 22 water-linked assets in the global 2D plan, exercises global-overview drill-down, confirms per-area 2D compositions and detailed schematics in English and Spanish, and checks mobile scroll and page overflow for all 18 language/area combinations. Run `npm run check:diagram-geometry -- <base-url>`. |
| TDD-16e | 3D equipment labels separate asset identity from the current value. Missing data uses a localized explicit state (`No observation`, `No live reading`, or `No linked metric`), never an unexplained `?`; numeric labels retain their units. `scene-label.test.ts` checks each unavailable state and numeric formatting. |
| TDD-16f | Stream material families in boundary cards, internal schematic labels and area flow lists are localized in English and Spanish. Unknown future identifiers remain readable. `stream-material.test.ts` covers common and unknown material names. |
| TDD-16g | Each of the nine areas has non-generic English and Spanish process-reading content: its modeled route, at least two process-specific engineering checks and explicit evidence/boundary limits. The guidance is shown with the selected area's detailed schematic, agrees with the authored graph, and cannot label a synthetic reference as plant data. `areas.test.ts` covers completeness, localization, distinctness and key evidence boundaries. |

| TDD-16h | A direct area URL paired with `view=overview` renders that area's own overview and keeps the area, selected asset, visible tab and URL synchronized after direct navigation and browser back/forward. A missing view defaults to global overview for whole-plant scope and area overview for an area scope. |
| TDD-16i | Selecting any equipment in site plan, schematic, 3D or area overview updates a docked equipment inspector without obscuring the visualization. Pointer hover and keyboard focus preview the same asset. The inspector shows identity, role/description, all bound tags with value/unit/quality/source-time/freshness, connected incoming and outgoing streams, and linked CAOS artifacts. Missing bindings and invalid/stale values are explicit; authored stream rates and replay estimates are not called real telemetry. |
| TDD-16j | In focus mode the active view, area identity, view controls, selected equipment and equipment inspector remain usable. The visualization receives the remaining stage width; the inspector is docked beside it and never overlays content. Exiting focus restores the normal shell state and URL. |
| TDD-16k | Each declared critical variable slot resolves to a valid tag binding or an explicit `unbound` state. At minimum the area variable matrix covers mine throughput/haul context; crushing feed/product and screen recycle; grinding feed, power, cyclone feed/recycle and size; flotation feed, air/level, concentrate/tailings and grade/recovery; leach solution/raffinate/acid; SX/EW solution/electrolyte/cathode production; thickener feed/underflow density/overflow solids/inventory; filtration feed/cake/moisture/cycle; water make-up/reclaim/storage/area demand; tailings process flow and monitoring; and utility water/acid/power. Values appear only when supported by a configured observation or declared model/evidence output with provenance. |
| TDD-16l | Focus presents one expanded visualization stage with a docked equipment inspector and essential configuration. The active diagram/scene and inspector do not overlap or clip at 1707×898 and remain reachable on a 390×844 viewport. Returning from Focus preserves view, area, asset, language and theme. |## C. Integration tests

| ID | Acceptance test |
|---|---|
| TDD-17 | Valid CAOS engine manifests are discovered and their outputs appear on the relevant area/asset. Source product, engine/version, hash, unit and evidence class are inspectable. |
| TDD-18 | Missing engine, missing artifact, hash mismatch, unsupported schema, unknown binding and incompatible unit each produce a named unavailable/incompatible state; they do not break other adapters. |
| TDD-19 | The read-only site adapter rejects HTTP except loopback development, invalid credentials, graph-revision mismatch, out-of-order values and future timestamps; it never exposes a write operation. |

## D. Browser/deployment gate

| ID | Acceptance test |
|---|---|
| TDD-20 | Browser matrix visits global plus every required area in overview, 2D site plan, process schematic, 3D, trends and engine evidence; asserts distinct area IDs, node/stream sets, area content, selected-asset detail and per-view screenshots after every selection. |
| TDD-21 | Visual captures at desktop and narrow phone widths show a usable global view and all area views, legend, inspector, source status and no clipped primary interaction. English and Spanish labels work. Review layout balance, hierarchy, line crossings, label/card intersections, information density, value legibility, equipment form, camera framing and animation behavior. Passing geometric assertions alone is insufficient; a reviewer must inspect the rendered screenshots. |
| TDD-22 | The canonical HTTPS endpoint has a valid hostname certificate and enforced HTTPS. `/`, `/app`, data manifests and all SPA routes load the exact deployed commit; browser console has no uncaught errors. HTTP-only is a deployment failure. |
| TDD-23 | Release asset hashes and source tag match the exact deployed commit. The Zenodo GitHub integration produces exactly one software concept record for the current release. |

