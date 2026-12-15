# Browser capacity screen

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

A single 36-asset / 47-stream Chrome 159 screen used deployed release 0.02.012 at `668eaa10c8deeb0e95ed46a77740538e3d707ee7`. The 1-second preflight was 19.81%, but the first in-run host sample reached 32.41%; the maximum across the six samples was 32.41%, so the one scale is invalid under the unchanged 20% criterion. Chrome selected Intel UHD D3D11; there were no browser errors. The recorded cold-load diagnostic was 3.40 s and the 12 selection samples had a 24.75 ms p95. These are diagnostics from an invalid run, not accepted capacity results. The full raw record is [orebridge-capacity-release-0.02.012-20261215.json](../research/results/orebridge-capacity-release-0.02.012-20261215.json), SHA-256 `dd01d12ee50462f3f5aec1b52e85c1f393165e37683e2901e6e2465dad18a9c9`. No supported capacity envelope is established; issue #51 remains open.
