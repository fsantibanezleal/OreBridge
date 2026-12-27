# Read-only gateway capacity screen

## Scope and method

This screen qualifies the implemented software path against a local OPC UA server; it is not site telemetry or commissioning evidence. The harness `scripts/measure_gateway_capacity.py` runs the existing `OPCReader`, its allow-list and observation validation, and the authenticated FastAPI `/api/observations` route. A local asyncua server publishes changing values for all 16 authored plant tags. The application client opens a fresh OPC UA session for each poll and performs one batched read. An HTTP client calls the actual FastAPI route over loopback TCP. Two independent 30-second runs were made on 2026-12-12 at 1, 2 and 10 Hz; a third 30-second-per-rate repeat was made against current develop on 2026-12-15.

The machine was Windows 11, Intel Core i9-14900HX, 32 logical CPUs; Python 3.12.10, asyncua 2.1.0, FastAPI 0.135.3, httpx 0.28.1 and Uvicorn 0.44.0. The tested source graph is the authored synthetic reference (36 assets, 47 streams, 16 tags). Exact source code is commit `1eb0f426965c2a777ba3da12bdc8c9596a22aca3`. Raw results: [run 1](../research/results/orebridge-gateway-capacity-20261212.json) and [run 2](../research/results/orebridge-gateway-capacity-repeat-20261212.json).

## Results

Each poll returned all 16 allow-listed records with `good` quality; no poll was rejected or partial. Each 10 Hz phase completed at about 10 observed polls/s. No polling deadline was missed in either 10 Hz run. The 1 Hz phase had a large, isolated upper-tail delay in both runs, while its p50 and p95 were much lower.

| Target rate | Polls per run | OPC end-to-end p95 (ms), runs 1 / 2 | HTTP p95 (ms), runs 1 / 2 | HTTP p99 (ms), runs 1 / 2 | Missed deadlines, runs 1 / 2 |
|---:|---:|---:|---:|---:|---:|
| 1 Hz | 31 / 31 | 24.91 / 16.20 | 46.69 / 32.04 | 267.25 / 116.20 | 0 / 0 |
| 2 Hz | 61 / 61 | 10.19 / 9.98 | 20.07 / 17.11 | 27.15 / 20.95 | 0 / 0 |
| 10 Hz | 301 / 301 | 10.92 / 8.25 | 21.30 / 15.76 | 28.23 / 18.94 | 0 / 0 |

The measurements include OPC session setup, a batched read, mapping/validation, HTTP request handling, JSON encoding/decoding and loopback transport. The stage summaries and p50/p95/p99/max are retained in each JSON record. At 1 Hz, one outlier in each 31-poll run raised HTTP p99 to 267 ms and 116 ms; the cause is unidentified. At 10 Hz, p99 was 28 ms and 19 ms with no missed deadlines in these two runs. These small local samples do not support a general service-level claim; the observed tails must remain visible rather than being hidden by average latency or successful sample counts.

## 2026-12-15 repeat on develop

The third run used develop commit `b913c6fbab60fd48f8979d09a7d9808caec45347`, Python 3.12.15, Windows 11, asyncua 2.1.0, FastAPI 0.162.0, httpx 0.28.1 and Uvicorn 0.54.0. It used the same 36-asset, 47-stream, 16-tag authored graph, 30 seconds at each rate, and loopback OPC UA plus HTTP. All samples returned 16 good records; no polls were partial or refused and no deadline was missed. The raw report is [orebridge-gateway-capacity-20261215-repeat.json](../research/results/orebridge-gateway-capacity-20261215-repeat.json), SHA-256 `7a825676e04d9a3b4c432d7207996abf80812dc4507ee112b178ec8321b9e40d`.

| Target rate | Polls | OPC total p50 / p95 / p99 / max (ms) | Authenticated HTTP p50 / p95 / p99 / max (ms) | Refused or missed |
|---:|---:|---:|---:|---:|
| 1 Hz | 32 | 3.657 / 7.267 / 10.007 / 10.439 | 10.297 / 16.229 / 40.290 / 50.571 | 0 / 0 |
| 2 Hz | 61 | 3.418 / 5.422 / 7.426 / 7.661 | 9.240 / 15.181 / 16.305 / 16.788 | 0 / 0 |
| 10 Hz | 301 | 3.544 / 5.553 / 7.492 / 14.485 | 9.538 / 13.497 / 15.897 / 22.426 | 0 / 0 |

This is one local simulator repeat, with 16 tags and no recorded system CPU utilization. It excludes TLS/certificate validation, OT/WAN transport, historian load, larger plant models, and browser rendering. The run supports only the observed loopback software timings for this machine and build; it does not close issue #51 or establish a site update-rate contract.

