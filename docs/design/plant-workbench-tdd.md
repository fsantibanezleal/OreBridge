# Test-driven acceptance: OreBridge workbench

## Concurrent historian and live reads

`test_gateway_history.py` delays a real OPC UA history operation and verifies
that current observations remain available, competing history is refused and
cancellation leaves the live session usable. `test_gateway_secure.py` checks
that the history session also uses the pinned encrypted channel.

## Operator geometry

`metric-site-layout.test.ts` checks coincident footprints, unequal dimensions,
extreme extents and empty scopes. `frontend/acceptance/check_metric_site_plan.mjs`
checks global and area projection, zoom, asset selection and reference stream
inspection using an adversarial operator-layout fixture.

## Gateway connection lifecycle

`site-layout.test.ts` delivers a layout after its request has been cancelled.
It checks that the old signal is aborted and that finishing the old request
cannot retire the next attempt. A second case verifies that a completed
attempt cannot change subsequent connection state.
`frontend/acceptance/check_gateway_connection.mjs` exercises the same flow in
a browser, including locked credentials, cancellation, replacement and disconnect.

## Water site-plan detail

`site-plan-spatial.test.ts` checks the complete authored transfer set for
endpoint and route containment. Run `node scripts/check-water-spatial.mjs <url>`
from `frontend` to exercise all transfers in desktop and phone Focus mode,
including switching back to the complete plant context.

These are product acceptance tests, not only code checks. A test fails if a different area selection leaves the same complete asset/stream diagram on screen.

## A. Model and graph tests

Historian acceptance requires a real loopback OPC UA history read, bounded/truncated responses, authorization and window refusal, plus browser rejection of mismatched identity and invalid samples. See `tests/test_gateway_history.py` and `frontend/src/workbench/gateway.test.ts`.

