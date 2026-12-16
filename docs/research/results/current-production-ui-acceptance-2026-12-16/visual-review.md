# Visual review: OreBridge 0.02.016

## Release and evidence

- Public app: <https://orebridge.fasl-work.com>
- Exact deployed release: `0.02.016`, main SHA `7c02fc27385fde9531d98bd900f23f4d3912ea71`.
- Source: public synthetic/reference replay. It is not a commissioned plant feed or surveyed layout.
- Browser capture: Chromium, 1440 × 900, English, light theme; 56 supported routes (whole plant: overview and 2D site plan; nine areas × six modes). `build-0.02.016/manifest.json` records each PNG size/hash, route, build and capture metadata. `review.json` records per-route review and owner-acceptance state.
- The reviewer inspected six mode contact sheets and detailed screenshots of the global overview, flotation plan, water-balance circuit and grinding scene. The evidence is reproducible using `frontend/scripts/capture_production_visual_matrix.mjs`.
- Exact-live browser checks passed: `frontend/scripts/check_visual_modes.mjs` covered all six modes × nine areas, 12 desktop/phone Focus routes, and SAG section; `frontend/acceptance/check_diagram_geometry.mjs` covered all nine area plans and schematics in EN/ES, stream graph parity/selection, phone and Focus reachability, global drilldown and scoped 3D. `scripts/check_live.py` verified the exact deployed SHA, HTTPS, routes and 404 behavior.

## Findings by mode

| Mode | Observed on the current release | Remaining boundary or quality work |
|---|---|---|
| Global overview | Whole-plant flowsheet shows nine process areas, 36 connected assets, 47 directed streams, material families, reference rates and area drilldown. All nine targets are visible at the tested desktop size. | Dense stream labels are small at 1440 × 900. Values are authored reference data; no reconciled plant balance is claimed. |
| 2D site plan | The global plan retains the full plant map; each of the nine areas has its own equipment and graph-derived streams, stable stream IDs, direction, boundary terminals and material styling. Flotation and utilities show routed feed/product paths rather than disconnected equipment symbols. | All placement is authored reference geometry, not a mine survey or approved civil layout. Area-specific roads, buildings and surveyed coordinates are not available. |
| Process schematic | All nine area circuits have distinct equipment and process routes. Water balance shows seven aggregated inter-area transfers and labels closure as not calculated. | Dense diagrams can extend below the standard viewport and use the visible scroll region. Focus mode fits the full water-balance drawing and keeps evidence docked at 720/800 px. Rates remain synthetic/authored; they are not an operating reconciliation. |
| 3D scene | All nine selections produce area-scoped scenes with recognizable, distinct equipment families, camera controls and an explicit reference-geometry label. Asset selection and hover evidence pass. | Equipment models are stylized explanatory geometry, with visual detail varying by area; they are not manufacturer CAD or surveyed plant models. |
| Trends | Bound replay channels show observation and model traces. Areas without a channel show an explicit unavailable state and process context rather than a fabricated series. Replay-time selection updates the displayed reading. | Available curves are synthetic. No plant historian/live telemetry is configured; some process assets have no bound trend series. |
| CAOS engines | Engine evidence is area/asset-linked with provenance and distinct evidence records where available; empty areas remain explicit. | These are imported/versioned reference evidence adapters, not proof that remote CAOS products are executing live against an operating plant. |

## Review disposition

The 0.02.016 release passes the exact-live route, interaction, geometry, localization, Focus and 3D scope checks listed above. The screenshots confirm the new area stream routing is present in the released plan and that the global and detailed views are distinct. Visual review is not owner approval: issue #52 remains open for remaining media rows and Felipe's design acceptance. Field telemetry, surveyed geometry and plant-balance closure remain unverified and are not inferred from this evidence.
