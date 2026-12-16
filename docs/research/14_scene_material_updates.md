# 3D scene material update measurement

The render loop previously traversed every asset mesh and wrote emissive colors
on each frame. The scene now collects emissive materials at construction and
after import, isolates cross-asset sharing, and writes only when an asset's
emphasis changes. Selection, highlighting and scope remain independent.

The [raw local measurement](results/orebridge-scene-emphasis-20261216.json)
compares the previous traversal with the cache using the authored scene and
a generated 100-asset scene. Run
`node frontend/scripts/measure-scene-emphasis.mjs <output.json>` from the
repository root after installing frontend dependencies. The generated scene
clones authored geometry. Samples are sequential after ten warmups on an
uncontrolled Windows host.

For 36 assets, 100 unchanged updates made 50,500 legacy material writes and
zero cached writes. Selection changes made 800 cached writes. For 100 assets,
the corresponding counts were 142,600, zero and 810. The measured collection
cost was 0.68 ms and 5.94 ms respectively. These are CPU material-update
measurements. They exclude WebGL rendering, GPU time, startup and network
latency. They do not establish the capacity envelope tracked in issue #51.