Alarm acceptance requires a real loopback OPC UA subscription with active and inactive events, source mapping and ordering refusal, authorization, and browser graph validation. Empty and degraded subscriptions must disclose incomplete coverage. See `tests/test_gateway_alarms.py` and `frontend/src/workbench/gateway.test.ts`.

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
| TDD-07 | The area selector is available from global and detail views. `mine-extraction`, `grinding`, `flotation`, `leach-sx-ew`, `thickening-filtration`, `water-balance`, `tailings` and `utilities` each open their own view. |
| TDD-08 | Switching among global/area, 2D schematic, 3D and evidence views preserves compatible selected area, asset, source and time cursor. Browser back/forward restores view state. |
| TDD-09 | Selecting a symbol or 3D asset synchronizes inspector, values, trends and engine evidence by the same stable ID. Hovering a 3D asset opens an uncluttered, readable card with identity, state, value/unit and evidence class. Area-boundary assets remain inspectable. |
| TDD-10 | Equipment uses recognizable, ported symbols by kind, not generic ID rectangles. Stream family, direction and status remain separately distinguishable in monochrome and color. |
| TDD-11 | Global overview has an intentional mine-to-plant composition, visible process-area boundaries, distinct solids and water/solution circuits, no clipped areas and no illegible all-plant knot. Source-backed global KPIs, provenance, source/time and unavailable states remain visible without hover. |
| TDD-12a | Global and each of the nine area scopes produce a distinct 2D spatial site plan, process schematic, and 3D scene. Selecting an area replaces the complete global composition with the selected area's own detail and updates its title, boundaries, assets, KPIs, data and linked integrations. Each mode has a separate visual grammar; sharing IDs does not mean reusing the same diagram. |
| TDD-12b | 2D site plan represents spatial arrangement: meaningful site zones/footprints, authored roads/shared services, per-area equipment placement, local spatial context, orientation and selection. At global scale it preserves plant context and density; area detail enlarges that area's footprint and displays only its core assets. External process equipment is represented by area boundaries in the area overview/flowsheet. A detailed plan may add graph-matched, illustrative stream context only when it is explicitly marked as authored reference routing, clearly distinct from surveyed physical routes, and subordinate to spatial layout; the graph itself never asserts geographic pipe coordinates. Detailed rates, units, direction, stream IDs and provenance remain available in the area ledger and process schematic. Never draw unsourced corridor/road lines. Asset labels and footprints cannot overlap, leave the SVG, or sit outside the area footprint. It cannot degrade to a row of cards, an ID list or a process flowsheet. |
| TDD-12c | Process schematic represents material/process logic: equipment-kind symbols with ports, clearly directed stream routing, stream/material and valid rate/unit labels, local recycle, named inter-area connectors, boundary input/output terminals and text labels and area-specific process guide. Labels, equipment, connectors and values remain readable without relying on hover. Unsupported instrumentation is identified as unavailable and is never fabricated. The required area coverage is asserted separately for mine extraction, crushing/stockpiling, grinding, flotation, leach/SX/EW, thickening/filtration, water balance, tailings and utilities. |
| TDD-12d | Both global and scoped 3D scenes show recognizable equipment at the intended camera scale, authored site/process context and stable asset selection. Every equipment class must have deliberate, legible geometry; one or two good meshes do not satisfy plant-wide quality. Global camera fits the full model; area camera fits the selected area's assets and declared boundaries while hiding/de-emphasizing unrelated geometry. Hover and selection update the existing docked asset inspector with description, supported values/units, source, quality, evidence class and related streams; no card may cover the scene canvas. The view does not present one-frame startup time as per-frame render performance. No empty grid dominates. No motion is used as decoration. |
| TDD-12e | At 1440×900 and 390×844, each mode retains its own composition, headings, legend, selection, source/provenance and relevant KPI/context. Text does not collide or clip. Large phone diagrams pan inside their own keyboard-accessible region with a visible scroll hint; the page itself does not overflow horizontally. Screenshots for each scope/mode are reviewed for density, hierarchy, readability, spatial truth, process routing, symbol quality, equipment geometry and information completeness; geometry-only checks cannot satisfy this row. |
| TDD-14 | Each area information panel shows its purpose, input/output boundaries, relevant source-supported metrics, related streams, linked CAOS evidence and trends. Every number has a source, timestamp/time basis, unit and evidence class. Unsupported KPIs are absent. |
| TDD-15 | Replay motion animates only valid flowing streams in the selected view; pausing stops it; no ambient spin or continuous decorative pulsing; reduced-motion disables nonessential animation. |
| TDD-16 | With no real gateway configured, the app states synthetic replay. After Connect is pressed, the source remains `connecting` until a snapshot passes contract and observation validation; only then may it say `Read-only plant source`. Transport/contract failures say unavailable, and disconnect returns to synthetic replay. A configured live source labels source, freshness and quality; stale, bad and missing inputs are visibly unavailable. `gateway.test.ts` covers connection-state transitions and distinct localized labels. |
| TDD-16a | Hovering/focusing an overview area reveals its useful preview; activating it from the global overview opens the selected area's detailed process page. The page contains the selected area's own graph, boundaries, equipment and area-specific information. Keyboard activation works. |
| TDD-16b | Opening an area from a global 2D plan keeps the 2D plan active and replaces its global spatial composition with the selected area's spatial composition. The same rule holds for schematic and 3D views; URL, area selector, equipment list and view label agree. Returning to Whole plant opens the global overview. |
| TDD-16c | Selecting an area filters CAOS engine links and method-comparison channels to its core assets; the water-balance scope uses its participating water-bearing assets. Global scope retains all evidence, and areas with no bound engine show an explicit empty state. |
| TDD-16d | In each area schematic, stream labels do not overlap equipment, boundary terminals or other labels; boundary labels stay within the diagram viewport. Process and site-plan views do not render area tiles as cards connected by generic lines. Oversized diagrams scroll horizontally and show a visible scroll hint. Water-transfer lines do not cross one another and their labels do not overlap areas or other labels. The browser geometry sweep requires the expected core equipment count (or expected water-participating area count), verifies the 22 water-linked assets in the global 2D plan, exercises global-overview drill-down, confirms per-area 2D compositions and detailed schematics in English and Spanish, and checks mobile scroll and page overflow for all 18 language/area combinations. Run `npm run check:diagram-geometry -- <base-url>`. |
| TDD-16e | 3D equipment labels separate asset identity from the current value. Missing data uses a localized explicit state (`No observation`, `No live reading`, or `No linked metric`), never an unexplained `?`; numeric labels retain their units. `scene-label.test.ts` checks each unavailable state and numeric formatting. |
| TDD-16f | Stream material families in boundary cards, internal schematic labels and area flow lists are localized in English and Spanish. Unknown future identifiers remain readable. `stream-material.test.ts` covers common and unknown material names. |
| TDD-16g | Each of the nine areas has non-generic English and Spanish process-reading content: its modeled route, at least two process-specific engineering checks and explicit evidence/boundary limits. The guidance is shown with the selected area's detailed schematic, agrees with the authored graph, and cannot label a synthetic reference as plant data. `areas.test.ts` covers completeness, localization, distinctness and key evidence boundaries. |

