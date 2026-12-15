import * as T from 'three';

/** Return the nearest camera distance that keeps every bounds corner inside the perspective frustum. */
export function fitPerspectiveDistance(
  bounds: T.Box3,
  camera: T.PerspectiveCamera,
  direction: T.Vector3,
  padding = 1.1,
): number {
  if (bounds.isEmpty()) return 18;

  const center = bounds.getCenter(new T.Vector3());
  const view = direction.clone().normalize();
  camera.position.copy(center).add(view);
  camera.lookAt(center);

  const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const tanVertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const tanHorizontal = tanVertical * camera.aspect;
  let required = 0;

  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const offset = new T.Vector3(x, y, z).sub(center);
        const towardCamera = offset.dot(view);
        const horizontal = Math.abs(offset.dot(right));
        const vertical = Math.abs(offset.dot(up));
        required = Math.max(
          required,
          towardCamera + horizontal / tanHorizontal,
          towardCamera + vertical / tanVertical,
        );
      }
    }
  }

  return Math.max(18, required * padding);
}
