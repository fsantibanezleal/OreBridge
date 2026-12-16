export function workload(reference, count) {
  const plant = structuredClone(reference);
  const originals = [...plant.assets];
  const originalAssetCount = originals.length;
  const additions = count - originalAssetCount;
  const columns = Math.ceil(Math.sqrt(count));
  for (let i = 0; i < additions; i += 1) {
    const source = originals[i % originals.length];
    const row = structuredClone(source);
    const index = originalAssetCount + i;
    row.id = `CAP-${String(i + 1).padStart(5, '0')}`;
    row.name = { en: `Generated equipment ${i + 1}`, es: `Equipo generado ${i + 1}` };
    row.position = [((index % columns) - columns / 2) * 10, source.position[1], (Math.floor(index / columns) - columns / 2) * 10];
    plant.assets.push(row);
  }
  const added = plant.assets.slice(originalAssetCount);
  const sampleStream = plant.streams[0];
  for (let i = 0; i < added.length; i += 1) {
    const prior = i === 0 ? originals.at(-1) : added[i - 1];
    plant.streams.push({ ...structuredClone(sampleStream), id: `CAP-STREAM-${String(i + 1).padStart(5, '0')}`, source: prior.id, target: added[i].id });
  }
  return plant;
}