| TDD-16h | A direct area URL paired with `view=overview`, or an area URL with no view, renders that area's own overview. Selecting an area from the global overview opens that area's detailed process diagram; switching between area overviews preserves the overview, and selection from another mode preserves that representation. Area, selected asset, visible tab and URL remain synchronized after direct navigation and browser back/forward. `frontend/acceptance/check_area_navigation.mjs` checks the area transition and history. |
| TDD-16i | Focus uses shell `CaseWorkbench` disclosure layout: the active view fills the stage while the shell's Controls button opens the existing area, asset, replay, method, model and source controls without shrinking the stage. A product-owned selected-equipment inspector stays docked beside the drawing with asset state, supported value/unit, quality, source/time, connected streams and CAOS evidence; this panel never floats over drawing targets. Keep app identity, view title, selected area, legend, source and provenance visible. Hover previews equipment; selection updates both drawing and docked inspector. On phone, the drawing leads, inspector follows and Controls remains reachable. Exit restores case, view, area, asset, time, language and theme. Merely hiding headers/menus fails. |
| TDD-16j | Adversarial browser checks open all six modes in all nine areas, then check Focus for every mode at desktop and phone widths. The shell has five instrument groups plus its required context tab; Global overview and 2D site plan remain independently selectable modes inside Plant layout and preserve the `view` deep link. The constrained-height global overview exposes all nine area targets and verifies the final area and lower plant row are reachable; the global flowsheet exposes the final area through its own scroll region. Focus equipment selection updates the selected drawing node and docked inspector; replay-time changes update the bound reading. In closed Controls state the Focus drawing stage keeps at least 80% of the 1280×800 viewport width; opening Controls exposes every existing control and does not resize/reinitialize the drawing. For detailed area Focus, the complete desktop drawing fits within the stage at 1280×720 and 1280×800 without hidden vertical overflow; its area metrics, selected equipment and process guide remain available in the docked inspector. The product stage contains no floating HUD over the visualization. Each route renders its mode-specific spatial, flowsheet, 3D, trend/availability or engine-evidence content. Run `npm run check:visual-modes -- <base-url>`. |
| TDD-16k | When the selected asset has no bound trend, the trend view explains the gap, lists selectable area channels and process boundaries, and does not insert a full process schematic into the trend stage. Focus keeps these controls and context visible without substituting another mode's drawing. |
| TDD-16l | Selecting the SAG asset in the 3D view exposes a distinct engineering section with named feed/discharge trunnions, shell, liner plates, lifter bars and charge; it shows an available bound replay/live reading and authored reference boundaries with provenance, links to the manufacturer basis, and labels geometry not to scale. Non-mill selection disables the section control. `check_visual_modes.mjs` verifies the section and live Playwright capture review checks label placement at desktop and phone. |
| TDD-16z | Area overview cards use accepted observations only when a site source is connected. Missing, invalid or stale site values never fall back to replay. Disconnected cards use aligned, validity-masked replay. `model.test.ts` and `frontend/acceptance/check_live_overview.mjs` cover these boundaries. |
| TDD-16r | Live FL1 dry-solids and PWT water differences use only the named, fresh, unit-matched observations within a five-second freshness-time spread. Show the contributing values and times and explain the exclusion of accumulation and unmeasured flows. Missing, duplicate, invalid or skewed observations withhold the result. `live-balance.test.ts` covers signed differences and refusal cases. `frontend/acceptance/check_live_balances.mjs` checks rendered values and missing inputs. |
| TDD-16s | Connected trends allow selection of each observed tag on the selected asset. The URL retains the tag and browser history restores it. Invalid readings show unavailable and leave gaps; tags from another asset cannot be plotted. `frontend/acceptance/check_live_trends.mjs` exercises selection, history and invalid readings. |
| TDD-16m | The Water balance schematic reports the count of aggregated inter-area water routes shown in its diagram, rather than the generic area-boundary count for an aggregation scope. English and Spanish labels agree with the rendered transfer count; authored values stay distinct from site telemetry and closure remains not calculated. `check_visual_modes.mjs` verifies the displayed KPI against the route elements in both languages. |
| TDD-16n | Guided Story is reachable from the workbench. Its three direct routes render distinct global, flotation and SAG-section visuals with source-bound numeric readouts, three non-overlapping callouts and one docked evidence panel; the SAG section keeps its reading in that panel without a duplicate floating reading card. The persistent site header/footer are absent from this focused composition. Home/End and step controls navigate, reader interaction pauses autoplay, and step links preserve the `from` workbench URL. Exit restores case, area, asset, view, replay time and method; direct Story URLs without `from` use the corresponding default return view. `npm run check:story` checks desktop and phone callout containment, inter-card spacing, drawing clearance, pause, links and return state on all three routes. |
| TDD-16o | Every 3D area view composes the authored Three.js scene inside the shared accessible `Scene3DFrame`, with camera/overlay controls, source/provenance legend and a viewport that fills the available stage. The browser matrix checks the scene, toolbar and legend in each area and Focus mode; hover and selection must update the docked inspector while no product card overlays the canvas; it also checks mobile canvas bounds. |
| TDD-16p | For every detailed 2D area plan, every authored internal and boundary stream is routed exactly once from the canonical graph, has direction and a visible boundary terminal where applicable, and retains its stable stream ID, material, rate/unit and reference provenance in the accessible ledger. Routes avoid unrelated equipment and boundary ports, remain within the plan, use distinct material-family styling, and can be selected by pointer or keyboard to update the related asset inspector. English/Spanish, desktop, phone, Focus and scoped 3D remain area-specific. The adversarial browser gate checks graph parity, arrowheads, collisions, port coverage, selection, scroll reachability and mode scope: `frontend/acceptance/check_diagram_geometry.mjs`. |

