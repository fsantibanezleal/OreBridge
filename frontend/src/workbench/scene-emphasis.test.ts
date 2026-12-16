import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { collectSceneEmphasis, updateSceneEmphasis } from './scene-emphasis';

describe('scene material emphasis', () => {
  it('isolates shared materials and avoids redundant writes', () => {
    const shared = new T.MeshStandardMaterial();
    const a = new T.Group(), b = new T.Group();
    const first = new T.Mesh(new T.BoxGeometry(), shared);
    const second = new T.Mesh(new T.BoxGeometry(), shared);
    a.add(first); b.add(second);
    const cache = collectSceneEmphasis(new Map([['a', a], ['b', b]]));
    expect(first.material).not.toBe(second.material);
    expect(updateSceneEmphasis(cache, 'a', new Set())).toBe(2);
    expect(first.material.emissive.getHex()).toBe(0x244b45);
    expect(second.material.emissive.getHex()).toBe(0);
    expect(updateSceneEmphasis(cache, 'a', new Set())).toBe(0);
    expect(updateSceneEmphasis(cache, 'b', new Set(['a']))).toBe(2);
    expect(first.material.emissive.getHex()).toBe(0x143a30);
    expect(second.material.emissive.getHex()).toBe(0x244b45);
  });

  it('does not recolor nested assets through their parent', () => {
    const a = new T.Group(), b = new T.Group();
    a.userData.assetId = 'a'; b.userData.assetId = 'b';
    const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
    b.add(mesh); a.add(b);
    const cache = collectSceneEmphasis(new Map([['a', a], ['b', b]]));
    expect(cache.get('a')?.materials.size).toBe(0);
    expect(cache.get('b')?.materials.size).toBe(1);
  });
});
