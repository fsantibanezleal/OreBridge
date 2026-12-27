import * as T from 'three';

/** Render the same flow markers with two shared sphere batches. */
export function createFlowInstances(capacity: number) {
  const geometry = new T.SphereGeometry(.14, 8, 6);
  const materials = [new T.MeshBasicMaterial({color:0xffdf9c}), new T.MeshBasicMaterial({color:0x8ddafa})];
  const meshes = materials.map(material => {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  });
  const group = new T.Group(); group.add(...meshes);
  const point = new T.Vector3(), matrix = new T.Matrix4();
  return {
    group,
    update(markers: readonly T.Object3D[], time: number, playing: boolean) {
      const counts = [0, 0];
      if (playing) markers.forEach((marker, i) => {
        if (marker.userData.available === false) return;
        const curve = marker.userData.curve as T.QuadraticBezierCurve3;
        if (!curve) return;
        curve.getPoint((time * .00012 + i * .13) % 1, point);
        const kind = marker.userData.water ? 1 : 0;
        meshes[kind].setMatrixAt(counts[kind]++, matrix.makeTranslation(point.x, point.y, point.z));
      });
      meshes.forEach((mesh, i) => {
        mesh.count = counts[i]; mesh.visible = counts[i] > 0; mesh.instanceMatrix.needsUpdate = true;
      });
    },
    dispose() {
      meshes.forEach(mesh => mesh.dispose()); geometry.dispose(); materials.forEach(material => material.dispose());
    },
  };
}