## C. Integration tests

| ID | Acceptance test |
|---|---|
| TDD-17 | Valid CAOS engine manifests are discovered and their outputs appear on the relevant area/asset. Source product, engine/version, hash, unit and evidence class are inspectable. |
| TDD-18 | Missing engine, missing artifact, hash mismatch, unsupported schema, unknown binding and incompatible unit each produce a named unavailable/incompatible state; they do not break other adapters. |
| TDD-19 | The read-only site adapter rejects HTTP except loopback development, invalid credentials, graph-revision mismatch, out-of-order values and future timestamps; it never exposes a write operation. |
| TDD-24 | CCTF accepts only finite, shape-checked 75×time causal features and explicit validity; invalid points are excluded from loss/metrics and unsupported channels abstain. Earlier logits are invariant to perturbing future inputs. Fit/calibration/test seed blocks are disjoint; the global threshold consumes healthy calibration only. The same held-out cells and CCTF-supported mask are scored against unchanged HGB and strongest prior learned FACD; acceptance requires recall above both, point FPR within the frozen cap, positive paired seed-block lower bounds against both, and label-permutation recall ≤ 0.05. A separate verifier recomputes exact comparator masks, confusion counts, per-channel/seed recall, FPR, seed-block intervals, threshold and model/data/code/lock hashes. Record cold Torch import, CPU-only p50/p95/p99, feature/copy/forward/postprocess costs, host load and peak working set. No candidate is accepted unless every frozen statistical/resource limit passes. `tests/test_cctf.py` and `scripts/verify_cctf_artifact.py` enforce the contract; the candidate must not enter the app unless its evidence is accepted and separately promoted. |

