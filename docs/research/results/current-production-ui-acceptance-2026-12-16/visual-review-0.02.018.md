# Exact production visual review: OreBridge 0.02.018

## Release and evidence

- Public app: <https://orebridge.fasl-work.com>
- Exact production main SHA: `3839a802c45ad1d9f34616b5d03d3a1f14e6990e`.
- Chromium captured the whole-plant overview and 2D plan plus six modes for each of nine areas (56 routes, 1440 × 900, English/light). `build-0.02.018/manifest.json` records exact build identity, each route, PNG byte count and SHA-256; capture completed with zero page errors.
- Reviewed the global overview/plan and contact sheets for overview, site plan, schematic, 3D, trends and CAOS engines. Detailed review included global overview, flotation plan, Water Balance circuit and crushing/stockpiling 3D.
- Exact-live checks passed: all six visualization modes × nine areas, 12 desktop/phone Focus routes, nine Focus schematics at 1280 × 720, Focus Water Balance at 720/800 px, and the SAG key-component section. Bilingual plan/schematic geometry, graph routes, selection, hover evidence, phone reachability and 3D area scope passed.
- The 1440 × 900 production regression sends a real mouse-wheel event over the Water Balance diagram: the region reports 490 px visible / 564 px content, then scrolls 74 px to reveal the lower areas; zero browser errors. HTTPS build/SHA, all routes and real 404 behavior pass `scripts/check_live.py`.
- Source data remains synthetic/reference replay; no live facility telemetry, surveyed geometry or closed water balance is implied.

## Findings by mode

| Mode | Current result | Boundary |
|---|---|---|
| Global overview | Whole-plant flow sheet displays nine process areas, 36 connected assets, 47 directed streams, material families, authored reference rates and area drilldown. | Label density is high at the full-plant scale. Rates are reference values, not a reconciled operating balance. |
| 2D site plan | Whole-plant plan and nine area layouts are distinct. Area plans retain graph-derived routes, stable stream identities, direction, boundaries and equipment-specific detail. | Locations are authored schematic geometry, not survey coordinates or a mine/civil plan. |
| Process schematic | Nine area circuits render with their own assets and routes. The Water Balance diagram now exposes vertical and horizontal scroll at normal desktop heights; wheel input reaches lower areas, and Focus layouts keep the full circuit and data panel reachable. | Flow rates are synthetic/reference values. Water closure remains explicitly not calculated. |
| 3D scene | Nine area-scoped spatial scenes render distinct equipment families; selection/hover uses the docked asset evidence panel without a duplicate floating card. | Models are stylized reference geometry, not manufacturer CAD or surveyed plant geometry. |
| Trends | Replay values and model traces appear only where channels are bound; areas without a series show an explicit no-series state and area context. | Replay is synthetic and not historian telemetry. |
| CAOS engines | Asset-linked engine evidence and provenance render where artifacts exist; no-evidence areas stay explicit. | Imported/pinned evidence does not prove remote engines are executing live against an operating plant. |

## Disposition

The 0.02.017 lower-area reachability defect is fixed and the exact 0.02.018 production test passes. The release matrix and route checks validate the implementation, but they are not Felipe's visual/design acceptance. Issue #52 remains open for owner acceptance and any requested design corrections. Issue #1 remains open for live plant commissioning, scientific method acceptance and capacity evidence.

## Contact sheets

- [Whole-plant overview and 2D site plan](build-0.02.018/contact-global.jpg)
- [Overview](build-0.02.018/contact-overview.jpg)
- [2D site plans](build-0.02.018/contact-site-plan.jpg)
- [Process schematics](build-0.02.018/contact-schematic.jpg)
- [3D scenes](build-0.02.018/contact-3d.jpg)
- [Trends](build-0.02.018/contact-trends.jpg)
- [CAOS engine evidence](build-0.02.018/contact-engines.jpg)
