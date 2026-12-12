# Browser capacity screen

## Scope

This is a first scale screen for the current global 3D workbench, not an industrial capacity certification. It uses the exact authored 36-asset, 47-stream graph and deterministic extra assets and chain streams cloned from that graph. The generated graph tests renderer and selection work as counts rise; it does not represent a surveyed plant, realistic spatial density, or realistic equipment diversity.

The screen runs the local static client in headless Chrome 159.0.8154.59 at 1280 by 800 on the reported Intel UHD Graphics D3D11 renderer. It records load-to-first-render, the first measured render callback, twelve equipment selections after two animation frames, JavaScript heap at the end of each screen, and requestAnimationFrame intervals while replay is running. The frame interval is a browser pacing measure, not a hardware-independent FPS guarantee. The first render callback includes shader warm-up and is not steady-state render time. All values and the machine-readable report are in [the result record](../research/results/orebridge-capacity-screen-20261212.json); the reproducible harness is `frontend/scripts/measure-plant-capacity.mjs`.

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

## Supported claims

This result does not establish a production device fleet, site-network update rate, or large-plant performance envelope. It does not measure OPC UA traffic, certificate validation, historian load, gateway latency, or site updates at 1, 2 or 10 Hz. The public build remains the 36-asset synthetic reference. No 100-, 250-, 500-, 1,000- or 2,000-asset capacity claim is made from this cloned-geometry screen. Issue #51 stays open for repeated runs, a representative plant model, an agreed target-device profile, and separate live-gateway update/load measurements.
