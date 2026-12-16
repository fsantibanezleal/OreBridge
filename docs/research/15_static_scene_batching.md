# Static 3D equipment batching

Compatible opaque meshes are merged within each authored asset and material.
The asset group remains selectable and exportable. Named, mirrored, nested,
transparent and incompatible meshes are retained separately. Imported scenes
are not batched.

The [interleaved WebGL report](results/orebridge-scene-batching-20261216.json)
compares 36 authored assets at 1000 × 650 using headless Chrome and SwiftShader.
Mesh count fell from 505 to 144. Renderer calls including shadows fell from
1,002 to 280, while triangles remained 49,788. Maximum bounds error was
0.00000047 m and mean RGB absolute error was 0.0102 on the 0–255 scale.
Batch construction took 53.6 ms in the final run. Alternating 24 synchronized
renders per arm gave p50 37.1 versus 31.2 ms and p95 39.6 versus 33.5 ms.

A [second interleaved run](results/orebridge-scene-batching-repeat-20261216.json)
recorded p50 32.7 versus 27.9 ms and p95 34.4 versus 29.1 ms.
An [initial sequential gl.finish screen](results/orebridge-scene-batching-initial-20261216.json)
reported p50 3.3 versus 5.5 ms and p95 10.1 versus 17.5 ms. Its 12-sample
ordering and synchronization differ from the interleaved readPixels protocol,
so the timings are not comparable. The conflicting screen remains recorded.
The interleaved measurement is reproducible with
`node frontend/scripts/measure-scene-batching.mjs <output.json>`.
Neither run establishes hardware-specific capacity or a production frame-rate
guarantee. Issue #51 remains open.