## D. Browser/deployment gate

| ID | Acceptance test |
|---|---|
| TDD-20 | Browser matrix visits global plus every required area in all three representations; asserts distinct area IDs, node/stream sets, area content and per-view screenshots after every selection. |
| TDD-21 | Visual captures at desktop and narrow phone widths show a usable global view and all area views, legend, inspector, source status and no clipped primary interaction. English and Spanish labels work. Review layout balance, hierarchy, line crossings, label/card intersections, information density, value legibility, equipment form, camera framing and animation behavior. Passing geometric assertions alone is insufficient; a reviewer must inspect the rendered screenshots. |
| TDD-22 | The canonical HTTPS endpoint has a valid hostname certificate and enforced HTTPS. `/`, `/app`, data manifests and all SPA routes load the exact deployed commit; browser console has no uncaught errors. HTTP-only is a deployment failure. |
| TDD-23 | Release asset hashes and source tag match the exact deployed commit. The Zenodo GitHub integration produces exactly one software concept record for the current release. |

| TDD-25 | At desktop widths verify all area schematic boundaries fit the scroll region, detail mode enlarges the SVG and allows keyboard scrolling, and fit restores the full drawing. Check EN/ES, focus and narrow-screen access. |
| TDD-26 | Verify shared material isolation, nested asset ownership and zero writes for unchanged emphasis. Measure legacy traversal and cached updates on the authored 36-asset and generated 100-asset scenes; report CPU-only limits. |
| TDD-27 | Verify transformed bounds, ray hits, material and asset identity after batching. Compare synchronized WebGL draw calls, triangles and image differences on the authored scene. Retain CPU/GPU and startup limits. |
| TDD-28 | Verify serialized OPC UA session reuse, failed-connect and read recovery, shutdown and timestamp regression refusal. Compare one-shot and reused reads against a real loopback server. |
| TDD-29 | Screen generated scene scales for sampled selection, WebGL context health, nonuniform canvas output and browser errors. Record functional coverage separately from capacity qualification. |

### Spatial placement regression

Vitest checks deterministic placement, containment and pairwise non-overlap for global and every area, including water scope. Browser geometry checks exercise the optional reference routes, endpoint selection, complete stream ledgers, bilingual navigation and narrow-screen reachability. Run the frontend tests and `npm run check:diagram-geometry -- <base-url>`.

The browser geometry gate checks each displayed equipment drawing against the asset kind in the plant contract. The 0.02.030 production capture and hashes are preserved as historical evidence for the redesign.

### Local live-source journey

The local OPC UA browser journey checks the real read-only adapter and gateway through the workbench, including observed trend history, Focus wording and token clearing on disconnect. Run `python scripts/check_live_browser_journey.py` after building the frontend. It uses a loopback simulator and does not establish site commissioning.

### Parity reconstruction verification

Verify the preregistered report with `scripts/verify_parity_reconstruction.py` and independently replay held-out counts with `scripts/replay_parity_reconstruction.py`. Unit checks cover projection algebra, causality and invalid input refusal.

### Engine evidence workspace verification

The browser check compares the global table to the shipped engine-evidence contract, exercises each source using the keyboard, and checks the mine area in mobile Focus. The visual review of 0.02.032 is retained under `docs/research/results/production-visual-0.02.032` as the baseline for issue #228.

### Copper flowsheet verification

The local browser check exercises all three selectable units, verifies label
clearance and checks the mobile Focus scroll container. Existing process tests
compare the browser calculation against the independent Python bake and check
the conservation and limiting cases.

