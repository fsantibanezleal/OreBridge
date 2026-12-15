# Production visual review: 0.02.013

## Scope and provenance

- Product: OreBridge, production at `https://orebridge.fasl-work.com`.
- Captured release: `0.02.013`, build SHA `7122ad1646d6c7e908822ad59e7b93e89e8ca0e1`.
- Capture: Chromium `153.0.8010.12`, 1440 × 900, English, light theme.
- Supported-route capture: 56 screenshots. The whole-plant scope has overview and site plan; each of nine process areas has overview, site plan, schematic, 3D, trends, and CAOS engines. Unsupported whole-plant process/trend/engine routes are not counted as valid modes.
- The previous 0.02.012 review is retained as `visual-review-0.02.012.md`; this review supersedes its release-specific observations.
- Source is public synthetic/reference replay. Captures do not demonstrate a commissioned plant feed, live telemetry, or surveyed geometry.
- `build-0.02.013/manifest.json` records each route, screenshot size and SHA-256. `frontend/scripts/capture_production_visual_matrix.mjs` reproduces the capture against an expected build SHA.

## Review findings

| Mode | Observed behavior in 0.02.013 | Remaining quality or acceptance gap |
|---|---|---|
| Whole-plant overview | Distinct global flowsheet presents nine process areas, 36 assets, 47 directed streams, material classes, boundary values, and area navigation. Selecting an area opens its own view. | Dense stream labels remain small at 1440 × 900. The data is authored reference replay, not a plant balance or measured telemetry. Owner visual acceptance remains open. |
| Whole-plant 2D site plan | Shows all areas as a spatial overview with roads, north arrow, asset symbols, selected-asset state, and a dedicated 22-asset water-bearing-asset layout. | It is reference geometry, not surveyed plant placement. The area-level plans below provide equipment layouts but have open spatial whitespace and do not establish real site footprints. |
| Area 2D site plans | All nine routes are distinct and area-scoped; equipment identity and selection connect to the inspector. Mine extraction, crushing, grinding, flotation, leach/SX/EW, thickening, water balance, tailings, and utilities have different asset inventories and arrangements. | Most plans are illustrative equipment arrangements in a large reference boundary, with little area-specific civil/site context. Without a survey or approved layout, spatial accuracy cannot be claimed. This is still an open visual-quality item. |
| Area process schematics | Nine area routes render separately. Flotation shows feed, water, concentrate, tailings, in-area assets and inter-area boundaries; water balance has a dedicated multi-area transfer diagram and numeric summaries. | Water-balance detail extends below the initial 900 px viewport and requires scrolling. Some dense flowsheet labels need larger-view and smaller-screen review. Rates remain authored reference values, not a reconciled live balance. |
| Area 3D | Nine area scenes render distinct equipment geometry; grinding and flotation were manually inspected in the saved captures. Each shows scope, selected asset, reference value, and synthetic-source status. | Geometry is authored reference geometry. It is not a site survey or field equipment model. Visual acceptance and additional scene review remain open. |
| Trends | Bound synthetic channels show observation, known-truth and TASC estimate traces; areas without bound channels state that no trend series is available instead of inventing a curve. | Public channels are synthetic. Leach/SX/EW currently has zero bound trend channels, so the page gives a truthful unavailable state and process-boundary context rather than a trend. No live plant historian is configured. |
| CAOS engines | Asset evidence cards preserve linked engine identity and values; flotation shows OreFlow and FrothSeg evidence attached to FL1. | This is versioned reference evidence, not a live remote engine service or commissioning proof. Global scope is shown by area selection, while engine evidence is area/asset-specific. |

## Result and limits

The exact deployed build returned the expected version and SHA. The capture completed all 56 supported routes with zero Playwright page errors. The current deployed visual-mode and area-geometry browser suites also passed on this SHA, including global and nine-area navigation, selection, Focus desktop/mobile routes, bilingual area diagrams, and water-balance geometry.

This is reproducible route and visual evidence, not owner approval of visual design, surveyed engineering geometry, live plant commissioning, a validated mass/water balance, or completion of the scientific and capacity gates. Issue [#52](https://github.com/fsantibanezleal/OreBridge/issues/52) remains open for the area-plan spatial-quality item, current-release media coverage, and owner acceptance.
