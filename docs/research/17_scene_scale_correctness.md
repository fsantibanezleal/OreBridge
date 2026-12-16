# Generated scene functional screen

The [screen](../../frontend/scripts/check-scene-scale.mjs) uses the same deterministic graph expansion as the capacity harness. It loads the deployed app with the generated plant response intercepted locally. It verifies sampled equipment selections, an active WebGL context, nonuniform canvas pixels and absence of browser errors. The [report](results/orebridge-scene-scale-correctness-027.json) identifies the tested build and source graph hash.

On 0.02.027, the 36, 100, 250, 500, 1,000 and 2,000 asset cases passed on headless Chromium with SwiftShader. The generated graph repeats authored equipment and adds a chain of synthetic streams. This is a limited functional check. It does not establish realistic plant geometry, physical correctness, visual acceptance, frame rate, latency or supported capacity. Host-load qualification remains required for performance measurements.

Run from frontend with `node scripts/check-scene-scale.mjs URL SHA OUTPUT 36,100,250,500,1000,2000`. The URL and SHA must identify the same deployed build.
