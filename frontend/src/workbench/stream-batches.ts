import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Span = { start: number; count: number; source: string; target: string; alpha: number };
type Batch = { mesh: T.Mesh; color: T.BufferAttribute; spans: Span[] };

/** Merge opaque geometry spatially while retaining each stream's selection alpha.
 * The source meshes remain available to the scene controller for scope updates. */
export function createStreamBatches() {
  const group = new T.Group();
  const materials = [
    new T.MeshStandardMaterial({color:0x9b7751, transparent:true, vertexColors:true}),
    new T.MeshStandardMaterial({color:0x288cba, transparent:true, vertexColors:true}),
  ];
  let batches: Batch[] = [];
  let selected = '';
  const clear = () => {
    for (const batch of batches) batch.mesh.geometry.dispose();
    group.clear(); batches = [];
  };
  return {
    group,
    rebuild(edges: readonly T.Mesh[]) {
      clear();
      const buckets = new Map<string, {water: boolean; edges: T.Mesh[]}>();
      for (const edge of edges) {
        if (!edge.visible) continue;
        const geometry = edge.geometry;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const center = geometry.boundingSphere!.center;
        const water = !!edge.userData.water;
        const key = [water, Math.floor((center.x+180)/480), Math.floor((center.z+120)/480)].join(':');
        const bucket = buckets.get(key) ?? {water, edges:[]};
        bucket.edges.push(edge); buckets.set(key,bucket);
      }
      for (const {water, edges: members} of buckets.values()) {
        const spans: Span[] = [], pieces: T.BufferGeometry[] = [];
        let offset = 0;
        for (const edge of members) {
          const geometry = edge.geometry.clone();
          const count = geometry.getAttribute('position').count;
          const stream = edge.userData.stream as {source: string; target: string};
          const alpha = stream.source === selected || stream.target === selected ? .95 : .35;
          const rgba = new Float32Array(count * 4);
          for (let i=0; i<count; i++) rgba.set([1,1,1,alpha], i*4);
          geometry.setAttribute('color',new T.BufferAttribute(rgba,4));
          spans.push({start:offset,count,source:stream.source,target:stream.target,alpha});
          offset += count; pieces.push(geometry);
        }
        const geometry = mergeGeometries(pieces, false);
        pieces.forEach(piece => piece.dispose());
        if (!geometry) throw new Error('Incompatible stream geometry');
        geometry.computeBoundingSphere();
        const mesh = new T.Mesh(geometry,materials[water?1:0]);
        group.add(mesh);
        batches.push({mesh,color:geometry.getAttribute('color') as T.BufferAttribute,spans});
      }
    },
    select(id: string) {
      selected = id;
      for (const batch of batches) {
        let changed = false;
        for (const span of batch.spans) {
          const alpha = span.source === id || span.target === id ? .95 : .35;
          if (alpha === span.alpha) continue;
          span.alpha = alpha; changed = true;
          for (let i=span.start; i<span.start+span.count; i++) batch.color.setW(i,alpha);
        }
        if (changed) batch.color.needsUpdate = true;
      }
    },
    dispose() { clear(); materials.forEach(material=>material.dispose()); },
  };
}
