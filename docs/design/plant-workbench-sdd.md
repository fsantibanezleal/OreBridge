# Software design: OreBridge workbench

When an operator configures a distinct site graph, area membership follows
declared equipment stages. The global map aggregates directed area transfers
and the detailed schematic displays actual equipment and boundary connections.
The metric plan and 3D scene use the supplied geometry. Stream measurements
require explicit unit-compatible tag bindings. See
[site topology](features/site-topology/design.md).

## Concurrent historian and live reads

Current observations and alarm subscriptions share a reusable OPC UA session.
Bounded historian reads use a second reusable session with the same configured
certificate policy. One history operation is admitted at a time. A competing
request receives a busy response. Cancellation or failure discards only the
history session. Both sessions close on gateway shutdown.

## Operator geometry in the 2D site plan

When a gateway supplies an admitted layout, the site plan projects x/z
coordinates and dimensions at one uniform scale within the selected scope.
Labels are placed independently and may be omitted when crowded. The asset
selector remains available for every footprint. Zoom and a scrollable viewport
permit inspection, with a control to center the selected asset. Dashed links
represent reference connectivity and are not surveyed pipe paths. The public
reference layout retains its illustrative drawing placement.

## Gateway connection lifecycle

Each layout request belongs to a single connection attempt. Starting another
attempt aborts the previous one. Disconnecting or leaving the workbench aborts
the pending request and invalidates its result. The workbench locks the URL
and token while connecting and exposes a cancel action. Only the current
attempt can apply geometry or report an error. The observation poll starts
after the layout has been admitted against the canonical plant graph.

## Water site-plan detail

The water site plan fits the selected transfer, its endpoints and their labels
to the drawing frame. It preserves the authored equipment coordinates and
routes. Plant context restores the full spatial frame. Selecting a transfer
also selects its source equipment in the inspector. Reference water
contributions remain synthetic and are identified as such.

Status: required product design, 2026-11-01. This specification supersedes the former single-global-diagram behavior. Implementation acceptance is defined by [plant-workbench-tdd.md](plant-workbench-tdd.md). Research findings are in [visual-reference-review.md](visual-reference-review.md).

## 1. Product goal

Build one connected mineral-plant application. Operators and engineers start from a global mine-to-plant overview, open an area to see its own detailed process diagram, and move among 2D process schematic, 3D spatial view and data/evidence views without losing asset identity, time, source or provenance.

For connected site observations, show the FL1 dry-solids flow difference and PWT water flow difference where their assets are in scope. Calculate input minus output only from fresh, unit-matched observations within five seconds of each other on their declared freshness time basis. Show the contributing tags, values and times. Missing or asynchronous inputs make the result unavailable. These instantaneous differences exclude accumulation and unmeasured streams and cannot establish balance closure or diagnose a fault.

For connected trends, allow selection of every observed tag bound to the selected asset. Preserve the tag in the URL, show its current quality and freshness time, and retain gaps for invalid or missing samples. A tag from another asset must never be displayed under the selected asset.

Offer a separate on-demand raw historian query for the selected bound tag. Restrict it to one hour and 500 samples, identify the timestamp basis and truncation, and show unavailable history explicitly. Validate graph revision, identity, units, ordering and engineering bounds before plotting. Connection history remains available independently.

Subscribe to read-only OPC UA alarm conditions from configured source-to-asset mappings. Show last reported active/inactive state, severity, quality, message and event time in global, area and equipment views. Initial condition coverage is unknown until events arrive. Never interpret an empty subscription as an alarm-free plant. Bound retained conditions and disclose degraded coverage.

Request the standard OPC UA ConditionRefresh service for the subscription. Mark
retained-condition coverage synchronized only after the start and end events.
Reject regressing interleaved events. Refresh failure, overflow and communication
loss leave coverage incomplete. The gateway invokes only this fixed server
service and exposes no arbitrary method, acknowledgement or control operation.

The product is an observation and engineering workspace. It does not write setpoints or control equipment. Public data is synthetic; a live-site claim is allowed only after a real read-only source is configured and validated.

## 2. Required view hierarchy

