# Read-only observation gateway

The site-local gateway accepts no browser-supplied node IDs. A configured allow-list maps each source to plant identity and canonical units. Unconfigured access is a declared unavailable state.

| ID | statement | gate |
|---|---|---|
| GW-101 | WHEN observations are requested the gateway SHALL require a configured bearer token and read only configured source nodes. | `tests/test_gateway.py` |
| GW-102 | WHEN remote OPC transport lacks signing and encryption the gateway SHALL refuse configuration. | `tests/test_gateway.py` |
| GW-103 | WHEN source values are stale, invalid or have bad quality the gateway SHALL return an explicit absent value. | `tests/test_gateway.py` |
| GW-104 | The gateway SHALL expose no write route or arbitrary filesystem artifact access. | `tests/test_gateway.py` |
| GW-105 | Health SHALL distinguish absent, invalid and configured sources without exposing site secrets or claiming connectivity. | `tests/test_gateway.py::test_adversarial_invalid_configuration_is_not_reported_as_ready` |
| GW-106 | WHEN an authenticated user requests history for a bound tag, the gateway SHALL read at most 500 raw OPC UA samples over at most one hour, preserve the declared timestamp basis and quality, release continuation points and report truncation. | `tests/test_gateway_history.py` |
| GW-107 | WHEN configured, the gateway SHALL observe alarm conditions from explicitly bound sources, retain bounded last-reported events and disclose incomplete initial coverage and degraded subscriptions. It SHALL expose no acknowledgement or control operation. | `tests/test_gateway_alarms.py` |
| GW-108 | WHEN the server supports OPC UA ConditionRefresh, the gateway SHALL synchronize retained conditions only after receiving matching start and end markers. It SHALL keep coverage incomplete on failure, loss or overflow and refuse older interleaved states. | `tests/test_gateway_alarms.py` |
| GW-109 | WHEN an operator supplies a site layout, the gateway and workbench SHALL require complete, finite geometry for the matching canonical graph and disclose its unverified provenance. Reference topology and rates SHALL remain synthetic. | `tests/test_site_layout.py`, `frontend/src/workbench/site-layout.test.ts` |
| GW-110 | WHEN a configured tag or alarm map is missing, unreadable, oversized or malformed, the gateway SHALL remain available for health checks, report invalid configuration and refuse observations without revealing site paths. | `tests/test_gateway_environment.py` |

| GW-111 | WHEN connected, the workbench SHALL report bounded browser-observed accepted snapshot cadence, request duration, failed requests, usable tag coverage and source age without retaining credentials or implying sensor sampling frequency. | `frontend/src/workbench/connection-health.test.ts` |
| GW-112 | WHEN a live overview displays flotation reconciliation, the workbench SHALL request gateway execution for the same snapshot as the displayed observations. | `frontend/src/workbench/scope-view.test.ts` |
| GW-113 | WHEN the browser cannot reach a gateway, the workbench SHALL explain the possible URL, TLS, CORS and local-network permission dependencies without asserting an unobserved cause. | `frontend/src/workbench/gateway.test.ts` |
| GW-114 | THE gateway SHALL accept explicitly mapped optional site variables across all plant assets, convert compatible units and enforce canonical engineering bounds without creating replay observations. | `tests/test_site_tag_catalog.py::test_adversarial_real_opc_extended_bindings_and_limits` |
| GW-115 | THE browser SHALL reject historian samples outside the canonical tag bounds before plotting, including upper limits and signed domains. | `frontend/src/workbench/gateway.test.ts` |
| GW-116 | WHEN explicitly requested with authorized site geometry, the gateway SHALL execute pinned MillDEM on aligned fresh SAG speed and solid-area fill, with one isolated worker, a time and particle budget, and no plant writes. | `tests/test_live_milldem.py::test_adversarial_milldem_admission_rejects_invalid_and_unaligned_inputs` |
| GW-117 | WHEN explicitly configured with confirmed equal-mass parcel assays, the gateway SHALL compare bounded source-timestamp histories using pinned BedBlend and refuse incomparable histories. | `tests/test_live_bedblend.py::test_adversarial_history_and_configuration` |
| GW-118 | WHEN flotation analysis is requested, the gateway SHALL return separate FL1 and FL2 WLS and Huber results from the same read, with independent bounded uncertainty settings and per-bank refusal. | `tests/test_live_gateway_reconciliation.py::test_adversarial_cleaner_reconciliation_is_separate_and_snapshot_bound` |
| GW-119 | WHEN flotation analysis admits observations it SHALL validate freshness and alignment using the same explicitly declared source or server clock, refusing missing or unknown policies. | `tests/test_live_gateway_reconciliation.py::test_adversarial_reconciliation_validates_the_same_clock_used_for_alignment` |