Gateway acceptance includes a real encrypted loopback OPC UA session with
the correct server certificate and a rejected wrong certificate. Sequence
regression and browser-safe integer tests cover restart ordering. Run
`PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 python -m pytest tests/test_gateway.py tests/test_gateway_secure.py`
with the API environment, plus the local browser journey after building.

Per-tag refusal codes are tested against gateway validation and the browser Focus inspector. Mixed snapshots retain valid records while rejected values remain unavailable.

### Area-aware 3D framing

The camera fits the projected corners of occupied equipment boxes at the current viewport aspect ratio. Elongated areas use an oblique direction across the circuit. Overview and top view recompute their fit independently. Unit tests cover portrait and landscape projection, camera nonmutation, and long-axis orientation. Browser review on the local production build covered leach, water, global and mobile views. Site geometry remains reference geometry.

### Observed flotation mass pull

For FL1, the read-only workspace divides concentrate dry-solids flow by feed
dry-solids flow and multiplies by 100. Both observations must have matching
asset and units, pass freshness and quality validation, and fall within the
five-second alignment window. Zero feed and ratios outside the 0–100% display
range are refused. Copper recovery requires assays and is not inferred.

The definition follows the mass-pull ratio described in
[Fundamentals for the understanding of process development](https://dokumente.ub.tu-clausthal.de/servlets/MCRFileNodeServlet/clausthal_derivate_00002093/Db%20115586.pdf#page=32).
Unit checks cover missing, stale, skewed and incompatible observations.
The loopback OPC UA browser journey checks the rendered value and source label.

### Observed flotation WLS

The browser uses the single-equation equal-weight projection of
`weighted_reconcile`. The shared reference cases are checked with
`python scripts/verify_live_wls_parity.py` in the pipeline environment.
Frontend tests verify conservation, nonnegative-domain refusal and parity.
The loopback OPC UA journey checks the measured and estimated table.

### Observed flotation Huber reconciliation

The live FL1 workspace runs the all-valid, no-engine branch of TASC with
editable standard deviations and a fixed Huber threshold of 1.5. Initial
uncertainties are illustrative. The solver reports measured values, estimates,
normalized adjustments and convergence. Missing or skewed observations and
negative estimates and results that fail to converge within 30 iterations are refused.
Gateway evidence must also declare convergence before the browser admits it.

Run `python scripts/verify_live_huber.py` in the pipeline environment to
verify the reference cases. Frontend tests compare the browser calculation
with those cases. The loopback browser journey exercises uncertainty editing
and refusal. No engine pseudo-observations or site calibration are implied.

### Observed water boundary volume

The PWT workspace integrates inflow minus outflow using the composite
trapezoidal rule on the midpoint of aligned observation times. The last
continuous segment is used, with a six-second maximum gap and five-second
maximum inter-tag skew. Repeated timestamps do not add volume. Missing or
mixed-basis samples break the segment. The result is measured boundary volume,
not measured tank inventory. Unmeasured flows can change actual storage.

The [USGS balance example](https://pubs.usgs.gov/of/1990/ofr90-183/pdf/ofr_90-183.pdf#page=61)
explains inflow, outflow and accumulation. The [SciPy trapezoid documentation](https://docs.scipy.org/doc/scipy/reference/generated/scipy.integrate.trapezoid.html)
describes integration over ordered sample coordinates. Unit tests cover irregular
intervals and invalid segments. The loopback browser journey checks the water area.

### Observed thickener boundary rates

CTH and TTH each show aligned feed minus underflow mass rates and their
underflow/feed ratio. The site must confirm a common mass basis for both tags.
A zero feed makes the ratio unavailable. Ratios above 100% can occur during
transients. Overflow and accumulation are unmeasured, so the ratio cannot
establish solids recovery or closure. The [Perry handbook](https://schneider.cheme.cmu.edu/Files/Perry%27s%20Chemical%20Engineers%27%20Handbook%207th%20Edition/18.%20Liquid-Solid%20Operations%20and%20Equipment.pdf#page=64) describes the two outlet boundaries.

The reference settling profile is scoped to CTH and TTH. TSF and PU2 use their
own bound engine evidence. Tests cover both ratios and invalid observations.

### Gateway WLS acceptance

`tests/test_live_gateway_reconciliation.py` checks authenticated opt-in,
same-snapshot execution, missing and invalid inputs, timestamp skew, solver
failure and a real loopback OPC UA read with a stale-source refusal.
`frontend/src/engine/gateway-wls.test.ts` checks snapshot and numerical
agreement. `frontend/acceptance/check_live_balances.mjs` covers the displayed
provenance and missing-input state in a browser. Loopback evidence does not
establish operating-site commissioning.

### Gateway Huber acceptance

The loopback OPC test checks WLS and Huber against the same read and refuses
stale data. API tests cover custom uncertainty, invalid parameters and solver
failure. Gateway evidence tests reject altered estimates, scores, parameters,
timestamps and sequences. Huber convergence is exposed explicitly.

## Historian clock boundary

Historian windows end at the selected tag’s validated gateway receipt time. This avoids rejecting a request when the browser clock runs ahead of the gateway. Missing, unzoned, stale or excessively future receipts are refused. The displayed window retains its exact start and end. The gateway continues to enforce its own clock and one-hour bound. See `frontend/src/workbench/gateway.test.ts`.

Historian responses must also match the selected live tag’s freshness basis. A source-time window cannot silently become a server-time window after a gateway configuration change.

## Crusher power reference comparison

The optional CR1.power read-only tag uses kW. The comparison requires explicit confirmation of equivalent power definitions and boundaries, a fresh good-quality observation, and the exact pinned ChancaDEM G01 source. It reports the measured-minus-reference difference without interpreting it as a prediction. Tests reject duplicate, stale, mismatched, altered and missing evidence. The synthetic 16-channel replay remains unchanged.

## Reference site-plan connection acceptance

The badge test supplies obstructed routes and verifies clearance or abstention. Browser acceptance checks every area in English and Spanish, verifies graph-derived routes and selectable endpoints, toggles connections, and explicitly opens water plant context.

## Server-only timestamp acceptance

A loopback OPC UA server returns values with null source timestamps and current server timestamps. Check live flotation execution, then reject missing required timestamps, stale or future confirmations and regressing sequences. Browser acceptance exercises the rendered flow differences and gateway evidence with null source times.

## Partial scene import acceptance

`frontend/src/workbench/scene-import.test.ts` checks parent transforms, retained
equipment and shared resources, and refuses missing, nested or empty assets.
The loopback browser journey imports a partial glTF, rejects an unknown asset
without changing the scene, switches areas and views, checks the retained asset
count, then restores the authored reference.

## Stream motion acceptance

`frontend/src/workbench/flow-motion.test.ts` checks zero, stale, missing,
wrong-unit, changed-endpoint and invalid replay evidence, bounded integration
and pause/resume. `frontend/src/workbench/stream-batches.test.ts` checks the
instanced path. The real loopback browser journey checks live opt-in and
reduced-motion behavior in the 3D scene.

## Site commissioning acceptance

Test invalid and missing layouts, incomplete and timed-out alarm refreshes, redaction and a real loopback retained condition. Requested checks must fail the command when unconfigured or incomplete. A successful refresh does not establish site alarm coverage beyond the configured sources.

## Connected stream evidence acceptance

The stream evidence tests refuse changed endpoints, duplicate tags, mismatched
units and stale or bad observations. Zero is a valid measurement. The loopback
browser journey verifies the area ledger and selected equipment inspector show
the bound value and timestamp, and an unbound stream remains unavailable.
Reference water contributions are never replaced by total solids measurements.

## Water site-plan network acceptance

The default context includes each authored water transfer exactly once.
The spatial test checks deterministic routing under reordered inputs.
The desktop and phone browser check selects a route with the keyboard,
iterates every transfer in detail mode and returns to the full context.