1. **Global overview:** complete mine-to-plant flow, major area boundaries, principal solids/solution/water/energy paths, current summary state, alarms/unavailable status, and clear selectable area targets.
2. **Area detail:** a distinct layout and bounded asset/stream set per selected area. It includes local recirculation, selected internal assets, important incoming/outgoing boundaries and labeled links to connected areas. It must not be a crop, highlight, or relabel of the same global graph. `?area=<id>&view=overview` opens the selected area's own overview. Selecting another area while in that overview preserves the overview. Activating a target in the global overview opens its detailed schematic. Discrete area and view navigation creates browser history entries; replay scrubbing replaces the current entry.
3. **Equipment detail:** selected asset identity, description, bound observations, units, status, time/source quality, connected streams, engine contributions and related trends. Area overview cards use the same source boundary: connected views show only accepted, fresh site observations, while replay uses the aligned and validity-masked evidence. Missing site values never fall back to replay.

Required areas:

| Area ID | Display scope |
|---|---|
| `mine-extraction` | Pit/source, shovel and haul route into ROM |
| `crushing-stockpiling` | ROM, primary/secondary crushing, screen and feed transfer |
| `grinding` | Feed bin, SAG/ball mills, drive, cyclone pump/cluster, recirculating load and flotation feed |
| `flotation` | Rougher/cleaner banks, regrind, concentrate and tailings outlets |
| `leach-sx-ew` | Heap/tank leach, PLS/raffinate, SX/stripping, EW and cathode product |
| `thickening-filtration` | Concentrate and tailings thickeners, filter, solids outlets and reclaim-water boundaries |
| `water-balance` | Fresh/make-up, process-water storage, distribution, reclaim, water carried by slurry/solution and declared external boundaries |
| `tailings` | Tailings thickener, TSF and observation context; no geotechnical safety inference |
| `utilities` | Acid supply, return/process-water pumps and tank, electrical supply |

Mining extraction and hydrometallurgical extraction (leaching/SX-EW) are separate, navigable areas.

## 3. Visualization-mode specifications

- **Global overview:** show the full mine-to-plant route in a composed, readable plant map with named area blocks, the main material path, major cross-area links, available source-backed area KPIs, alarm/data-quality state and source/time context. Each area is an actionable target. Selecting it changes the active scope and shows that area’s distinct detail view; hover/focus also exposes a useful area summary. This is the navigation and comparison surface, not a substitute for the three detailed modes.
- **2D site plan:** preserve the richer spatial plan: top-down relative placement of areas and equipment, clear zones/footprints, mine/plant roads and shared services where authored, asset IDs, selected-state linkage, and relevant physical routes. Global mode presents the entire authored site composition; area mode presents a larger detailed spatial composition for that area and its local assets/boundaries. Do not reduce this to a row of area cards, generic symbols, a process-flow diagram, or a crop that leaves the assets too small to identify. Site-plan routes represent authored physical/spatial context; process streams belong in the process schematic.
- **Equipment hover and selection:** hovering or keyboard-focusing an equipment symbol previews its identity, state and available reading in the adjacent inspector; selecting it keeps the inspector open and synchronized with the drawing. The inspector includes tag value/unit/quality/time, connected reference streams, related CAOS evidence, and relevant unbound variables. Reference rates and synthetic replay remain explicitly distinguished from plant telemetry.
- **Process schematic:** present an engineering flowsheet, separate from the site plan. Global mode shows the complete mine-to-product route, distinct concentrator and leach/SX/EW paths, shared utilities/water, and legible area connectors. Each area mode replaces that overview with its own process composition: recognizable equipment symbols by kind, directional and routed streams, local recirculation, all meaningful incoming/outgoing boundaries, stream/material names, rates and units when authored, and labeled off-page connectors. Include the area purpose, route guide, KPIs/boundary summary, provenance, and selected-equipment values alongside the drawing. Do not hide useful information behind hover or collapse it into tiny labels. Missing measurements must be stated as unavailable; authored reference rates must be labeled as reference, not telemetry.
- **3D plant:** show a composed global spatial scene and a genuinely area-scoped scene. Use recognizable, proportionate mine and process equipment, terrain/site context, roads/structures where authored, and stable asset identity. Global framing fits the whole modeled site; area selection reframes to that area and its declared boundary context, with unrelated assets hidden or de-emphasized. Selection and hover reveal a readable equipment card with description, source-backed KPI/value and unit, quality/status, provenance and related streams. Keep the view usable with visible orientation, legend, selection and camera controls. Compose the renderer in the shared Shell `Scene3DFrame`; OreBridge owns authored Three.js geometry, camera behavior and scientific readings. Decorative motion is not a quality criterion; motion is allowed only to explain valid changing data and respects reduced-motion.
- **Trends:** show actual bound time-series channels for the selected asset/area, with channel name, unit, time range, source, quality and evidence class. A synthetic replay channel must be identified as synthetic. If no channel is bound, show a useful no-series state with the asset identity, why it has no series, selectable area channels and relevant process-boundary context. Keep this fallback distinct from the process schematic: do not repeat the full schematic where a trend is unavailable, and never invent a curve.
- **CAOS engines:** show only integrations/artifacts bound to the current area or selected asset. Identify product, engine, version, input/output bindings, source/hash, units, evidence class and availability. Keep integration evidence distinct from live plant telemetry and make missing or incompatible links explicit.