## Limits and acceptance boundary

This is one developer workstation and one local process, with synthetic values and a 16-tag batch. It excludes TLS/certificate validation, OT/WAN transport, a remote or production gateway, historian load, browser parsing/rendering, measured mine data, and a realistic geometry or larger plant graph. The local simulator is writable by its own publisher; the OreBridge gateway client has only its read-only observation path and exposes no write route. This does not prove the 10 Hz contract for an operating plant, nor establish an accepted asset/update-rate envelope for production.

Issue #51 remains open for a named target-device profile, representative geometry and concurrency, combined browser rendering plus live update measurement, and a longer agreed latency budget. Issue #1 remains open until an authorized operating endpoint, certificates, verified tag/unit/asset map, surveyed geometry and operator acceptance exist. Public data remains explicitly synthetic. A site endpoint, credentials or telemetry are not inferred or fabricated by this study.

## Combined browser screen

Run the production preview from `frontend` on loopback with `npm run preview -- --host 127.0.0.1 --port 4174`.
From the repository root run `python scripts/measure_live_browser.py --rate 2 --seconds 20 --output <path>`.
The harness requires the preview's full build SHA to match checkout HEAD. For
an explicitly selected release, pass `--expected-build <full-sha>`. The report
records the preview SHA and harness SHA separately. A mismatch stops the screen
before the simulator starts. Use a preview built with the declared SHA.
The harness starts a local OPC UA simulator and authenticated read-only gateway,
then drives the actual browser source controls. It measures the age of each
newly rendered FL1 feed value from its source timestamp and the time from HTTP
response to visible value. It records repeated source timestamps, unrendered
responses, browser errors, host CPU, browser heap, preview build and harness
hashes. The app polls every two seconds, so intermediate source updates are
expected to be skipped. This screen does not measure every source update,
large geometry, concurrent users or operating-site transport. Host load is
recorded for interpretation and the result remains diagnostic.

The 2026-12-16 runs used preview commit `e400ff9`, 36 assets, 47 streams,
16 tags, one Chromium page at 1440 × 900, and 20 seconds per rate. Each
run rendered ten sampled responses with zero unrendered responses or page
errors. Source age p95 was 735 ms at 1 Hz, 505 ms at 2 Hz and 133 ms at
10 Hz. Response-to-visible p95 was 39, 44 and 43 ms respectively. With ten
samples, p95 and p99 are the maximum under the nearest-rank convention.
Host CPU p95 was 46.52%, 52.76% and 55.56%, so these observations do not
qualify a clean-host capacity envelope. Source age is measured for the
sampled value only, and the two-second browser poll skips intermediate
source updates. Raw reports are [1 Hz](../research/results/orebridge-live-browser-0.02.021-1hz-20261216.json),
[2 Hz](../research/results/orebridge-live-browser-0.02.021-2hz-20261216.json) and
[10 Hz](../research/results/orebridge-live-browser-0.02.021-10hz-20261216.json).

## Reproduction

From the repository root, install the pinned API requirements and run:

```powershell
python scripts/measure_gateway_capacity.py --rates 1 2 10 --duration 30 --output docs/research/results/orebridge-gateway-capacity-YYYYMMDD.json
```

The report records the git SHA at execution. The local simulator requires no account, external network, secrets, or write-capable application route.

## Browser timing phases, 2026-12-27

The browser screen records Playwright request wait and response transfer, observer decoding and parsing, and instrumented application JSON await and JSON-to-DOM commit delay. Request wait includes gateway processing and network time. JSON await includes any remaining body transfer. Commit delay includes contract validation, React scheduling and mutation observation, and does not measure paint. The observer also reports skipped or superseded samples. The producer reports completed publication cadence and missed deadlines.

The 20-second screens used the public 0.02.126 build through a loopback preview proxy, a local synthetic OPC UA server and an authenticated local gateway. The requested 1, 2 and 10 Hz rates achieved 1.000, 1.999 and 9.889 Hz. The observer rendered 20, 40 and 164 samples without errors. Host CPU p95 was 51.75%, 48.96% and 50.48%. These are diagnostic observations on this host, with no qualified target-device or operating-site capacity claim. Raw reports are [1 Hz](../research/results/orebridge-gateway-browser-0.02.126-1hz-20261227.json), [2 Hz](../research/results/orebridge-gateway-browser-0.02.126-2hz-20261227.json) and [10 Hz](../research/results/orebridge-gateway-browser-0.02.126-10hz-20261227.json).
