import * as T from 'three';

const instanceSources = new WeakSet<T.Object3D>();
export const isSceneInstanceSource = (object: T.Object3D) => instanceSources.has(object);

type Entry = { asset: T.Object3D; matrix: T.Matrix4; id: string };
type Batch = { mesh: T.InstancedMesh; entries: Entry[]; ids: string[]; emissive: T.InstancedBufferAttribute };

/** Instance only identical, opaque authored meshes. Semantic asset groups remain
 * in the original scene for framing, export and visibility. */
export function createSceneInstances(root: T.Group) {
  const group = new T.Group();
  const buckets = new Map<string, { source: T.Mesh; asset: T.Object3D; id: string }[]>();
  const hidden: T.Mesh[] = [];
  const batches: Batch[] = [];
  const lookup = new Map<T.Object3D, Batch>();
  root.updateMatrixWorld(true);
  for (const asset of root.children) {
    const id = asset.userData.assetId;
    if (typeof id !== 'string') continue;
    for (const source of asset.children) {
      if (source.constructor !== T.Mesh) continue;
      const mesh = source as T.Mesh;
      const material = mesh.material;
      if (!(material instanceof T.MeshStandardMaterial) || material.transparent || mesh.children.length
          || !mesh.visible || mesh.matrixWorld.determinant() <= 0) continue;
      // Spatial batches retain frustum culling when the global plant is zoomed in.
      const position = asset.matrixWorld.elements;
      const cell = [Math.floor((position[12] + 180) / 480), Math.floor((position[14] + 120) / 480)];
      const key = [cell.join(','), mesh.geometry.uuid, material.uuid, mesh.castShadow, mesh.receiveShadow,
        mesh.renderOrder, mesh.layers.mask].join(':');
      const bucket = buckets.get(key) ?? [];
      bucket.push({source:mesh, asset, id});
      buckets.set(key, bucket);
    }
  }
  for (const bucket of buckets.values()) {
    if (bucket.length < 2 || new Set(bucket.map(row => row.id)).size < 2) continue;
    const first = bucket[0].source;
    const material = (first.material as T.MeshStandardMaterial).clone();
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 instanceEmissive;\nvarying vec3 vInstanceEmissive;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceEmissive = instanceEmissive;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vInstanceEmissive;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vInstanceEmissive;');
    };
    material.customProgramCacheKey = () => 'orebridge-instance-emissive-v1';
    // Each batch owns its attribute. A shallow geometry clone shares vertex buffers.
    const geometry = new T.BufferGeometry();
    geometry.index = first.geometry.index;
    for (const [name, attribute] of Object.entries(first.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.groups = first.geometry.groups.map(g => ({...g}));
    geometry.boundingBox = first.geometry.boundingBox?.clone() ?? null;
    geometry.boundingSphere = first.geometry.boundingSphere?.clone() ?? null;
    const emissive = new T.InstancedBufferAttribute(new Float32Array(bucket.length * 3), 3);
    geometry.setAttribute('instanceEmissive', emissive);
    const mesh = new T.InstancedMesh(geometry, material, bucket.length);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.frustumCulled = true;
    const entries = bucket.map(({source, asset, id}) => {
      hidden.push(source);
      source.layers.set(31);
      instanceSources.add(source);
      return {asset, id, matrix:source.matrixWorld.clone()};
    });
    const batch = {mesh, entries, ids:[] as string[], emissive};
    batches.push(batch); lookup.set(mesh, batch); group.add(mesh);
  }
  let selected = '', highlighted: ReadonlySet<string> = new Set();
  function refresh() {
    const color = new T.Color();
    for (const batch of batches) {
      let n = 0;
      batch.ids = [];
      for (const entry of batch.entries) {
        if (!entry.asset.visible) continue;
        batch.mesh.setMatrixAt(n, entry.matrix);
        color.setHex(entry.id === selected ? 0x244b45 : highlighted.has(entry.id) ? 0x143a30 : 0);
        batch.emissive.setXYZ(n, color.r, color.g, color.b);
        batch.ids.push(entry.id); n++;
      }
      batch.mesh.count = n;
      batch.mesh.instanceMatrix.needsUpdate = true;
      batch.emissive.needsUpdate = true;
      batch.mesh.visible = n > 0;
      batch.mesh.computeBoundingSphere();
      batch.mesh.boundingBox = null;
    }
  }
  refresh();
  return {
    group,
    refresh,
    emphasis(id: string, highlights: ReadonlySet<string>) {
      selected = id; highlighted = highlights;
      const color = new T.Color();
      for (const batch of batches) {
        for (let i = 0; i < batch.ids.length; i++) {
          const asset = batch.ids[i];
          color.setHex(asset === selected ? 0x244b45 : highlighted.has(asset) ? 0x143a30 : 0);
          batch.emissive.setXYZ(i, color.r, color.g, color.b);
        }
        batch.emissive.needsUpdate = true;
      }
    },
    assetAt(object: T.Object3D, instanceId: number | undefined) {
      return instanceId === undefined ? undefined : lookup.get(object)?.ids[instanceId];
    },
    dispose() {
      for (const source of hidden) {
        source.layers.set(0);
        instanceSources.delete(source);
      }
      for (const batch of batches) {
        batch.mesh.geometry.dispose();
        (batch.mesh.material as T.Material).dispose();
        batch.mesh.dispose();
      }
      group.clear();
    },
  };
}