### Universal visualization catalog (ADR-0082)

The plant workbench satisfies the universal six-purpose catalog. These purposes are not interchangeable renderings of one graph; each has a distinct engineering question, source, and linked state.

| kind | plant question | implementation / contract | interactions and linked views |
|---|---|---|---|
| V1 System | How does material move from mine to products and tailings? | Authored `plant.json` graph, boundaries, reference streams; global site/flowsheet and each area's scoped composition | Select an area, asset, or stream; link site plan, flowsheet, asset inspector, and reference context |
| V2 Key component | What are the internal parts and operating context of the selected grinding asset? | SAG mill transverse reference section; component form follows Metso's published mill-liner guidance. Geometry is explanatory, not surveyed or to scale; reading/status comes from the selected authored replay channel or accepted live tag | Select the mill, inspect named shell/liners/lifters/charge/feed and discharge, and compare its authored inlet/outlet reference boundaries; link to plant scene, process schematic, and asset data |
| V3 Domain diagram | What process stages and recirculation boundaries govern the area? | Authored area flowsheet from `plant.json`; water transfer is represented as its own balance graph and units stay dimensional | Select equipment or stream; show corresponding detail and synchronized source/area scope |
| V4 State and dynamics | What is changing over the replay or connected live observation window? | Authored synthetic replay trace, or validated read-only gateway records with timestamps, quality, units and source | Hover for value/time/source; scrub the replay and update selected values; live series are never inferred from replay |
| V5 Method at work | How do the bounded process equations respond to explicit inputs? | `copperRoute` and the 1D settling reference model; inputs and excluded physics are stated; not a calibrated plant model | Change residence time, current or acid; inspect conserved route outputs or the settling profile, and retain synthetic provenance |
| V6 Comparison and decision | How do the available discrepancy methods compare on identical data? | Same selected case, replay time, channel set and threshold from the committed trace and engine artifacts | Compare shared channel axes at a common cursor, inspect method and evidence time, and open source artifacts; no unsupported superiority claim |

The V2 drawing uses a schematic cross-section informed by Metso's technical description of SAG liner profiles and their role in lifting the charge. It does not claim to reproduce the installed mill, its exact liner package, dimensions, or speed. See [Metso, *Mill liners*](https://www.metso.com/globalassets/insights/ebooks/ebook-mill-liners-4491-01-2022-en-cns-lores.pdf?r=3).

The focused Story mode is a guided entry over these same area, asset, replay-time, method, and provenance states. It is reachable from the workbench, and every step carries a source-bound finding, its own visualization and docked evidence panel, and a direct `/story/<step>` link. The story may not synthesize plant telemetry or suppress uncertainty/availability status. Step links retain the entry context; exiting through the in-app launch restores its exact case, area, asset, view, replay cursor and method. A directly opened story without an entry context returns to its step's corresponding workbench view.

