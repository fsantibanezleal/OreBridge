import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { batchAssetMeshes } from './scene-batching';

describe('static equipment batching', () => {
  it('preserves transformed bounds, triangles, material and asset identity', () => {
    const asset=new T.Group(); asset.userData.assetId='A';
    const material=new T.MeshStandardMaterial();
    for(const x of [-3,3]){
      const mesh=new T.Mesh(new T.BoxGeometry(1,2,3),material);
      mesh.position.set(x,2,1); mesh.rotation.y=.3; mesh.castShadow=true; asset.add(mesh);
    }
    asset.updateMatrixWorld(true);
    const before=new T.Box3().setFromObject(asset);
    const ray=new T.Raycaster(new T.Vector3(-3,2,10),new T.Vector3(0,0,-1));
    const hitBefore=ray.intersectObject(asset,true)[0].distance;
    expect(batchAssetMeshes(asset)).toEqual({before:2,after:1});
    asset.updateMatrixWorld(true);
    const after=new T.Box3().setFromObject(asset);
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-5);
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-5);
    expect(ray.intersectObject(asset,true)[0].distance).toBeCloseTo(hitBefore,5);
    expect((asset.children[0] as T.Mesh).material).toBe(material);
    expect(asset.userData.assetId).toBe('A');
  });

  it('keeps incompatible, mirrored and named meshes separate', () => {
    const asset=new T.Group(), material=new T.MeshStandardMaterial();
    const a=new T.Mesh(new T.BoxGeometry(),material), b=new T.Mesh(new T.BoxGeometry(),material);
    b.scale.x=-1; const c=new T.Mesh(new T.BoxGeometry(),material); c.name='external-id';
    const d=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
    asset.add(a,b,c,d);
    expect(batchAssetMeshes(asset)).toEqual({before:4,after:4});
  });
});
