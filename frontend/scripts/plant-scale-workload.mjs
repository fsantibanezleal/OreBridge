/** Replicate authored process modules, preserving internal topology and units. */
export function workload(reference, count) {
  const originalCount = reference.assets.length;
  if (!Number.isSafeInteger(count) || count < originalCount || !originalCount) {
    throw new Error('Asset count must be an integer at least as large as the reference');
  }
  const plant = structuredClone(reference);
  const xs = reference.assets.map(a => a.position[0]);
  const zs = reference.assets.map(a => a.position[2]);
  const width = Math.max(...xs) - Math.min(...xs) + 100;
  const depth = Math.max(...zs) - Math.min(...zs) + 100;
  const modules = Math.ceil(count / originalCount);
  const columns = Math.ceil(Math.sqrt(modules));
  for (let module = 1; module < modules; module += 1) {
    const prefix = `CAP-${String(module).padStart(3, '0')}-`;
    const remaining = Math.min(originalCount, count - module * originalCount);
    const assets = reference.assets.slice(0, remaining);
    const ids = new Map(assets.map(asset => [asset.id, prefix + asset.id]));
    const dx = (module % columns) * width;
    const dz = Math.floor(module / columns) * depth;
    for (const asset of assets) {
      const row = structuredClone(asset);
      row.id = ids.get(asset.id);
      row.name = {en:`${asset.name.en} · module ${module + 1}`, es:`${asset.name.es} · módulo ${module + 1}`};
      row.position = [asset.position[0] + dx, asset.position[1], asset.position[2] + dz];
      plant.assets.push(row);
    }
    for (const stream of reference.streams) {
      if (ids.has(stream.source) && ids.has(stream.target)) {
        plant.streams.push({...structuredClone(stream), id:prefix + stream.id,
          source:ids.get(stream.source), target:ids.get(stream.target)});
      }
    }
    for (const tag of reference.tags) {
      if (ids.has(tag.asset_id)) plant.tags.push({...structuredClone(tag), tag_id:prefix + tag.tag_id, asset_id:ids.get(tag.asset_id)});
    }
  }
  return plant;
}
