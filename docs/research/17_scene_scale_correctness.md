# Generated scene functional screen

The [screen](../../frontend/scripts/check-scene-scale.mjs) uses the same deterministic graph expansion as the capacity harness. It loads the deployed app with the generated plant response intercepted locally. It verifies sampled equipment selections, an active WebGL context, nonuniform canvas pixels and absence of browser errors. The [report](results/orebridge-scene-scale-correctness-027.json) identifies the tested build and source graph hash.

On 0.02.027, the 36, 100, 250, 500, 1,000 and 2,000 asset cases passed on headless Chromium with SwiftShader. The generated graph repeats authored equipment and adds a chain of synthetic streams. This is a limited functional check. It does not establish realistic plant geometry, physical correctness, visual acceptance, frame rate, latency or supported capacity. Host-load qualification remains required for performance measurements.

Run from frontend with `node scripts/check-scene-scale.mjs URL SHA OUTPUT 36,100,250,500,1000,2000`. The URL and SHA must identify the same deployed build.

## Capacity screen on 0.02.157

The [raw screen](results/orebridge-capacity-0.02.157-20261228.json) identifies
main commit 14392debfe59134c811e8455a147f9433f97f46d, Chrome
159.0.8154.113, a 1280 by 800 viewport and the shared-train workload.
The preflight estimated 15.2 percent external CPU. During the 36-asset
screen the maximum estimate rose to 26.48 percent, exceeding the fixed
20 percent limit. The screen stopped before the 100-asset case.

The 36-asset sample recorded 3,431.96 ms cold load, 153.47 ms selection
p95 and 70.9 ms frame-interval p95. These are diagnostic measurements
under invalid host conditions, not a qualified capacity envelope.
The browser reported SwiftShader, so these values cannot establish
hardware-accelerated performance. No larger scale or site update rate
was qualified by this run.
