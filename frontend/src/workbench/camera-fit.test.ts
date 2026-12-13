import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { fitPerspectiveDistance } from './camera-fit';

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
});
