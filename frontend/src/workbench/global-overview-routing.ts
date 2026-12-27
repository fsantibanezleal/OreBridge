import { labelRect, placeDiagramLabel, routeOrthogonalPath, type DiagramPoint, type DiagramRect } from './diagram-layout';
import type { AreaId } from './areas';

type Positions = Record<AreaId, DiagramPoint>;
type Connection = { source: AreaId; target: AreaId };
export type OverviewRoute = { points: DiagramPoint[]; label: DiagramPoint };

const bounds = { x: 0, y: 0, width: 1500, height: 950 };
export const overviewAreaRect = (p: DiagramPoint): DiagramRect => ({ x:p.x-114, y:p.y-78, width:228, height:164 });

/** Route reference transfers outside the selectable area footprints. */
export function routeGlobalOverview(positions: Positions, connections: readonly Connection[]): OverviewRoute[] {
  const rects = Object.fromEntries(Object.entries(positions).map(([id,p])=>[id,overviewAreaRect(p)])) as Record<AreaId,DiagramRect>;
  const obstacles = Object.values(rects);
  const paths: DiagramPoint[][] = [];
  for (const connection of connections) {
    const route = routeOrthogonalPath(rects[connection.source], rects[connection.target], obstacles, bounds, paths, true);
    if (!route) throw new Error('Global overview route cannot be placed');
    paths.push(route.points);
  }
  // Labels must avoid both area footprints and all transfer strokes.
  const strokes: DiagramRect[] = paths.flatMap(points=>points.slice(1).map((b,i)=>{
    const a=points[i];
    return { x:Math.min(a.x,b.x)-5, y:Math.min(a.y,b.y)-5,
      width:Math.abs(a.x-b.x)+10, height:Math.abs(a.y-b.y)+10 };
  }));
  const used: DiagramRect[] = [];
  const size = { width:142, height:40 };
  return paths.map(points=>{
    const segments=points.slice(1).map((b,i)=>{
      const a=points[i];
      return { length:Math.abs(a.x-b.x)+Math.abs(a.y-b.y),
        horizontal:a.y===b.y, x:(a.x+b.x)/2, y:(a.y+b.y)/2 };
    }).sort((a,b)=>(b.length+(b.horizontal?60:0))-(a.length+(a.horizontal?60:0)));
    const s=segments[0];
    const anchor={x:s.x+(s.horizontal?0:65),y:s.y-(s.horizontal?24:0)};
    const label=placeDiagramLabel(anchor,[...obstacles,...strokes],used,size,
      {left:8,top:8,right:1492,bottom:942});
    used.push(labelRect(label,size));
    return {points,label};
  });
}
