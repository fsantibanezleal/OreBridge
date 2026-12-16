import * as T from 'three';

/** Return the nearest camera distance that keeps every bounds corner inside the perspective frustum. */
export function fitPerspectiveDistance(
  bounds: T.Box3,
  camera: T.PerspectiveCamera,
  direction: T.Vector3,
  padding = 1.1,
): number {
  return fitEquipmentDistance([bounds], camera, direction, padding);
}

/** Fit the occupied equipment boxes without projecting empty corners of their union. */
export function fitEquipmentDistance(
  boxes: T.Box3[], camera: T.PerspectiveCamera, direction: T.Vector3, padding = 1.1,
): number {
  const occupied = boxes.filter(box => !box.isEmpty());
  if (!occupied.length) return 18;
  const bounds = new T.Box3();
  for (const box of occupied) bounds.union(box);

  const center = bounds.getCenter(new T.Vector3());
  const view = direction.clone().normalize();
  const orientation = camera.clone();
  orientation.position.copy(center).add(view);
  orientation.lookAt(center);

  const right = new T.Vector3(1, 0, 0).applyQuaternion(orientation.quaternion);
  const up = new T.Vector3(0, 1, 0).applyQuaternion(orientation.quaternion);
  const tanVertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const tanHorizontal = tanVertical * camera.aspect;
  let required = 0;

  for (const box of occupied) for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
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

/** Keep a long circuit across the screen while retaining an oblique view. */
export function areaViewDirection(bounds: T.Box3): T.Vector3 {
  const size = bounds.getSize(new T.Vector3());
  if (size.x > size.z * 1.6) return new T.Vector3(.28, .72, 1).normalize();
  if (size.z > size.x * 1.6) return new T.Vector3(1, .72, .28).normalize();
  return new T.Vector3(.72, .56, .72).normalize();
}
