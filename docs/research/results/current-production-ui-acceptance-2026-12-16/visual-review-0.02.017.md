# Exact production visual review: OreBridge 0.02.017

## Build and method

- Public app: <https://orebridge.fasl-work.com>
- Exact build: 0.02.017, main SHA `e65c4132583b837b49e8505f54dcdbfc3a19aa40`.
- Chromium captured the whole-plant overview and site plan, plus six views for each of nine process areas: 56 routes total at 1440 × 900, English, light theme. `build-0.02.017/manifest.json` contains route, byte count, SHA-256, build identity and capture metadata. It records zero page errors.
- Reviewed the overview, site-plan, schematic, 3D, trends and engines contact sheets and the detailed global overview, flotation site plan, Water Balance schematic and crushing/stockpiling 3D capture. Source is labeled synthetic/reference replay.

## Findings

| Mode | Result on 0.02.017 | Boundary |
|---|---|---|
| Global overview | Nine process areas and authored inter-area routes are visible in one schematic. | Dense flow labels need closer inspection at full size; rates are reference data, not a reconciled operating balance. |
| 2D site plan | All nine distinct area layouts show equipment, routed streams and boundaries. The water-balance plan retains its eight area zones and 22 participating assets. | Positions are authored reference geometry, not survey coordinates or an approved civil/site layout. |
| Process schematic | All area circuits render independently. Water Balance summarizes transfers, fresh make-up, reclaim and water-bearing streams. | **Failed reachability at 1440 × 900:** the lower circuit lay outside the fixed case stage. Wheel input over its diagram did not scroll to the lower area because the diagram region hid vertical overflow. Reproduced with browser geometry and mouse-wheel measurements. |
| 3D scene | All nine selections render scoped, differentiated equipment families; labels identify the reference geometry and the docked inspector shows the selected asset's bound replay evidence. | Stylized explanatory geometry; not manufacturer CAD, surveyed geometry or plant telemetry. |
| Trends | Bound channels show replay trajectories. Assets with no bound series show an explicit unavailable state and process context. | Synthetic replay only. No facility historian endpoint is configured. |
| CAOS engines | Linked evidence appears for engines with asset-bound artifacts; empty areas remain explicit. | Versioned reference evidence does not claim remote engines are executing against an operating facility. |

## Disposition

This is a baseline and defect report, not visual acceptance. The lower Water Balance circuit was not reachable by the expected wheel interaction in this release. A scoped two-axis diagram scroll region, bilingual instructions and a browser wheel-regression check are implemented for 0.02.018 and must pass after deployment. Visual sign-off remains Felipe's; no plant connection, survey or balance closure is inferred.

## Contact sheets

- [Whole-plant overview and 2D site plan](build-0.02.017/contact-global.jpg)
- [Overview](build-0.02.017/contact-overview.jpg)
- [2D site plans](build-0.02.017/contact-site-plan.jpg)
- [Process schematics](build-0.02.017/contact-schematic.jpg)
- [3D scenes](build-0.02.017/contact-3d.jpg)
- [Trends](build-0.02.017/contact-trends.jpg)
- [CAOS engine evidence](build-0.02.017/contact-engines.jpg)