The modes share plant IDs, selection, time, source and provenance, but each has its own visual grammar and spatial composition. Global plus area detail are required in the 2D site plan, process schematic and 3D view. A mode change preserves compatible selected area, time and asset; an area change updates the composition, KPIs, asset values, boundaries, trends and integrations together. URL state supports direct links and browser back/forward.

The App route uses the shared `CaseWorkbench`: the replay case is a first-class shell selection, and five instrument groups contain the six plant modes because the shell's sixth tab is the required context write-up. Global overview and 2D site plan are the two explicit modes inside the Plant layout group; Process circuit, 3D scene, Trends, and CAOS engines each have their own group. The mode selector preserves the exact `view` deep link and selection. The shell Focus implementation exposes the supported full-width visualization with a Controls disclosure. `SurfacePage` remains reserved for non-case catalogs or documentation surfaces. Case and method controls stay secondary to the global plant overview.
- One `PlantViewState` owns `areaId`, `viewMode`, `assetId`, `timeCursor`, `sourceId` and selected data layer. URL state supports direct links and browser back/forward.
- The global overview and every required area are available in all three representations. Switching mode preserves selected area, time and asset when that asset exists in the target area. The same generic node/edge SVG cannot stand in for all three modes.

## 4. Information architecture and area content

- The workbench opens on a useful global operational overview, not a scientific case selector. Case/replay/method controls are secondary and remain available without dominating the plant view.
- Global overview shows named areas, process direction, current source/time, known unavailable/alarm state and a small set of source-supported indicators. Every indicator identifies its unit and whether it is live, synthetic replay, authored nominal or engine evidence.
- Each area detail has: (1) concise area purpose and boundary, (2) incoming/outgoing stream values and units, (3) asset-level state/observations with source age, (4) relevant CAOS engine evidence linked to the assets/streams, and (5) related time trends. Hide a metric if no valid source supports it; show explicit “no data” instead of fabricating one.
- Each area detail includes a process-reading guide specific to its circuit: ordered route, engineering checks that help interpret the displayed graph, boundary/evidence limits, and a clear statement of whether values are synthetic, authored reference, engine output or site observations. Guides must be bilingual, graph-consistent and must not imply that general engineering checks are alarms, recommendations or site-specific diagnoses.
- On global plan/overview, hovering or keyboard-focusing an area gives an information preview: area purpose, source/time, status and only supported key input/output flows. Activating an area from the global overview opens its detailed process page. Activating an area from the 2D plan or 3D view keeps that representation active and replaces the global composition with the selected area's spatial view. Area identity, URL, equipment list and selected asset update together.
- Required informational coverage includes mine/extraction throughput; crushing/grinding feed and recycle; flotation feed, concentrate and tailings; leach solution, SX/EW outputs; concentrate/tailings thickener and filtration solids/water; water make-up, process demand, reclaim and external balance boundaries; tailings and utilities context. Every displayed number must resolve to an observation, graph stream, model output or engine artifact.
- Selecting an area changes its diagram, 3D framing, area summary, stream set, equipment list, trends and engine-evidence set together. Selection is not only a highlight or a global panel filter.

- **Focus mode:** the App is the shared `CaseWorkbench`, with the selected case and six visualization modes synchronized to `case`, `view`, area, asset, replay cursor and method. Five instrument groups plus the required context tab obey the shell's six-tab maximum; the Plant layout group contains independently selectable Global overview and 2D site plan modes. Use shell 0.26.4's `focus.railLayout: 'disclosure'`: the selected view opens as the full-width Focus stage, while the existing area/asset/replay/method/source controls stay available behind the shell's Controls disclosure. The product supplies a separate Focus composition: the active global or area visualization is dominant, and a docked selected-equipment inspector remains beside it with supported value, unit, quality, timestamp/source, process connections and linked engine evidence. No floating panel may cover a site-plan target, stream, plot control or 3D inspection point. Keep view legend, provenance and supported KPIs visible; do not collapse them with the old view header. On phone, the visualization leads, the equipment inspector follows it, and configuration stays reachable through Controls. Focus exit returns to the same case, mode, area, asset, replay cursor, language and theme.
## 5. Visual and interaction quality

