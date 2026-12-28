import type { Asset } from '../lib/contract.types';
import type { DiagramPoint, DiagramRect } from './diagram-layout';

export interface MetricFootprint { asset: Asset; rect: DiagramRect; center: DiagramPoint; label: DiagramPoint | null }

const overlaps = (a: DiagramRect, b: DiagramRect, gap = 4) =>
  a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

/** Project operator coordinates onto the x/z plane at one uniform scale.
 * Equipment never moves to accommodate labels. Labels may be omitted when
 * the drawing is crowded, with the complete asset list available separately.
 */
export function metricSiteLayout(assets: readonly Asset[], width = 1200, height = 650) {
  if (!assets.length) return { footprints: [] as MetricFootprint[], scale: 1, project: (_x: number, _z: number) => ({ x: width / 2, y: height / 2 }) };
  const left = Math.min(...assets.map(a => a.position[0] - a.size[0] / 2));
  const right = Math.max(...assets.map(a => a.position[0] + a.size[0] / 2));
  const top = Math.min(...assets.map(a => a.position[2] - a.size[2] / 2));
  const bottom = Math.max(...assets.map(a => a.position[2] + a.size[2] / 2));
  const scale = Math.min((width - 100) / Math.max(right - left, 1e-9), (height - 100) / Math.max(bottom - top, 1e-9));
  const project = (x: number, z: number) => ({ x: width / 2 + (x - (left + right) / 2) * scale, y: height / 2 + (z - (top + bottom) / 2) * scale });
  const footprints: MetricFootprint[] = assets.map(asset => {
    const center = project(asset.position[0], asset.position[2]);
    const w = asset.size[0] * scale, h = asset.size[2] * scale;
    return { asset, center, rect: { x: center.x - w / 2, y: center.y - h / 2, width: w, height: h }, label: null };
  });
  const occupied = footprints.map(f => f.rect);
  for (const f of [...footprints].sort((a, b) => a.asset.id.localeCompare(b.asset.id))) {
    const w = Math.max(48, f.asset.id.length * 9 + 16), h = 24;
    const offsets = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    search: for (let radius = 1; radius <= 12; radius++) for (const [dx, dy] of offsets) {
      const x = f.center.x + dx * (f.rect.width / 2 + w / 2 + 8 + (radius - 1) * 18);
      const y = f.center.y + dy * (f.rect.height / 2 + h / 2 + 8 + (radius - 1) * 18);
      const rect = { x: x - w / 2, y: y - h / 2, width: w, height: h };
      if (rect.x < 0 || rect.y < 0 || rect.x + w > width || rect.y + h > height || occupied.some(o => overlaps(rect, o))) continue;
      f.label = { x, y }; occupied.push(rect); break search;
    }
  }
  return { footprints, scale, project };
}
