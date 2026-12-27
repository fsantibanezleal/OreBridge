import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createSceneInstances } from './scene-instances';
import { collectSceneEmphasis } from './scene-emphasis';

describe('scene instances', () => {
  it('preserves transforms, selection, picking and scoped visibility', () => {
    const root = new T.Group(), geometry = new T.BoxGeometry(), material = new T.MeshStandardMaterial();
    for (const [id, x] of [['A', -3], ['B', 3]] as const) {
      const asset = new T.Group(); asset.userData.assetId = id; asset.position.x = x;
      asset.add(new T.Mesh(geometry, material)); root.add(asset);
    }
    const instances = createSceneInstances(root);
    expect(instances.group.children).toHaveLength(1);
    const mesh = instances.group.children[0] as T.InstancedMesh;
    instances.group.updateMatrixWorld(true);
    const ray = new T.Raycaster(new T.Vector3(3, 0, 5), new T.Vector3(0, 0, -1));
    const hit = ray.intersectObject(mesh)[0];
    expect(instances.assetAt(hit.object, hit.instanceId)).toBe('B');
    expect(collectSceneEmphasis(new Map(root.children.map(a => [a.userData.assetId, a]))).get('A')?.materials.size).toBe(0);
    instances.emphasis('B', new Set(['A']));
    const attr = mesh.geometry.getAttribute('instanceEmissive');
    expect(attr.getX(1)).toBeCloseTo(new T.Color(0x244b45).r);
    root.children[0].visible = false; instances.refresh();
    expect(mesh.count).toBe(1);
    expect(instances.assetAt(mesh, 0)).toBe('B');
    root.children[1].visible = false; instances.refresh();
    expect(mesh.count).toBe(0);
    instances.dispose();
    expect(root.children[0].children[0].layers.mask).toBe(1);
  });

  it('leaves transparent and unique meshes in their original groups', () => {
    const root = new T.Group(), asset = new T.Group();
    asset.userData.assetId = 'A';
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({transparent:true}));
    asset.add(mesh); root.add(asset);
    const instances = createSceneInstances(root);
    expect(instances.group.children).toHaveLength(0);
    expect(mesh.layers.mask).toBe(1);
    instances.dispose();
  });
});