- Use a purpose-built, consistent symbol set for mine assets, crushers/screens, mills/cyclones, flotation cells, tanks/heaps, SX/EW, thickeners/filters, pumps, conveyors and utilities. Each class has a recognizable silhouette, connection ports and a selected/status treatment. Generic rounded rectangles with equipment IDs are not process equipment symbols.
- Give the global view a composed mine-to-plant layout with visually distinct process areas, directional process paths, a clear solids route and separate water/solution/utility circuits. Line routing must avoid label collisions and minimize crossings; use boundary connectors for long or cross-area routes.
- Give every area detail its own composed layout. The main path, recirculation paths, feed/product/tailings, instrument or engine evidence and off-page boundaries must be distinguishable without zooming into a miniature global graph.
- Use a consistent visual grammar: neutral equipment; separate stream-family color and dash/weight; status shown as a separate badge/outline/shape; visible value, unit, source and age. Color is never the only encoding. Do not use one status color to encode both material class and health.
- At 1440×900 and 390×844, each mode must retain its mode-specific composition, area/view headings, full useful diagram, legend, selected asset, relevant KPIs, source/status and provenance. Labels must not collide with symbols, edges or values. Provide pan/zoom or fit-to-view where the composition requires it, persistent legend and accessible asset hit targets. Phone layouts may pan a large authored drawing horizontally, with a visible scroll cue and no page-level overflow.
- The 3D global view composes the whole plant with visible area boundaries. Each area selection hides unrelated geometry or de-emphasizes it and fits the camera to the selected equipment plus declared boundaries. Per-area 3D is not the global scene with a single object highlighted.
- Motion is restrained and data-driven: replay/live flow indicators communicate valid moving state; animation uses the direction and rate of a valid selected stream when those data exist. No ambient spinning/bouncing, decorative equipment spin, constant pulsing of every edge or movement while paused. `prefers-reduced-motion` disables nonessential movement.
- Normal, warning/alarm, stale, invalid and unavailable states use color plus labels/shapes; missing data never appears as zero or healthy.
- Keep 2D symbols, 3D objects, streams, inspector, trends and engine artifacts joined by the same graph IDs.
- Visual approval requires direct review of desktop and phone captures for global and area views. Geometry checks are necessary but do not prove composition quality; screenshots must be checked for readable values, coherent routing, balanced density, sensible camera framing and distinct visual languages for plan, schematic and 3D.

## 6. Data and CAOS integrations

- `PlantGraph`: stable asset/stream/area IDs, typed process family, directed endpoints, physical quantity/unit, geometry, diagram layout, boundaries and provenance.
- `Observation`: stable tag/asset ID, value or explicit absence, canonical unit, quality, UTC source/receipt timestamps, sequence and source ID.
- `EngineManifest`: product/engine ID, semantic version, artifact/source hash, capability, input/output schema, asset/stream bindings, units and evidence class.
- Adapters expose compatible CAOS engine outputs through one normalized evidence boundary. An adapter can use an existing released artifact or a configured read-only product endpoint. Unavailable/incompatible engines remain explicit; no synthetic data is presented as a running engine or a field measurement.
- The public replay uses committed compact, hash-verified evidence. Site connections are optional and read-only. Credentials remain in memory or a protected backend, never in public artifacts/URLs.
- Water-balance views classify external inputs/outputs separately from internal recycle and show declared balance boundaries. Compute closure only from complete compatible values.

## 7. Non-goals and acceptance boundary

- No plant write/control path, automatic diagnosis claim, as-built geometry claim, geotechnical safety claim or measured benefit claim.
- No reproduction of PlantCraft's appearance or proprietary content. The reference informs navigation and behavior only.
- A successful local build or HTTP response is not deployed acceptance. The canonical HTTPS site must present a valid certificate, verified build identity, working app routes, and area-specific behavior over the deployed browser.


## Area schematic sizing

