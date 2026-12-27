import * as T from 'three';
import { isSceneInstanceSource } from './scene-instances';

type EmissiveMaterial = T.Material & { emissive: T.Color };
type Entry = { materials: Set<EmissiveMaterial>; color?: number };
export type SceneEmphasis = Map<string, Entry>;

/** Collect once per scene change. Isolate materials shared by different assets. */
export function collectSceneEmphasis(assets: ReadonlyMap<string, T.Object3D>): SceneEmphasis {
  const result: SceneEmphasis = new Map();
  const owners = new Map<T.Material, string>();
  for (const [id, root] of assets) {
    const materials = new Set<EmissiveMaterial>();
    const clones = new Map<T.Material, T.Material>();
    const isolate = (material: T.Material) => {
      if (!(('emissive' in material) && material.emissive instanceof T.Color)) return material;
      const owner = owners.get(material);
      if (owner && owner !== id) {
        let copy = clones.get(material);
        if (!copy) {
          copy = material.clone();
          clones.set(material, copy);
          owners.set(copy, id);
        }
        material = copy;
      } else owners.set(material, id);
      materials.add(material as EmissiveMaterial);
      return material;
    };
    const visit = (object: T.Object3D) => {
      if (object !== root && object.userData.assetId && object.userData.assetId !== id) return;
      if (object instanceof T.Mesh && !isSceneInstanceSource(object)) {
        object.material = Array.isArray(object.material) ? object.material.map(isolate) : isolate(object.material);
      }
      for (const child of object.children) visit(child);
    };
    visit(root);
    result.set(id, { materials });
  }
  return result;
}

/** Update only changed assets, without walking the scene graph on each frame. */
export function updateSceneEmphasis(cache: SceneEmphasis, selected: string, highlight: ReadonlySet<string>) {
  let writes = 0;
  for (const [id, entry] of cache) {
    const color = id === selected ? 0x244b45 : highlight.has(id) ? 0x143a30 : 0;
    if (entry.color === color) continue;
    entry.color = color;
    for (const material of entry.materials) {
      material.emissive.setHex(color);
      writes++;
    }
  }
  return writes;
}
