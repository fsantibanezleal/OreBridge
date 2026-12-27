# Browser capacity screen

The plant-scale screen requires `OREBRIDGE_BUILD_SHA` to contain the full
lowercase SHA served by the preview's `build.json`. It checks the identity before
creating output or starting Chrome. Missing metadata, redirects and mismatches
stop the run. Historical reports without this check retain their original
qualification limits.

## Scope

This is a first scale screen for the current global 3D workbench, not an industrial capacity certification. It uses the exact authored 36-asset, 47-stream graph and deterministic extra assets and chain streams cloned from that graph. The generated graph tests renderer and selection work as counts rise; it does not represent a surveyed plant, realistic spatial density, or realistic equipment diversity.

Both screens run the local static client in headless Chrome 159.0.8154.59 at 1280 by 800, with WebGL reporting Intel UHD Graphics on D3D11. The repeat report identifies Windows x64, 32 logical processors, 32 GiB browser device-memory estimate and the same renderer; a post-run host inventory identified an Intel Core i9-14900HX, 48 GiB physical RAM and Windows 11 Pro. The harness records load-to-first-render, the first measured render callback, twelve equipment selections after two animation frames, JavaScript heap, requestAnimationFrame intervals and browser errors. The frame interval is browser pacing, not a hardware-independent FPS guarantee. First render includes shader warm-up and is not steady-state render time. Both raw reports are retained: [first run](../research/results/orebridge-capacity-screen-20261212.json) and [repeat](../research/results/orebridge-capacity-screen-repeat-20261213.json). Reproduce with `frontend/scripts/measure-plant-capacity.mjs`.

## Result

| Assets | Streams | Load to first render | First render callback | Selection p95 | Animation interval p50 / p95 | Intervals above 50 ms | JavaScript heap |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 36 | 47 | 2.18 s | 637 ms | 81 ms | 8.3 / 16.7 ms | 0 of 179 | 51 MB |
| 100 | 111 | 2.38 s | 953 ms | 107 ms | 20.8 / 33.4 ms | 0 of 87 | 78 MB |
| 250 | 261 | 3.95 s | 2.33 s | 166 ms | 49.9 / 70.8 ms | 16 of 40 | 115 MB |
| 500 | 511 | 7.54 s | 5.37 s | 271 ms | 104.6 / 141.6 ms | 23 of 23 | 158 MB |
| 1,000 | 1,011 | 14.80 s | 11.40 s | 441 ms | 212.5 / 262.4 ms | 17 of 17 | 255 MB |
| 2,000 | 2,011 | 35.86 s | 25.32 s | 693 ms | 391.6 / 525 ms | 13 of 13 | 455 MB |

No JavaScript or browser errors occurred. The 36-asset reference remained near a 60 Hz frame interval in this single run. The 100-asset generated scene fell below that pacing, and the 250-asset scene had long frame gaps. The high first-render cost and selection latency also need to be considered separately from the animation interval.

## Repeatability check

The same six graph sizes were measured again on `develop` `453dc832488c89f78ca6190a089040569ed295b7` on 2026-12-13. Both reports use the same authored source graph SHA-256 (`22e19a8d03c279d489f58412f6a3c6083e43f6dc63473a7c3189eb6a6a6a64e0`), generated-asset algorithm, viewport and Chrome channel. They are separate single-run observations, not randomized repeated trials; the measurements do not capture host utilization or power state.

| Assets | Load first run / repeat | First render first run / repeat | Selection p95 first run / repeat | Frame p50/p95 first run | Frame p50/p95 repeat | Heap first run / repeat |
|---:|---:|---:|---:|---:|---:|---:|
| 36 | 2.18 / 5.77 s | 0.64 / 1.17 s | 81 / 588 ms | 8.3 / 16.7 ms | 225 / 333 ms | 49 / 22 MB |
| 100 | 2.38 / 4.56 s | 0.95 / 1.67 s | 107 / 989 ms | 20.8 / 33.4 ms | 162 / 229 ms | 74 / 41 MB |
| 250 | 3.95 / 11.03 s | 2.33 / 7.25 s | 166 / 685 ms | 49.9 / 70.8 ms | 217 / 767 ms | 110 / 68 MB |
| 500 | 7.54 / 14.17 s | 5.37 / 11.02 s | 271 / 6,845 ms | 104.6 / 141.6 ms | 500 / 725 ms | 151 / 110 MB |
| 1,000 | 14.80 / 45.02 s | 11.40 / 39.02 s | 441 / 2,320 ms | 212.5 / 262.4 ms | 642 / 1,396 ms | 255 / 178 MB |
| 2,000 | 35.86 / 77.18 s | 25.32 / 64.95 s | 693 / 2,943 ms | 391.6 / 525 ms | 1,162 / 2,562 ms | 455 / 342 MB |

