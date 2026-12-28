# Configure the optional read-only source gateway

The public site is static replay. The implemented FastAPI application can also serve local compact artifacts and an authenticated OPC UA observation snapshot. Install requirements-api.txt in the local external environment and start `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`. Exposing a gateway requires a separately configured authenticated HTTPS reverse proxy and explicit origin policy.

Install with `python -m pip install -r requirements-api.txt` and verify the environment with
`python -m pip check`. The requirements include the pinned BedBlend and MillDEM live runtimes.
Their endpoints also require valid site configuration and source bindings.

Set OREBRIDGE_OPC_ENDPOINT, OREBRIDGE_GATEWAY_TOKEN (at least 24 characters), OREBRIDGE_TAG_MAP (local JSON file) and OREBRIDGE_ORIGINS. For remote OPC, OREBRIDGE_OPC_SECURITY must name a supported policy, SignAndEncrypt, client certificate/private key and server certificate. Do not commit secrets or node maps. OREBRIDGE_ALLOW_LOCAL_TEST=1 admits unencrypted OPC only on loopback for explicit local testing.

A binding has this shape; choose actual authorized node identifiers locally:

```json
[{"tag_id":"ROM.feed","asset_id":"ROM","unit":"t/h","source_unit":"kg/s","node_id":"ns=2;s=site-feed","minimum":0,"freshness_basis":"server"}]
```

The tag/asset/canonical-unit tuple must match plant.json. A source-unit conversion must be dimensionally compatible and finite. Choose freshness_basis=source for periodically renewed source timestamps, or server when a trustworthy server confirms an unchanged value. Server freshness indicates data availability, not proof that a physical sensor cannot freeze. Both source and server timestamps are retained; naive/future/stale times and decreasing sequences are refused.

GET /api/observations requires Authorization: Bearer with the configured token and returns the graph revision plus quality-marked records. The reader performs one allow-listed batch read; a missing node stays bad without destroying other node status. No requested query parameter can expand the allow-list. No write, method, control or setpoint endpoint exists. Cross-origin calls use only explicit configured origins.

Add `?analysis=flotation` to execute the reference WLS solver on that same
snapshot. The response includes its source hash, version, sequence and input
times. It abstains when the three FL1 flows cannot be aligned or validated.
The response also includes Huber reconciliation. Use
`?analysis=flotation&sigma=10,2,10` to set the three absolute standard
deviations in t/h. Each must be finite and between 0.000001 and 1000000.
Invalid parameters return 422. Defaults are illustrative, not site-calibrated.
The gateway returns `solver-unavailable` when Huber iteration does not converge.
The gateway requires the pinned NumPy and SciPy dependencies in
`requirements-api.txt`. The public Pages site does not run this service.

Open the workbench Source rail, enter gateway origin and token, then connect read-only. The token stays in browser memory; disconnect clears token and history. Poll errors and rejected snapshots cannot replace newer accepted state with stale healthy values. Tests include an actual local OPC server/client, authentication/origin refusal and separate browser transport interactions. No operating site connection is claimed by those local tests.

In Trends, select an observed variable and load the last hour from the OPC UA historian. The server must historize that bound node and grant the gateway identity read-history access. The authenticated `GET /api/history/{tag_id}` accepts timezone-aware `start` and `end` values and a `limit` from 1 to 500. Windows cannot exceed one hour or end in the future. The response reports truncation and preserves bad-quality samples as gaps. An unavailable historian returns 503. Historical timestamps follow the binding's declared source or server policy. The connection-history chart remains separate from server history.