The area process circuit fits the available desktop width by default, including both boundary columns. An explicit detail control retains full-scale labels and keyboard-scrollable access. Narrow screens start in detail mode and offer fit-to-width. Focus mode retains the same controls and all process information.

## 3D material updates

Collect emissive materials once per scene or import, isolating materials shared across assets. Apply selection and highlight changes only to assets whose emphasis changes. Animation updates particle positions independently. Scope visibility follows area selection.

## Static equipment batching

Batch compatible opaque direct meshes within each authored asset, preserving its identity, material, transforms and shadow settings. Keep incompatible, named, mirrored and nested meshes separate. Imported scenes retain their original hierarchy.

## Read-only gateway session lifecycle

The site gateway retains one authenticated OPC UA client and serializes allow-listed batch reads. Connection or read failure discards the session; the next poll reconnects. Application shutdown closes the session. Source timestamps and quality remain independently validated on each read. The public static app does not host this gateway. See TDD-28 and the session reuse screen.

### Spatial plan rendering and evidence

Project the authored local X/Z equipment positions with a common scale per view. Enlarge small footprints for legibility and move labels and footprints deterministically to avoid collisions. Show reference area envelopes at plant and water scope, keyed to the area controls. These envelopes are display aids, not surveyed boundaries. Draw equipment-kind top views and keep process routing optional, explicitly illustrative, and separate from the spatial drawing. The full directed stream ledger remains available with rates, units and evidence. Water scope lists water contributions in m³/h. No road or geographic north is inferred from the graph.

Equipment footprints use kind-specific top views, including haulage, earthworks, mills, flotation, SX, EW, ponds, pumps, cyclones, filters, electrical equipment and storage. They are illustrative reference drawings, not vendor or surveyed plans.

### Parity reconstruction research

The offline parity experiment is rejected on held-out recall and its topology control. Retain the raw evidence and keep the candidate outside the workbench. No field or novelty claim is supported.

### Engine evidence workspace

The global and area engine views expose every bound reference output in a readable table. Selecting an engine also selects its equipment and exposes its exact source, original output paths, license and provenance. Values retain their original units and are explicitly external references. Process-specific synthetic views remain available for their supported equipment. The global view always lists all bound records.

Acceptance requires all published records and metrics to remain visible, keyboard selection to resolve the corresponding source, and narrow Focus layouts to retain access to the content. Run `node frontend/scripts/check_engine_evidence.mjs <base-url>` against the built preview.

### Copper material balance flowsheet

The leach reference uses illustrative equipment sections and directed copper
streams. The feed, dissolved, transferred and cathode rates retain kg/h units.
Residue, raffinate and remaining solution complete the modeled copper balance.
The SX section represents the two-stage lumped model. Sections are illustrative
and have no surveyed dimensions. Existing process controls update the values.

Acceptance covers keyboard equipment selection, label clearance, mobile Focus,
and the conservation and limiting cases in the process unit tests. Run
`node frontend/scripts/check_copper_route.mjs <base-url>` against the preview.

### Observed flotation reconciliation

The FL1 live workspace projects the three aligned dry-solids flows onto
feed minus concentrate minus tailings equal to zero. It uses equal absolute
weights and a steady-state assumption. These weights require site calibration
before uncertainty or fault claims can be made. Measured values remain visible
alongside estimates. Missing, stale, skewed or negative projected flows are
refused. The browser projection is checked against the Python weighted solver.

### Gateway-executed flotation reconciliation

The workbench requests `analysis=flotation` with its authenticated observation
snapshot. The site gateway executes `weighted_reconcile` on the same read,
using FL1 feed, concentrate and tailings in t/h. It returns the engine source
hash, product version, sequence, timestamps, measured values and estimates.
The working model assumes steady state and equal absolute uncertainty. These
weights require site calibration. Missing, invalid, stale, mismatched or
misaligned observations and negative estimates cause abstention. Solver failure
leaves the observations available. The browser checks the evidence against the
current snapshot and independently projects the balance before displaying it.
The local browser cross-check remains separately labeled. This adapter executes
the OreBridge reference solver. It does not assert execution of an external
CAOS product or operating-site validation.