Every scale completed without JavaScript or browser errors, but run-to-run rendering and interaction results differ sharply even at 36 assets. The second run's frame p95 ranges from 333 ms at 36 assets to 2,562 ms at 2,000; selection p95 ranges from 588 to 6,845 ms. The lower heap values do not offset the latency difference. This disagreement falsifies a stable frame-rate or supported-scale claim from the first run. The paired screens show a sensitivity that needs investigation with controlled host-load, power, GPU-selection and warm-up measurements before setting a capacity envelope. No test here measures live update-to-render latency.

## Supported claims

These screens do not establish a production device fleet, site-network update rate, or large-plant performance envelope. They do not measure OPC UA traffic, certificate validation, historian load, gateway latency, or site updates at 1, 2 or 10 Hz. The public build remains the 36-asset synthetic reference. The discordant 36-asset measurements also preclude claiming stable 60 Hz performance for the current workstation profile. No 100-, 250-, 500-, 1,000- or 2,000-asset capacity claim is made from cloned geometry. Issue #51 stays open for controlled repeated runs, a representative plant model, an agreed target-device profile, and separate live-gateway update/load measurements.

## Host-load validity gate

The harness now records the Windows or Linux host CPU model, logical CPU count, physical memory, and system CPU utilization before and during each scale. It refuses to launch the browser if the one-second preflight sample exceeds 20% utilization and marks the run invalid if any monitored sample exceeds that ceiling. A refusal writes a report with zero measured scales. This keeps overload evidence visible while preventing a busy-host result from being used as a device-capacity claim. The two earlier raw runs predate this gate, do not include host utilization, and remain useful only as evidence that repeatability was not established; they do not become valid capacity measurements retroactively.

## 2026-12-13 refused attempt

A new production-build screen was attempted against the exact 0.02.010 build (`17301d518281162c624148b0ca90b337ad23d0af`) with the existing 20% host-CPU rule unchanged. The one-second preflight measured 51.06%, so the harness refused before launching Chrome and measured zero scales. The raw refusal record is [orebridge-capacity-refusal-20261213.json](../research/results/orebridge-capacity-refusal-20261213.json). This is evidence of an invalid run condition, not evidence of browser capacity. Issue #51 remains open.

## 2026-12-15 refused attempt

The capacity harness was run against deployed 0.02.011 at `c7b8fb1ec91a93f4e01a6c06f261df383ca35c37`, Chromium, and the declared 1280 by 800 viewport. Its one-second host preflight measured 20.03%, just above the unchanged 20% ceiling. It refused before launching Chromium; zero scales were measured. The raw refusal report is [orebridge-capacity-screen-20261215.json](../research/results/orebridge-capacity-screen-20261215.json). This is not a capacity result and does not alter the supported-scale boundary. Issue #51 remains open.


## 2026-12-15 in-run invalidated retries

Two retries targeted deployed 0.02.011 / `c7b8fb1ec91a93f4e01a6c06f261df383ca35c37` with the 20% CPU gate unchanged. The bundled Chromium software-WebGL run passed its 10.17% preflight but exceeded the limit during its first 36-asset scale, reaching 53.71%; the one recorded scale is invalid. A Google Chrome run passed its 7.77% preflight, used Intel UHD Direct3D 11, then reached 42.35% during the first 36-asset scale; that single scale is also invalid. Raw reports are [SwiftShader retry](../research/results/orebridge-capacity-retry-swiftshader-20261215.json) and [Chrome Intel retry](../research/results/orebridge-capacity-retry-chrome-intel-20261215.json). Neither report establishes a valid capacity result; no larger scale or live-update result is claimed. The invalid runs do not change the frozen 20% gate or supported-scale boundary. Issue #51 remains open.

### Additional Chrome retry on RTX-equipped host

