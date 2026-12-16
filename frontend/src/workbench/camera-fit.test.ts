import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { areaViewDirection, fitEquipmentDistance, fitPerspectiveDistance } from './camera-fit';

const bounds = new T.Box3(new T.Vector3(-38, -2, -14), new T.Vector3(52, 21, 27));

describe('perspective scene framing', () => {
  it.each([
    ['desktop landscape', 2.2, new T.Vector3(.72, .56, .72)],
    ['portrait stage', .72, new T.Vector3(.72, .56, .72)],
    ['top view', 2.2, new T.Vector3(0, 1, .001)],
  ])('%s keeps all equipment inside the viewport', (_name, aspect, direction) => {
    const camera = new T.PerspectiveCamera(38, aspect, .1, 2400);
    const center = bounds.getCenter(new T.Vector3());
    const view = direction.normalize();
    const distance = fitPerspectiveDistance(bounds, camera, view, 1.1);
    camera.position.copy(center).addScaledVector(view, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);

    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const projected = new T.Vector3(x, y, z).project(camera);
          expect(Math.abs(projected.x)).toBeLessThan(1);
          expect(Math.abs(projected.y)).toBeLessThan(1);
          expect(projected.z).toBeGreaterThan(-1);
          expect(projected.z).toBeLessThan(1);
        }
      }
    }
  });

  it('returns a safe baseline for empty scopes', () => {
    expect(fitPerspectiveDistance(new T.Box3(), new T.PerspectiveCamera(), new T.Vector3(1, 1, 1))).toBe(18);
  });

  it.each([.7, 1.8, 2.4])('fits separated equipment at aspect %s without moving the camera', aspect => {
    const boxes = [
      new T.Box3(new T.Vector3(-100, 0, -8), new T.Vector3(-80, 12, 8)),
      new T.Box3(new T.Vector3(65, 0, 15), new T.Vector3(95, 8, 30)),
    ];
    const union = boxes.reduce((a, b) => a.union(b), new T.Box3());
    for (const direction of [areaViewDirection(union), new T.Vector3(0, 1, .001).normalize()]) {
      const camera = new T.PerspectiveCamera(38, aspect, .1, 2400);
      const original = camera.position.clone();
      const distance = fitEquipmentDistance(boxes, camera, direction);
      expect(camera.position.equals(original)).toBe(true);
      const center = union.getCenter(new T.Vector3());
      camera.position.copy(center).addScaledVector(direction, distance);
      camera.lookAt(center); camera.updateMatrixWorld(true);
      for (const box of boxes) for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
          const point = new T.Vector3(x, y, z).project(camera);
          expect(Math.abs(point.x)).toBeLessThan(1);
          expect(Math.abs(point.y)).toBeLessThan(1);
        }
      }
    }
  });

  it('orients long areas across the screen', () => {
    const x = areaViewDirection(new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(100, 10, 20)));
    const z = areaViewDirection(new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(20, 10, 100)));
    expect(x.z).toBeGreaterThan(x.x);
    expect(z.x).toBeGreaterThan(z.z);
  });
});