To observe alarms, set `OREBRIDGE_ALARM_MAP` to a local JSON file such as
`[{"node_id":"ns=2;s=site-mill","asset_id":"SAG"}]`. Map each OPC UA `SourceNode` to its actual plant asset. The
gateway subscribes at the server notifier and exposes authenticated `GET /api/alarms`. The server must support
subscriptions and grant the gateway access. The gateway requests the standard
[ConditionRefresh](https://reference.opcfoundation.org/specs/OPC-10000-9/5.5.7) server service to recover retained
conditions. Coverage remains incomplete until both refresh markers arrive and if the server refuses, loses events
or exceeds the 256-condition budget. The gateway exposes no acknowledgement or control operation. An empty
incomplete list does not establish that the plant has no active alarms. Reconnection loses prior coverage.
Do not commit site maps.

The canonical optional `CR1.p80` tag uses millimetres. Bind it to an authorized
product particle-size measurement with the appropriate source unit. The
ChancaDEM comparison requires explicit confirmation of the same sizing basis
and product boundary. Its pinned synthetic case is a reference, not a live
prediction. Existing sites must update the layout graph revision to 2.3.0
after checking the unchanged asset identities.

For optional site geometry, set `OREBRIDGE_SITE_LAYOUT` to a local file
conforming to `docs/contracts/schemas/site-layout.schema.json`. Use the
canonical graph ID and revision and supply every asset once. Coordinates and
dimensions are metres in a common frame, with Y vertical. The gateway refuses
incomplete or invalid layouts at startup. The authenticated workbench applies
the layout on connection and restores the authored layout on disconnect.
Operator-supplied geometry remains unverified until independently surveyed.
Process topology, stream rates and replay remain synthetic.

For a different plant topology, set `OREBRIDGE_SITE_GRAPH` to a local JSON
file conforming to `docs/contracts/schemas/site-plant-graph.schema.json`.
The synthetic example is `docs/contracts/examples/site-plant-graph.json`.
Supply a distinct graph ID and revision, bilingual asset descriptions,
declared stages, metre-based Y-up positions and sizes, directed streams,
and tags with engineering units and bounds. Change the revision whenever
the topology or bindings change. Unknown rates, water contributions and
delays must be null. An optional stream `observation_tag` must identify
one endpoint's tag in the same unit and may bind only one stream.

Bind authorized OPC nodes in `OREBRIDGE_TAG_MAP` to the site's tag IDs.
Existing canonical IDs retain their original equipment kind, stage,
tag units and bounds. CAOS models require their specific canonical
inputs and separately configured model parameters. New IDs support
inspection and observations without automatically enabling a model.
The gateway validates and freezes the graph at startup. Restart it to
load changes. The authenticated `/api/site-graph` endpoint returns the
operator document. An invalid configured graph prevents source admission.
The browser restores the reference graph on disconnect. An optional
separate site layout must match the configured graph ID, revision and
complete asset set. Operator geometry remains unverified until independently
surveyed. The public reference endpoint stays synthetic.

The gateway reuses one OPC UA session across serialized polls. A failed read discards the session and returns unavailable; the next poll attempts a fresh connection. Shutdown closes the session. The session is local to each gateway process.

## Local end-to-end journey

Build the frontend, install the API and browser dependencies, then run `python scripts/check_live_browser_journey.py`. The check starts a loopback-only OPC UA simulator, the read-only gateway and a Vite preview. It verifies source connection, the observed trend history, Focus status and disconnect. The simulator uses synthetic values and does not establish an operating-site connection. This local browser check is intentionally outside CI.

## Site-local commissioning evidence

The report includes `engine_input_coverage` for the rougher and cleaner flotation
banks, SAG MillDEM and ROM BedBlend. It lists missing bindings, incompatible or
mixed freshness policies, and whether optional model configuration can be read
and validated. `declared_inputs_complete` covers configuration prerequisites
only. It does not establish valid operating values, engine execution, model
calibration or site acceptance. The top-level `state` describes the configured
observation samples, so a passing sample report can still have incomplete model
coverage. Review each model's coverage and run its own admission checks before
using its results.

To verify actual execution on the configured read-only source, select each
required model explicitly. For example

```text
python scripts/commission_readonly_gateway.py --output <new-local-report> --model flotation_rougher --model flotation_cleaner --model bedblend_rom
```

Add `--model milldem_sag` only when the bounded MillDEM simulation is intended.
Each requested check records its state and, on success, the executed engine
identity, version and source digest. The command exits nonzero when any
requested check fails. BedBlend requires comparable source-timestamp histories
and confirmed equal-mass parcels. MillDEM requires valid site geometry and
aligned SAG observations. Results remain local and exclude measured values,
credentials and source addresses. A successful check establishes execution for
that input window only, without establishing calibration or field acceptance.

After configuring the authorized gateway environment, run
`python scripts/commission_readonly_gateway.py --output <new-file-in-device-data-root> --samples 3 --interval 1`.
The command reads only the configured nodes, records the graph hash, tag coverage,
timestamps, quality, bounded refusal reasons and timings, and closes the session.
It independently checks asset identity, units, freshness policy, timestamps,
monotone sequence and coherent batch identity across successive samples.
It omits raw values, node IDs, endpoint addresses and credentials. Store the
report locally under the site's data handling rules. Existing files are never
overwritten. Exit 0 means every configured tag passed every sample, 1 means
rejected observations or an unavailable source, and 2 means invalid configuration.
Use a trusted encrypted remote connection for site commissioning. A passing
sample does not establish physical sensor health, semantic mapping correctness,
surveyed geometry or operator acceptance.

## Browser access and connection evidence

Configure OREBRIDGE_ORIGINS with the exact browser origin, such as
`https://orebridge.fasl-work.com`, without a path or wildcard. Serve the
gateway through the site's approved HTTPS boundary. Keep the OPC UA endpoint
inside the site network. A browser may require a separate local-network
permission when a public HTTPS page accesses a local gateway. Grant it only
for a trusted site and gateway under the site's policy. A browser fetch failure
does not identify whether TLS, CORS, network reachability or permission caused
the failure.

The Source panel measures accepted snapshot cadence, request duration, usable
tag coverage and the age of accepted observations. The browser retains at most
30 seconds of connection measurements. Snapshot cadence does not measure the
physical sensor sampling rate.

For a real loopback OPC UA and browser acceptance run, use
`python scripts/check_live_browser_journey.py` after building the frontend.
Set `OREBRIDGE_JOURNEY_BASE` to a deployed HTTPS origin to test that release
instead of the local preview. The test grants the browser's normal local-network
permission to that origin in its isolated test context. The loopback OPC UA
server uses synthetic values and does not establish operating-site acceptance.

The graph contains optional site-bindable variables for every asset. Enumerate tags in data/derived/plant.json. Each mapping must identify the actual measurement boundary, units, freshness policy and authorized node. Grade percentages refer to copper mass in dry solids; confirm this basis before calculating apparent flotation recovery. The instantaneous ratio excludes inventory changes. Unmapped variables have no site reading. Replay channels remain a separate fixed synthetic dataset.

## On-demand SAG MillDEM

The gateway requirements include the pinned `milldem==0.3.1` dependency.
An operator may set `OREBRIDGE_MILLDEM_CONFIG` to a local JSON file with
`diameter_m` (inside-liner diameter), `ball_diameter_m`, `length_m`,
`n_lifters`, `lifter_height_m` and `rho_ball` in SI units. The example
`docs/contracts/examples/milldem-geometry.json` is illustrative. Replace it
with surveyed, approved parameters before connecting a site.

Map `SAG.speed` in rpm and `SAG.fill` in percent to authorized nodes. Fill
must represent the solid charge area divided by the inside-liner disc area
used by MillDEM. A bed-envelope or volumetric fill reading needs an
independently justified conversion before mapping. Use the same freshness
basis for both. The gateway requires good, fresh observations within five
seconds of each other in the same snapshot.

In the workbench, select SAG and choose **Run MillDEM on snapshot**. The
authenticated `GET /api/models/milldem/sag` reads a new snapshot and runs
the pinned engine in a separate process. Only one simulation runs per
gateway. The worker has a 120-second timeout and a 500-particle estimated
budget. Unsupported geometry and operating points are refused. Requests
never write to OPC UA. A missing configuration returns 404, a busy worker
409, invalid observations or resource limits 422, and timeout 504.

The simulation uses a fixed seed, a 0.75-second reduced 2D run and the
package's pinned contact and damping defaults. The displayed power, angles
and regime are uncalibrated simulated quantities. They are not measured
plant power or a validated prediction. The response includes the input
snapshot, geometry, timestamps and source and input hashes. The simulation
does not run on each polling cycle.

For observed specific energy, map drive power in kW and dry-solids feed in t/h for CR2, SAG, BAL or RGM. SAG uses `SAG.dry_feed` for the equipment boundary. The inspector requires explicit confirmation that the two readings share the same equipment boundary and that feed is dry mass. It refuses unaligned, stale or zero-feed readings. The displayed ratio is instantaneous kWh/t.

For the live electrowinning balance, map `EW1.current` in A, `EW1.voltage` in V per cell and `CAT.production` in t/h of deposited copper. Select EW1 or CAT, enter the energized series-cell count and confirm the common measurement boundary. The calculation assumes one series string and aligned continuous deposition data. Batch harvests and shipments do not establish an instantaneous deposition rate. Cell power excludes auxiliary and rectifier losses. An apparent efficiency above 100% is refused.

## Site stockpile assay comparison

Bind `ROM.stack_grade` and `ROM.reclaim_grade` to authorized copper mass-percent parcel assays using source timestamps. Only after verifying equal parcel tonnage and identical assay and sampling support, set `OREBRIDGE_BEDBLEND_CONFIG` to the path of a JSON file matching [the illustrative configuration](../contracts/examples/bedblend-site-config.json). Replace the example tonnage with the verified site value. Install the pinned BedBlend dependency in the gateway environment. Select ROM and compare parcel histories. Each stream requires 8–120 good distinct parcels within the last hour, spanning at least five minutes, with a recent final sample and overlapping windows. The gateway refuses truncated or incomparable history. The ratio is an observed window comparison, with no residence-time correction or causal attribution.

`GET /api/observations?analysis=flotation` returns rougher `analysis` and `huber` plus `cleaner_analysis` and `cleaner_huber` for FL2. Set `sigma` and `cleaner_sigma` independently to three comma-separated positive absolute uncertainties in t/h. Missing or invalid inputs make only the affected bank unavailable.

## Installed browser for live acceptance

Set `OREBRIDGE_BROWSER_EXECUTABLE` to an existing compatible Chromium executable to run the live browser journeys without installing another browser. Otherwise the journeys use Playwright's managed browser. The loopback OPC UA source is synthetic and uses an unsecured local test endpoint only.

## Optional site checks

Add `--check-layout --check-alarms` to request structural validation of the configured layout and a bounded retained-condition refresh. The layout result includes a SHA-256 of the canonical JSON identity and asset geometry, excluding the site label. The alarm result includes counts only. A complete refresh can contain zero retained conditions and does not prove all plant alarms are mapped.

The report keeps observation `state` separate from `requested_checks_state`. The command exits nonzero if any requested check fails or is unconfigured. A `validated_unverified` layout is not a surveyed-site acceptance. The alarm check waits at most 20 seconds.

## Server-time-only browser journey

Run `python scripts/check_live_browser_journey.py --server-time-only` with a built frontend or `OREBRIDGE_JOURNEY_BASE` pointing to the deployed app. The loopback OPC UA server returns good values with null source timestamps and current server timestamps. The browser verifies the gateway response, flotation evidence, trends, Focus and disconnect. This is synthetic loopback evidence, not an operating-site connection.

## On-demand MineHaul truck comparison

Set `OREBRIDGE_MINEHAUL_CONFIG` to a local UTF-8 JSON file containing
`same_truck_route_confirmed: true` and `spec`, a complete
`minehaulsim.minespec/v1` open-pit scenario with one truck, one loader and
one dump. Use the site's authorized route and catalog truck class. The
confirmation means TRK refers to that same truck and route, payload is in
tonnes and cycle duration covers loading, haul, dumping and return. The
scenario is limited to 100 nodes, 150 segments, 6,000 polyline points and
256 KiB. Remove underground, material and zone models. Structural checks
must pass. The engine's throughput sanity result is displayed even when
the single-truck match factor is low.

Map `TRK.payload` in t and `TRK.cycle` in s to authorized read-only nodes
with the same freshness basis. The gateway requires a good aligned snapshot
within five seconds and payload within 10% of the catalog mean. Select TRK
and run the comparison. The measured cycle-equivalent rate and simulated
one-hour tonnes have different observation bases. The engine uses catalog
parameters and the configured route, without fitting the measured cycle.
The response includes the scenario, input and engine hashes. No plant writes
or automatic control actions occur. Commission with
`--model minehaul_trk` to verify execution. The included contract example
is synthetic and does not establish site acceptance.

## Detect source mapping changes between commissioning runs

Commissioning reports include a `binding_manifest_sha256` over the configured
endpoint, maximum observation age and validated tag-to-node mappings. The
digest includes canonical and source units, engineering bounds and freshness
policy. Mapping order does not affect it. The report does not contain the
endpoint, node identifiers, credentials or raw values. Keep reports in the
site's controlled data area because fingerprints can still be sensitive.

To compare a new run against an earlier local report, add
`--binding-baseline <previous-report.json>` to the commissioning command.
The new report records whether the graph and source mapping match. A missing
or invalid fingerprint, changed graph or changed mapping makes the command
exit nonzero. Older reports without the fingerprint cannot be used as a
baseline. This comparison does not establish that a mapping is semantically
correct, that a sensor is healthy, or that a model or site has been accepted.
It does not compare changing observations or model outputs.

## Bind operator equipment to connected engines

Set `OREBRIDGE_ENGINE_BINDINGS` to a local UTF-8 JSON file containing an
array of explicit bindings. Configure `OREBRIDGE_SITE_GRAPH` and
`OREBRIDGE_TAG_MAP` for the same site first. For example

```json
[
  {
    "model": "milldem",
    "asset_id": "MILL_A",
    "tags": {"speed": "MILL_A.speed", "fill": "MILL_A.fill"}
  }
]
```

The named asset and tags must exist in the operator graph. Confirm the
physical meaning and engineering units at the site before configuring them.
The supported models and required roles are

| Model | Equipment kind / stage | Roles and units |
|---|---|---|
| flotation_rougher | flotation / flotation | feed, concentrate, tailings in t/h |
| flotation_cleaner | flotation / flotation | feed, concentrate, tailings in t/h |
| milldem | mill / grinding | speed in rpm, fill in % |
| minehaul | truck / extraction | payload in t, cycle in s |
| bedblend | stockpile / stockpiling | stack_grade, reclaim_grade in % |

Each asset can be bound once. A model may be bound to multiple assets. The gateway validates the mappings
against the frozen graph at startup. Restart after changing the file.
MillDEM, MineHaul and BedBlend also require their existing operator model
configuration. BedBlend requires comparable source-timestamped parcel histories.
Flotation uses the fixed 10 / 2 / 10 t/h Huber uncertainty configuration.
No node identifiers are exposed by the binding endpoint.

Connect the workbench to the authenticated gateway, select the site equipment
and run its model in the equipment inspector. The response includes the site
binding and original evidence. Missing, stale, unaligned or invalid inputs
are refused. Model outputs retain the limitations of the underlying engines.
The public reference replay does not establish operating-site acceptance.

### Multiple assets and equipment settings

The workbench selects the site asset explicitly. Direct clients can request
`/api/models/site/milldem?asset_id=MILL_A`. A model-only request is accepted
only when exactly one asset uses that model. Multiple bindings produce a v2
binding response. Older unique-model configurations retain the v1 response.

For MillDEM, MineHaul and BedBlend, set `OREBRIDGE_ENGINE_ASSET_CONFIGS` to a
private UTF-8 JSON file mapping asset IDs to their respective local settings
files, for example

```json
{"MILL_A": "D:/site-config/mill-a.json", "MILL_B": "D:/site-config/mill-b.json"}
```

Each file uses the existing model's geometry or scenario format. The example
paths are placeholders. Protect the file with site access controls. Paths are
never returned by the API. The legacy model-wide configuration is used only
for a single binding of that model. Missing settings for a multi-asset model
are refused. Restart the gateway after changing the configuration map.