The same request executes `robust_reconcile` with a Huber threshold of 1.5,
at most 30 iterations and three editable absolute standard deviations in t/h.
The illustrative defaults are 10, 2 and 10. The optional `sigma` query accepts
three finite values between 0.000001 and 1000000. Results include normalized
residuals, iteration count and convergence status. The browser checks parameters,
snapshot identity and numerical agreement before showing gateway provenance.
An estimate that fails to converge within the iteration limit is unavailable.
The browser reference remains separately labeled when gateway evidence is absent.
The workbench requests gateway reconciliation only while the FL1 engine evidence
view is selected. Other views request observations alone to limit solver load.

## Partial 3D scene imports

Imported glTF nodes must bind explicitly to canonical asset IDs. A partial
import replaces only those equipment subtrees, preserving the other reference
assets and their stream connections. Parent transforms are retained in the
reference coordinate system. Connections to imported equipment use its mesh
footprint. Unmapped scene geometry is not imported. The scene identifies mixed
geometry and can restore the complete authored reference. Imported geometry
does not establish a surveyed site layout.
The workbench retains imported files in browser memory for the current session
and reapplies their current asset bindings when a view or area is reopened.
Restoring the reference clears those files. Reloading the page also clears them.

## Stream motion evidence

3D flow markers move only for positive, finite flow evidence in the visible
area. Replay uses a bound trace channel when available and otherwise the
authored nominal rate. An invalid bound replay channel abstains. Live motion
is opt-in and requires a fresh, valid observation for an explicitly mapped
canonical tag, matching stream endpoints and units. Unmapped streams never
inherit reference rates. The site must confirm semantic equivalence when
binding its tags. The marker speed is a bounded ratio to the authored rate,
not a physical velocity or transit-time estimate. Both ordinary and instanced
rendering share the same motion integration. Reduced-motion preferences stop
the markers and disable live animation.

## Live engine mapping inspection

The Source workspace can explicitly inspect the authenticated gateway's declared
input coverage for each executable model. The response binds the graph revision
and reports missing canonical tags, incompatible or mixed clock policies, and
local model configuration validity. The endpoint reads configuration only and
does not access sensor values or run a model. The browser rejects inconsistent
coverage and keeps configuration completeness separate from observed data,
engine execution and site acceptance. The commissioning CLI remains the path
for sampled and executed evidence.

## Reference site-plan connections

Reference area plans show graph-derived connections by default. Orthogonal routing protects endpoint labels and unrelated equipment, trying progressively narrower clearances in constrained spaces. Route badges are placed after routing and avoid equipment, labels and other paths. These paths are illustrative, not surveyed pipes. Water transfer detail retains an explicit plant-context view.

## Server-confirmed values without source timestamps

An OPC UA source timestamp is optional. Under an explicitly configured server freshness policy, a good value with a valid server timestamp can be admitted while its source time remains null. Source-based policies still require a source timestamp. Both gateway and browser enforce freshness, sequence ordering and future-time limits. A server confirmation does not establish the sensor change time.

## Site commissioning checks

Optional commissioning checks validate the operator layout against the canonical graph and wait up to 20 seconds for a complete retained-alarm refresh. The report records a geometry digest and counts without site labels, paths or alarm messages. A structurally valid layout remains operator supplied and unverified. The requested-check result is separate from the observation sample state.

## Connected stream evidence

For connected streams with an explicit canonical measurement binding, the
process ledger and equipment inspector show fresh observations separately
from authored reference rates. Bindings must match stream identity, endpoints,
tag asset and engineering unit. Missing, duplicate, stale or rejected
observations remain unavailable. A total solids flow does not measure the
water contribution of a mixed stream. Site operators must confirm physical
equivalence when mapping canonical tags to source nodes.

## Water site-plan network

The water site plan opens in plant context with all authored water transfers
routed between their equipment footprints. Select a route with pointer or
keyboard to inspect its reference contribution and endpoints. Transfer detail
remains available as an explicit fitted view. Routes are illustrative and avoid
other equipment and labels; they do not establish surveyed pipe locations.
