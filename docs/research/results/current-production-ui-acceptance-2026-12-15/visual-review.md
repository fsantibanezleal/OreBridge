# Production visual review: 0.02.012

## Scope and provenance

- Product: OreBridge, production at `https://orebridge.fasl-work.com`.
- Captured release: `0.02.012`, build SHA `00f6ef4c6e0dc1921c55e4acadb06caa65cb4dc9`.
- Capture: Chromium `153.0.8010.12`, 1440 × 900, English, light theme.
- Matrix: 10 scopes (whole plant and nine process areas) × six modes (overview, site plan, schematic, 3D, trends, CAOS engines), 60 screenshots.
- The source is the public synthetic/reference replay. These images do not demonstrate a commissioned plant connection or live telemetry.
- `manifest.json` records each route, screenshot size and SHA-256. The screenshot files are retained beside this review.

## Review findings

| Mode | Observed behavior | Remaining quality or acceptance gap |
|---|---|---|
| Overview | Global overview covers all nine areas. Area routes show area-scoped asset, boundary, and engine summaries. | Some dense global stream labels and crossings are small at the default desktop viewport. Owner design acceptance remains open. |
| 2D site plan | Global plan shows plant zones, orientation, and authored reference layout. Each area selects its own assets and shows selected-asset context in the inspector. | Most area plans place a small number of generic asset symbols inside a large empty footprint. Mine extraction is especially sparse. This is not yet a rich, area-specific spatial drawing and must not be represented as accepted visual quality. Geometry is explicitly reference-only, not surveyed. |
| Process schematic | The global circuit and area-specific process circuits are distinct. Nodes retain stable asset identities and show connections; water balance has a dedicated route diagram and boundary metrics. | The water-balance schematic follows a tall metrics/heading section and extends below the initial 900 px viewport. Users must scroll the stage/page to inspect the lower route content. Smaller viewport behavior needs continued review. |
| 3D scene | Whole-plant and area scenes render process-specific equipment; selecting an asset provides a value/source context. | Scenes use authored reference geometry, not a site survey. Some area scenes have substantial empty ground around a few assets. Visual design acceptance is still the owner's decision. |
| Trends | Areas with bound replay series show distinct traces. Areas without a bound series explicitly state that no trend is available and show reference context rather than fabricating telemetry. | Replay is synthetic. No actual plant time series or commissioned sensor bindings were available in this capture. |
| CAOS engines | Evidence is scoped to linked assets/areas; global view aggregates evidence. Missing engine evidence is represented as unavailable/empty rather than invented. | This is versioned reference evidence, not proof of a connected plant runtime or live engine service. |

## Result

The matrix verifies that the deployed release renders all 60 requested scope/mode routes without captured page errors. It is a route and visual-regression baseline, not a claim that the visual design is accepted, every screen fits without scrolling, plant telemetry is live, or the product has passed its remaining scientific and operational gates. Keep issue [#52](https://github.com/fsantibanezleal/OreBridge/issues/52) open for the area-plan quality finding, additional viewport/language review, and owner acceptance.

