import * as T from 'three';

/** Resolve mapped subtrees before changing the active scene. */
export function prepareSceneAssets(root: T.Object3D, scene: T.Object3D, expected: ReadonlySet<string>): Map<string,T.Object3D> {
  root.updateWorldMatrix(true,false); scene.updateWorldMatrix(true,true);
  const inverse=new T.Matrix4().copy(root.matrixWorld).invert();
  const found=new Map<string,T.Object3D>();
  scene.traverse(object=>{
    const id=object.userData.assetId;
    if (id===undefined) return;
    if (typeof id!=='string' || !expected.has(id) || found.has(id)) throw new Error('Invalid imported asset identity');
    for (let parent=object.parent; parent; parent=parent.parent) {
      if (parent.userData.assetId!==undefined) throw new Error('Nested imported asset identities');
      if (parent===scene) break;
    }
    let meshes=0;
    object.traverse(child=>{if(child instanceof T.Mesh && child.geometry.getAttribute('position')?.count>0)meshes++;});
    const box=new T.Box3().setFromObject(object,true);
    const coords=[...box.min.toArray(),...box.max.toArray()];
    if (!meshes || box.isEmpty() || coords.some(v=>!Number.isFinite(v)||Math.abs(v)>100000)) {
      throw new Error('Imported asset requires finite bounded mesh geometry');
    }
    const copy=object.clone(true); copy.userData.orebridgeImported=true;
    // Preserve the complete parent transform, including nonuniform scaling.
    copy.matrix.multiplyMatrices(inverse,object.matrixWorld); copy.matrixAutoUpdate=false;
    copy.matrix.decompose(copy.position,copy.quaternion,copy.scale); copy.matrixWorldNeedsUpdate=true;
    found.set(id,copy);
  });
  if (found.size!==expected.size || !found.size) throw new Error('Imported scene does not contain every declared asset');
  return found;
}

/** Imported meshes may have an offset origin. Connect at their physical footprint. */
export function sceneStreamAnchor(object:T.Object3D):T.Vector3 {
  if (!object.userData.orebridgeImported) return object.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,2,0));
  const box=new T.Box3().setFromObject(object,true), center=box.getCenter(new T.Vector3());
  center.y=box.min.y+Math.min(2,(box.max.y-box.min.y)/2);
  return center;
}

function resources(root: T.Object3D) {
  const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>(), textures=new Set<T.Texture>();
  root.traverse(object=>{
    if (!(object instanceof T.Mesh)) return;
    geometries.add(object.geometry);
    for(const material of Array.isArray(object.material)?object.material:[object.material]) {
      materials.add(material);
      for(const value of Object.values(material)) if(value instanceof T.Texture)textures.add(value);
    }
  });
  return {geometries,materials,textures};
}

/** Replace only mapped direct children and release resources not shared by retained assets. */
export function replaceSceneAssets(root:T.Object3D, replacements:ReadonlyMap<string,T.Object3D>) {
  const current=new Map(root.children.map(child=>[String(child.userData.assetId),child]));
  for(const [id,object] of replacements) if(!current.has(id) || object.userData.assetId!==id || object===root) {
    throw new Error('Asset is absent from the active scene or has a mismatched identity');
  }
  const removed:T.Object3D[]=[];
  for(const [id,object] of replacements) {
    const old=current.get(id)!; root.remove(old); removed.push(old); root.add(object);
  }
  const retained=resources(root), detached=new T.Group();
  for(const object of removed)detached.add(object);
  const unused=resources(detached);
  for(const geometry of unused.geometries)if(!retained.geometries.has(geometry))geometry.dispose();
  for(const material of unused.materials)if(!retained.materials.has(material))material.dispose();
  for(const texture of unused.textures)if(!retained.textures.has(texture))texture.dispose();
  return new Map(root.children.map(child=>[String(child.userData.assetId),child]));
}
