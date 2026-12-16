import type { Asset } from '../lib/contract.types';
import { placeDiagramLabel, type DiagramRect } from './diagram-layout';

/** Convex envelope of displayed footprints, used only as a reference area extent. */
export function spatialEnvelope(boxes: readonly DiagramRect[]) {
  const points = boxes.flatMap(b => [
    { x: b.x - 8, y: b.y - 8 }, { x: b.x + b.width + 8, y: b.y - 8 },
    { x: b.x + b.width + 8, y: b.y + b.height + 8 }, { x: b.x - 8, y: b.y + b.height + 8 },
  ]).sort((a, b) => a.x - b.x || a.y - b.y);
  if (!points.length) return '';
  const cross = (a: typeof points[number], b: typeof a, c: typeof a) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const half = (items: typeof points) => {
    const hull: typeof points = [];
    for (const p of items) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  return [...half(points), ...half([...points].reverse())].map(p => `${p.x},${p.y}`).join(' ');
}

/** Display dimensions for reference footprints, in SVG units. */
export function spatialFootprintSize(asset: Asset, overview = false) {
  return {
    width: overview ? Math.max(32, Math.min(190, asset.size[0] * 3.6)) : Math.max(90, Math.min(260, asset.size[0] * 8)),
    height: overview ? Math.max(28, Math.min(144, asset.size[2] * 3.6)) : Math.max(64, Math.min(180, asset.size[2] * 8)),
  };
}

/** Project authored x/z coordinates into the area drawing, preserving aspect ratio.
 * Small footprints are enlarged for legibility and moved minimally to clear labels.
 */
export function spatialPositions(assets: readonly Asset[], sizeFor: (asset: Asset) => { width: number; height: number }, overview = false) {
  const result = new Map<string, { x: number; y: number }>();
  if (!assets.length) return result;
  const minX = Math.min(...assets.map(a => a.position[0] - a.size[0] / 2));
  const maxX = Math.max(...assets.map(a => a.position[0] + a.size[0] / 2));
  const minZ = Math.min(...assets.map(a => a.position[2] - a.size[2] / 2));
  const maxZ = Math.max(...assets.map(a => a.position[2] + a.size[2] / 2));
  const scale = Math.min((overview ? 1250 : 860) / Math.max(1, maxX - minX), (overview ? 530 : 420) / Math.max(1, maxZ - minZ), overview ? 5 : 12);
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const occupied: DiagramRect[] = [];
  for (const asset of [...assets].sort((a, b) => b.size[0] * b.size[2] - a.size[0] * a.size[2] || a.id.localeCompare(b.id))) {
    const size = sizeFor(asset);
    const labelHeight = overview ? 30 : 52;
    const width = Math.max(size.width, overview ? 86 : 150), height = size.height + labelHeight;
    const anchor = { x: 740 + (asset.position[0] - cx) * scale,
      y: 390 + (asset.position[2] - cz) * scale + labelHeight / 2 };
    const p = placeDiagramLabel(anchor, occupied, [], { width, height },
      overview ? { left: 50, top: 105, right: 1430, bottom: 725 } : { left: 245, top: 145, right: 1235, bottom: 710 });
    occupied.push({ x: p.x - width / 2, y: p.y - height / 2, width, height });
    result.set(asset.id, { x: p.x, y: p.y - labelHeight / 2 });
  }
  return result;
}
