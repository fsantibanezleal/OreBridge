import { describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { prepareSceneAssets, replaceSceneAssets, sceneStreamAnchor } from './scene-import';

function asset(id:string, geometry=new T.BoxGeometry(2,4,6), material=new T.MeshStandardMaterial()) {
  const group=new T.Group();group.userData.assetId=id;group.add(new T.Mesh(geometry,material));return group;
}

describe('partial scene imports',()=>{
  it('adversarial: preserves parent transforms, unmapped assets and shared resources',()=>{
    const root=new T.Group(), geometry=new T.BoxGeometry(), material=new T.MeshStandardMaterial();
    const a=asset('A',geometry,material), b=asset('B',geometry,material);root.add(a,b);
    const disposeGeometry=vi.spyOn(geometry,'dispose'), disposeMaterial=vi.spyOn(material,'dispose');
    const scene=new T.Scene(), parent=new T.Group(), imported=asset('A');
    parent.position.set(20,3,30);parent.scale.set(2,1,3);imported.position.set(2,0,1);
    scene.add(parent);parent.add(imported);
    const prepared=prepareSceneAssets(root,scene,new Set(['A']));
    const assets=replaceSceneAssets(root,prepared);
    expect(assets.get('B')).toBe(b);expect(root.children).toHaveLength(2);
    expect(assets.get('A')!.getWorldPosition(new T.Vector3()).toArray()).toEqual([24,3,33]);
    expect(sceneStreamAnchor(assets.get('A')!).toArray()).toEqual([24,3,33]);
    expect(disposeGeometry).not.toHaveBeenCalled();expect(disposeMaterial).not.toHaveBeenCalled();
    replaceSceneAssets(root,new Map([['B',asset('B')]]));
    expect(disposeGeometry).toHaveBeenCalledOnce();expect(disposeMaterial).toHaveBeenCalledOnce();
  });
  it('rejects missing, nested, empty and mismatched identities without changing the plant',()=>{
    const root=new T.Group(), original=asset('A');root.add(original);
    const scene=new T.Scene();scene.add(asset('A'));
    expect(()=>prepareSceneAssets(root,scene,new Set(['A','B']))).toThrow();
    const nested=asset('A');nested.add(asset('B'));scene.clear();scene.add(nested);
    expect(()=>prepareSceneAssets(root,scene,new Set(['A','B']))).toThrow('Nested');
    const empty=new T.Group();empty.userData.assetId='A';scene.clear();scene.add(empty);
    expect(()=>prepareSceneAssets(root,scene,new Set(['A']))).toThrow('mesh');
    expect(()=>replaceSceneAssets(root,new Map([['A',asset('B')]]))).toThrow();
    expect(root.children).toEqual([original]);
  });
});
