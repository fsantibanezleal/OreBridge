# Adversarial validation

| requirement | adversarial check | gate |
|---|---|---|
| GW-101 | Plant an invalid token and a node outside the allow-list; verify the token is rejected and extra nodes are never read. | `tests/test_gateway.py::test_adversarial_token_and_allowlist` |
| GW-102 | Supply a remote unencrypted endpoint; verify configuration refusal. | `tests/test_gateway.py::test_adversarial_remote_security` |
| GW-103 | Serve an old source timestamp from a real local OPC UA server; verify null/bad output. | `tests/test_gateway.py::test_adversarial_real_opc_stale` |
| GW-104 | Try POST and a traversal artifact path; verify rejection. | `tests/test_gateway.py::test_adversarial_no_writes_or_traversal` |
| GW-105 | Supply invalid semantic bindings and malformed maps. Verify health refuses readiness and responses contain no site identifiers. | `tests/test_gateway.py::test_adversarial_invalid_configuration_is_not_reported_as_ready` |
| GW-106 | Read a real loopback historian and exercise truncation. Additional API and browser refusal checks cover unknown tags, credentials, limits, windows and mismatched samples. | `tests/test_gateway_history.py::test_adversarial_real_opc_historian_values_and_truncation` |
| GW-107 | Deliver active and inactive conditions through a real loopback OPC UA subscription. Reject unbound, regressing and malformed events and unauthorized requests. | `tests/test_gateway_alarms.py::test_adversarial_real_opc_alarm_subscription` |
| GW-108 | Start a second real OPC UA client after a condition becomes active. Verify refresh recovers its retained state and completes only after both markers. | `tests/test_gateway_alarms.py::test_adversarial_real_opc_alarm_subscription` |
| GW-109 | Reject mismatched revisions, missing or duplicate assets, invalid geometry and unauthorized access. Browser checks also cover reference stream preservation and gateway errors. | `tests/test_site_layout.py::test_adversarial_invalid_layout_fails_closed` |
| GW-110 | Supply missing, malformed and oversized maps for both environment variables and verify sanitized health and refusal responses. | `tests/test_gateway_environment.py::test_adversarial_bad_map_keeps_health_and_refuses_reads` |
| GW-111 | Exercise accepted and failed response cadence, age basis, bounded retention and invalid timestamps without retaining credentials. | `frontend/src/workbench/connection-health.test.ts::adversarial: measures successful response cadence separately from failed requests` |
| GW-112 | Check global and flotation overviews with unrelated selection, unrelated areas and other views. | `frontend/src/workbench/scope-view.test.ts::adversarial: requests live gateway execution for every displayed flotation overview` |
| GW-113 | Exercise opaque fetch failures, invalid URLs and localized timeout and network guidance. | `frontend/src/workbench/gateway.test.ts::adversarial: explains opaque network failures without claiming a specific cause` |
| GW-114 | Read real loopback OPC UA variables with converted pressure, current and grade and signed displacement. Reject out-of-bounds grades and excessive configured limits. | `tests/test_site_tag_catalog.py::test_adversarial_real_opc_extended_bindings_and_limits` |
| GW-115 | Exercise signed and bounded historian values, invalid limits and out-of-domain good samples. | `frontend/src/workbench/gateway.test.ts::adversarial: binds historian samples to the requested graph, tag, unit, bounds and time window` |
| GW-116 | Reject invalid geometry, stale, mismatched and unaligned observations and excessive particle counts. The opt-in loopback test runs the actual pinned engine. | `tests/test_live_milldem.py::test_adversarial_milldem_admission_rejects_invalid_and_unaligned_inputs` |
| GW-117 | Exercise real OPC UA history, independently recompute population moments and reject invalid history, configuration and credentials. | `tests/test_live_bedblend.py::test_adversarial_real_opc_history_to_bedblend` |
| GW-118 | Mix rougher and cleaner records, change independent uncertainty settings and refuse duplicate, stale or mismatched cleaner inputs. Exercise the loopback browser journey. | `tests/test_live_gateway_reconciliation.py::test_adversarial_cleaner_reconciliation_is_separate_and_snapshot_bound` |
| GW-119 | Test both banks and both solvers with a stale server clock, a fresh server clock and old source time, and absent or unknown policies. | `tests/test_live_gateway_reconciliation.py::test_adversarial_reconciliation_validates_the_same_clock_used_for_alignment` |
