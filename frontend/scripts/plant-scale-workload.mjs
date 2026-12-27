/** Replicate authored process modules, preserving internal topology and units. */
export function workload(reference, count, topology = 'isolated') {
  const originalCount = reference.assets.length;
  if (!Number.isSafeInteger(count) || count < originalCount || !originalCount) {
    throw new Error('Asset count must be an integer at least as large as the reference');
  }
  if (topology === 'shared-trains') return sharedTrains(reference, count);
  if (topology !== 'isolated') throw new Error('Unknown capacity topology');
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

// Parallel processing trains share the authored ROM, process-water and tailings
// boundaries. Rates are copied solely to exercise rendering, not to close a balance.
function sharedTrains(reference, count) {
  const train = ['CV1', 'CR1', 'SC1', 'CR2', 'BIN', 'SAG', 'PU1', 'CY1', 'BAL', 'FL1', 'FL2', 'RGM', 'CTH', 'FIL', 'CON'];
  const boundaries = new Set(['S04', 'S22', 'S23', 'S30', 'S31']);
  const assetsById = new Map(reference.assets.map(asset => [asset.id, asset]));
  if (train.some(id => !assetsById.has(id)) || [...boundaries].some(id => !reference.streams.some(s => s.id === id))) {
    throw new Error('Reference does not contain the required processing train and boundaries');
  }
  const plant = structuredClone(reference);
  const xs = reference.assets.map(a => a.position[0]);
  const zs = reference.assets.map(a => a.position[2]);
  const width = Math.max(...xs) - Math.min(...xs) + 100;
  const depth = Math.max(...zs) - Math.min(...zs) + 100;
  const modules = Math.ceil((count - reference.assets.length) / train.length);
  const columns = Math.max(1, Math.ceil(Math.sqrt(modules + 1)));
  for (let module = 1; module <= modules; module++) {
    const prefix = `TRAIN-${String(module).padStart(3, '0')}-`;
    const ids = new Map(train.slice(0, Math.min(train.length, count - plant.assets.length))
      .map(id => [id, prefix + id]));
    const dx = (module % columns) * width;
    const dz = Math.floor(module / columns) * depth;
    for (const [id, copyId] of ids) {
      const asset = structuredClone(assetsById.get(id));
      asset.id = copyId;
      asset.name = { en: `${asset.name.en} · train ${module + 1}`, es: `${asset.name.es} · línea ${module + 1}` };
      asset.position = [asset.position[0] + dx, asset.position[1], asset.position[2] + dz];
      plant.assets.push(asset);
    }
    for (const stream of reference.streams) {
      const source = ids.get(stream.source), target = ids.get(stream.target);
      if ((source && target) || (boundaries.has(stream.id) && (source || target))) {
        plant.streams.push({ ...structuredClone(stream), id: prefix + stream.id,
          source: source ?? stream.source, target: target ?? stream.target });
      }
    }
    for (const tag of reference.tags) if (ids.has(tag.asset_id)) {
      plant.tags.push({ ...structuredClone(tag), tag_id: prefix + tag.tag_id, asset_id: ids.get(tag.asset_id) });
    }
  }
  return plant;
}
