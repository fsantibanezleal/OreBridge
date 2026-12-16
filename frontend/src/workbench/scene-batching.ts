import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Batch only static, compatible direct children of one equipment group.
 * Asset groups remain intact for picking, visibility, selection and GLB export.
 */
export function batchAssetMeshes(asset: T.Group): { before: number; after: number } {
  const candidates = asset.children.filter((o): o is T.Mesh => o.constructor === T.Mesh);
  const groups = new Map<string, T.Mesh[]>();
  for (const mesh of candidates) {
    const g = mesh.geometry;
    if (Array.isArray(mesh.material) || mesh.material.transparent || !mesh.visible || mesh.name || mesh.children.length || Object.keys(mesh.userData).length
      || Object.keys(g.morphAttributes).length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity
      || Object.values(g.attributes).some(a => a instanceof T.InterleavedBufferAttribute)) continue;
    if (mesh.matrixAutoUpdate) mesh.updateMatrix();
    if (mesh.matrix.determinant() <= 0) continue;
    const attributes = Object.entries(g.attributes).sort(([a],[b])=>a.localeCompare(b))
      .map(([name,a])=>[name,a.itemSize,a.normalized,a.array.constructor.name,'gpuType' in a ? a.gpuType : null]);
    const key = JSON.stringify([mesh.material.uuid,!!g.index,attributes,mesh.castShadow,mesh.receiveShadow,
      mesh.renderOrder,mesh.frustumCulled,mesh.layers.mask]);
    const bucket = groups.get(key) ?? [];
    bucket.push(mesh); groups.set(key,bucket);
  }
  for (const bucket of groups.values()) {
    if (bucket.length < 2) continue;
    const pieces = bucket.map(mesh => mesh.geometry.clone().applyMatrix4(mesh.matrix));
    const geometry = mergeGeometries(pieces, false);
    for (const piece of pieces) piece.dispose();
    if (!geometry) continue;
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const first = bucket[0];
    const merged = new T.Mesh(geometry, first.material);
    merged.castShadow=first.castShadow; merged.receiveShadow=first.receiveShadow;
    merged.renderOrder=first.renderOrder; merged.frustumCulled=first.frustumCulled;
    merged.layers.mask=first.layers.mask;
    asset.add(merged);
    for (const mesh of bucket) asset.remove(mesh);
  }
  return {before:candidates.length, after:asset.children.filter(o=>o instanceof T.Mesh).length};
}