A fresh single-scale attempt against the same deployed build used Google Chrome 159.0.8154.59 on the Windows 11 Pro / i9-14900HX host with 32 logical CPUs and 48 GiB RAM. Preflight passed at 11.08%, but the first 36-asset scale reached 35.60% host CPU (next samples 30.34%, 18.63%, 22.98% and 19.32%), exceeding the frozen 20% run-validity limit. Chrome selected Intel UHD D3D11 despite the host also having an NVIDIA RTX 4070 Laptop GPU. The run has no browser errors, but is marked invalid; its diagnostics (3.06 s cold load, 28.55 ms selection p95, 50 ms animation interval p95 and 451.9 ms renderer-caption render time) are not admissible capacity findings. The exact report is [orebridge-capacity-retry-chrome-rtx-20261215.json](../research/results/orebridge-capacity-retry-chrome-rtx-20261215.json), SHA-256 `5ac7de11f1efd9029701d1bd6de3d5f91705f97b24bda41be66ac896d94e2c2b`. No 36-asset supported-scale claim is made from this run.

### High-performance adapter probe

For a dual-GPU Chrome probe, set `OREBRIDGE_BROWSER=chrome` and `OREBRIDGE_FORCE_HIGH_PERFORMANCE_GPU=true`. The harness adds Chromium's `--force_high_performance_gpu` switch; the result records the request and the actual WebGL renderer. The renderer string, not the requested switch, determines which adapter was measured. Chrome's own troubleshooting guidance says its Windows adapter selection can default to integrated graphics and documents the high-performance GPU flag ([Chrome for Developers](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips); [Chromium GPU switch](https://chromium.googlesource.com/chromium/src/gpu/+/9789389fe52e91181e676010908c5bd56dfd9c9d/config/gpu_switches.cc)). The flag does not relax the host-load or repeatability gates.

Before adding the preference switch, another exact-production Chrome 36-asset probe passed preflight at 11.90% but peaked at 22.79%, so it was invalid under the 20% ceiling. It used Intel UHD graphics, recorded 3.25 s cold load, 35.45 ms selection p95, 12.6 ms animation interval p95 and 459.1 ms renderer-caption time, with no browser errors. These diagnostics are not admissible capacity results. The raw report is [orebridge-capacity-current-36-invalid-20261215.json](../research/results/orebridge-capacity-current-36-invalid-20261215.json), SHA-256 `EA2061CFD001169C3698F156F116EA9132E6EFC56B3BE8781B4FB1AB86370AA`.

The switch selected the RTX 4070 Laptop GPU on the next exact-production 36-asset probe. Preflight was 10.27%, but host CPU reached 32.41%, so the run remains invalid under the unchanged 20% ceiling. The browser reported no errors; diagnostics were 1.98 s cold load, 32.37 ms selection p95, 4.8 ms animation interval p95 and 348.5 ms renderer-caption time. These are not admissible capacity findings. The raw record is [orebridge-capacity-high-gpu-36-invalid-20261215.json](../research/results/orebridge-capacity-high-gpu-36-invalid-20261215.json), SHA-256 `069609233eDEC39AE63EB3941EDB8285B6DBEEA467BF0F4301D990007EC5633A`. It confirms adapter selection, not supported performance. Issue #51 remains open.

### Exact 0.02.012 release retry

A single 36-asset / 47-stream Chrome 159 screen used deployed release 0.02.012 at `668eaa10c8deeb0e95ed46a77740538e3d707ee7`. The 1-second preflight was 19.81%, but the first in-run host sample reached 32.41%; the maximum across the six samples was 32.41%, so the one scale is invalid under the then-current 20% total-host rule. Chrome selected Intel UHD D3D11; there were no browser errors. The recorded cold-load diagnostic was 3.40 s and the 12 selection samples had a 24.75 ms p95. These are diagnostics from an invalid run, not accepted capacity results. The full raw record is [orebridge-capacity-release-0.02.012-20261215.json](../research/results/orebridge-capacity-release-0.02.012-20261215.json), SHA-256 `dd01d12ee50462f3f5aec1b52e85c1f393165e37683e2901e6e2465dad18a9c9`. No supported capacity envelope is established; issue #51 remains open.

## CPU attribution correction

The original in-run validity calculation used total machine CPU, which includes Chrome and the Node harness. This made target workload CPU count as external host contention and could invalidate the workload being measured. Earlier reports remain invalid under that original rule; they are not retroactively reclassified. The harness now samples total CPU and separately reads Chrome's process-family cumulative CPU through Chromium DevTools Protocol `SystemInfo.getProcessInfo` plus the Node harness CPU through `process.cpuUsage()`. It estimates external/background CPU as the non-negative residual, and retains all three raw percentages per sample. The existing 20% ceiling applies to this residual; total host and target-process CPU remain visible as measurements. The one-second preflight still refuses a busy host before launching Chrome. A run is admissible only when attribution succeeds and estimated external/background load stays at or below 20% for every sample. These estimates are limited by sampling alignment and OS scheduling; the raw series is retained for review. The corrected method requires a fresh exact-production run before any capacity conclusion.

The corrected accounting implementation and four unit cases were merged through PR #107 at `c31772b546c3aead8d4bcd1ec6cc925a3f95e82a` (develop CI `49633914428`). The run command remains `npm run capacity:screen -- --url https://orebridge.fasl-work.com --assets 36 --streams 47`; the harness records Chrome's actual renderer and does not infer adapter use from the request flag. This documents reproducibility, not a passing capacity result.

### Corrected-method preflight refusal

The first fresh attempt against exact production 0.02.012 (`668eaa10c8deeb0e95ed46a77740538e3d707ee7`) measured 21.47% total host CPU and 0.24% Node-harness CPU during preflight, yielding 21.23% estimated background CPU. It correctly refused before starting Chrome; zero scales were measured. The raw v3 refusal is [orebridge-capacity-release-0.02.012-attributed-20261215.json](../research/results/orebridge-capacity-release-0.02.012-attributed-20261215.json), SHA-256 `221984ff4298b27379120d1b3776cf9b8434992ccb9154254e0c1cb724eeeb18`. This is a refused precondition, not a capacity result. The revised in-run attribution still needs a fresh qualifying run before it is validated against actual browser process use.

### Corrected-method process-attribution retry

A fresh 36-asset / 47-stream run passed preflight at 17.40% estimated background CPU and launched the exact deployed build. During the run, total host CPU peaked at 66.55%; Chrome's measured process family accounted for 47.09%, the Node harness for at most 0.14%, and the estimated external/background residual peaked at 21.43%. That correctly invalidated the scale under the unchanged 20% background ceiling. This demonstrates that target CPU is now reported separately, but does not yet establish an admissible capacity result. Chrome used SwiftShader; no browser errors occurred. The diagnostic animation p95 was 50.1 ms and the scene caption reported 104.1 ms/render; because the scale is invalid, these are not accepted capacity claims. The raw v3 result is [orebridge-capacity-release-0.02.012-attributed-retry-20261215.json](../research/results/orebridge-capacity-release-0.02.012-attributed-retry-20261215.json), SHA-256 `38084fdb15093117f86059f76f0ccbf40f18020978de7164da592ad7d924124a`. Issue #51 remains open for a qualifying controlled run, hardware renderer and representative geometry/update evidence.

### Corrected-method RTX 4070 retry

The next exact-build attempt used Chrome's high-performance GPU request and confirmed the RTX 4070 Laptop GPU D3D11 renderer. It passed preflight at 13.61% estimated background CPU, then exceeded the unchanged 20% in-run ceiling: external/background CPU peaked at 29.19% while total host CPU peaked at 31.06%; Chrome process-family CPU peaked at 7.44% and the harness at 0.05%. The one 36-asset / 47-stream scale is invalid. The reported selection p95 (28.89 ms), animation p95 (8.3 ms) and caption time (194.1 ms/render) are invalid-run diagnostics only. There were no browser errors, but no capacity claim is accepted. The raw report is [orebridge-capacity-release-0.02.012-attributed-chrome-rtx-20261215.json](../research/results/orebridge-capacity-release-0.02.012-attributed-chrome-rtx-20261215.json), SHA-256 `382cdd34b376419522eba8f9c562175cb9eea33c5f04855b5f47149f3bbdf662`. Issue #51 remains open for a qualifying controlled run with representative geometry and update evidence.

### Current deployment preflight refusal

A fresh single-scale attempt against the current workflow deployment `00f6ef4c6e0dc1921c55e4acadb06caa65cb4dc9` used the exact authored 36-asset / 47-stream graph and requested Chrome's high-performance adapter. The one-second preflight measured 84.04% estimated external/background CPU (84.04% total host, 0% Node harness), above the unchanged 20% ceiling. Chrome did not launch and zero scales were measured. The raw refusal is [orebridge-capacity-36-main-00f6ef4-20261215-refusal.json](../research/results/orebridge-capacity-36-main-00f6ef4-20261215-refusal.json), SHA-256 `890e296a4d280c55942fbb407722628ad6c7d55d54193094a4032f85752e62b7`. This is not a capacity result; the supported envelope remains unestablished and issue #51 stays open.

### Current deployment preflight refusal (0.02.016)

On 2026-12-16, a one-scale browser-capacity attempt against exact production SHA `7c02fc27385fde9531d98bd900f23f4d3912ea71` used the 36-asset authored graph, Chrome high-performance GPU request, and this Windows 11 Pro / Intel Core i9-14900HX / 32-logical-CPU / RTX 4070 Laptop GPU host. The unchanged one-second preflight attributed 25.89% CPU to external/background work, above the existing 20% admission ceiling. The harness correctly refused before launching Chrome: zero scales, no renderer or capacity metrics. Raw report: [orebridge-capacity-release-0.02.016-20261216-refusal.json](../research/results/orebridge-capacity-release-0.02.016-20261216-refusal.json). This refusal is not a capacity result and establishes no supported asset or update-rate envelope. Issue #51 remains open.


### Production 0.02.036 RTX attempt

The exact deployed build `fdd1b9730541a5533a596b773aa7151c6e91c588` passed
the preflight at 16.94% estimated background CPU. During the 36-asset,
47-stream Chrome run on the RTX 4070 Laptop GPU, estimated background CPU
reached 29.44%, exceeding the unchanged 20% ceiling. The harness invalidated
the run after one scale. No browser errors were reported. Selection p95
61.43 ms and animation interval p95 4.3 ms are diagnostics only. No qualified
capacity envelope follows from this run.

Raw report: [orebridge-capacity-0.02.036-invalid-20261216.json](../research/results/orebridge-capacity-0.02.036-invalid-20261216.json).
SHA-256: `46bce470d9f3438a6005761236709a0cfce8e18bfaa3772b3dbd080e203ab4f5`. Issue #51 remains open.

### Production 0.02.044 gateway and browser screen

The exact production source commit `cc80cf29c38f6e001d155876616cd1e7568a33f9`
was checked before measurement. The local Windows 11, 32-logical-CPU gateway
screen used the 16-tag authored graph, real loopback OPC UA TCP and HTTP TCP,
and ten seconds at each requested rate. At 1, 2 and 10 Hz it completed 11,
21 and 101 polls respectively, with zero refused or partial polls and zero
missed deadlines. HTTP p95 was 38.67, 12.55 and 11.00 ms respectively.
These measurements describe the simulator and this host only.

[Gateway raw report](../research/results/orebridge-gateway-capacity-0.02.044-20261216.json)

The browser preflight measured 21.12% and 20.15% estimated background CPU
on two attempts. Both exceeded the unchanged 20% limit. No browser launched,
no scale was measured, and the larger-plant envelope remains unverified.

[First refusal](../research/results/orebridge-browser-capacity-0.02.044-refusal-20261216.json)
[Retry refusal](../research/results/orebridge-browser-capacity-0.02.044-retry-refusal-20261216.json)
Issue #51 remains open.

### Browser diagnostic on cab86907

The loopback browser harness ran against an exact-SHA local build at 1, 2 and
10 Hz for ten seconds each. All three runs rendered five polls without browser
errors. The application polls every two seconds, so these rates describe source
updates and do not establish 10 Hz rendering. Source-to-visible p95 was 913,
745 and 141 ms respectively. Host CPU p95 was 54.06%, 43.73% and 44.17%.
These exceed the 20% background ceiling, so the runs do not qualify a capacity
envelope. The raw diagnostics are in `docs/research/results/orebridge-browser-cab8690-{1,2,10}hz-20261216.json`.
The larger-scale and controlled-host measurements remain open.

### Configurable polling diagnostic

The source rail offers 2000, 1000, 500 and 100 ms polling intervals. Requests
are serialized and slow responses reduce the effective rate. History is bounded
to 1800 samples and at most the configured six-minute sample budget.
The [500 ms diagnostic](../research/results/orebridge-browser-poll-500ms-ab16520-20261216.json)
rendered ten responses from a 2 Hz simulated source in five seconds. A 100 ms
screen timed out under host load and does not establish 10 Hz capacity. The
measurement harness bounds concurrent observation work and records skipped samples.

### Scoped analysis diagnostic

The 0.02.057 candidate `e3b943222466d7c806f950293dbb56008f96d9ac` ran the
10 Hz source and 100 ms polling screen for five seconds. It rendered 50 of 50
responses, with no skipped samples or browser errors. Source-to-visible p95
was 43 ms and response-to-visible p95 was 9.20 ms. Host CPU p95 was 33%, above
the 20% qualification ceiling. This is a short diagnostic, not a qualified
capacity envelope. The [raw result](../research/results/orebridge-browser-e3b9432-100ms-20261216.json)
records the exact candidate and harness identities.

### Interaction and topology instrumentation

The v4 screen records raw selection, navigation and frame intervals with p50, p95 and p99, camera pan/zoom timing and canvas-change hashes, and a site-plan stream selection check. It records harness and workload hashes. Generated scales tile isolated copies of the authored process graph, preserving internal stream properties and tag bindings. The final module may be partial. Scoped navigation still uses authored area membership, so the replicated modules are measured in the global scene. These are synthetic stress workloads, not surveyed sites.

The first 0.02.075 interaction run reached navigation but failed on an incorrect rail selector, subsequently corrected. The next preflight refused at 21.06% background CPU against the unchanged 20% ceiling. The [refusal](../research/results/orebridge-capacity-interactions-075-refusal.json) has zero measured scales. The corrected harness has unit-tested distributions and topology, but its full interaction run remains unqualified. No new capacity envelope is claimed.


## Spatial batching diagnostic, 2026-12-27

Repeated authored equipment shares geometry and uses spatially partitioned
instances above 100 assets. Picking maps each instance back to its asset.
Visibility follows the active area and selection uses per-instance emission.
Streams retain their tube geometry and selection opacity in spatial batches.
Flow markers retain their sphere geometry and causal curve positions.

The focused global-framing software-WebGL comparison alternated six samples
after warmup. Times include a synchronized pixel read. Pixel error is mean
absolute RGBA channel difference on the 8-bit image. Equipment and streams
were measured separately.

| Geometry | Count | Original calls | Batched calls | Original / batched mean | Pixel error |
|---|---:|---:|---:|---:|---:|
| equipment | 100 | 406 | 267 | 23.90 / 24.20 ms | 0.0227 |
| equipment | 250 | 995 | 457 | 49.52 / 53.17 ms | 0.0946 |
| streams | 329 | 329 | 8 | 21.98 / 16.30 ms | 0.0012 |

The local 250-asset, 329-stream journey loaded in 2357 ms
and selected three distinct assets without page or WebGL errors. It exercised
the actual workbench with a generated graph. Screenshots differed across
selections. Equipment draw calls fell but the 250-asset software-rendered
mean did not improve. Stream timing improved in this single diagnostic.
These measurements do not qualify the 2,000-asset target, GPU hardware,
site geometry, gateway rates or stable frame pacing. Issue #51 remains open.

Raw [draw comparison](../research/results/scene-batching-20261227.json) and
[journey evidence](../research/results/scene-journey-20261227.json) record the
samples and source identities. Reproduce from `frontend` with
`node scripts/measure-scene-instances.mjs` and
`node scripts/check-scene-instances.mjs`, setting `TEMP`,
`OREBRIDGE_INSTANCE_OUTPUT` and `OREBRIDGE_SCENE_OUTPUT` to new files
outside the repository.

## Area navigation correction, 2026-12-27

The 0.02.098 capacity screen passed its initial CPU preflight at 18.34%,
then failed waiting for the mine area because choosing the whole plant
reset the active 3D view to overview. Background CPU reached 33.41%.
No scale completed or qualified. The [failed run](../research/results/scene-capacity-navigation-failure-098-20261227.json)
is retained as diagnostic evidence only.

Area changes now preserve the selected visualization, including returning
to the whole plant. Drilling from the global overview still opens the
process schematic. The [local browser journey](../research/results/scene-navigation-20261227.json)
exercised every area and the whole-plant return in 3D with a generated
250-asset graph. This is functional evidence, not a capacity result.

## Shared processing-train workloads, 2026-12-27

The v5 screen defaults to `shared-trains`, which repeats the authored crushing, grinding, flotation and dewatering train while sharing ROM feed, process-water supply and tailings boundaries. A partial final train remains connected to the authored plant. Equipment geometry, stream properties and tags are copied deterministically for rendering stress. These synthetic rates do not establish a balanced process or surveyed layout. `OREBRIDGE_CAPACITY_TOPOLOGY=isolated` retains the earlier isolated-module workload. Scoped navigation still covers the authored areas; generated trains are measured globally.

Run `npm run check:capacity-workload -- https://orebridge.fasl-work.com` for a functional 100-asset scene and selection check. Unit checks cover deterministic connectivity and stream identity through 2,000 assets. This functional check does not qualify performance. The 0.02.127 preflight refused at 42.53% estimated background CPU against the 20% ceiling and measured zero scales. The [refusal record](../research/results/orebridge-capacity-0.02.127-preflight-20261227.json) uses the earlier isolated workload. A qualifying target-device run and representative site geometry remain outstanding.
