import { describe, expect, it } from 'vitest';
import graph from '../../../data/derived/plant.json';
import { PLANT_AREAS, type AreaId } from './areas';
import { overviewAreaRect, routeGlobalOverview } from './global-overview-routing';
import type { DiagramPoint, DiagramRect } from './diagram-layout';

const positions:Record<AreaId,DiagramPoint>={
  'mine-extraction':{x:250,y:110}, 'crushing-stockpiling':{x:750,y:110}, grinding:{x:1250,y:110},
  flotation:{x:1250,y:465}, 'thickening-filtration':{x:750,y:465}, 'leach-sx-ew':{x:250,y:465},
  'water-balance':{x:250,y:820}, tailings:{x:750,y:820}, utilities:{x:1250,y:820},
};
const intersects=(a:DiagramRect,b:DiagramRect)=>a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y;
function segmentHits(a:DiagramPoint,b:DiagramPoint,r:DiagramRect) {
  if(a.x===b.x) return a.x>r.x && a.x<r.x+r.width && Math.max(a.y,b.y)>r.y && Math.min(a.y,b.y)<r.y+r.height;
  return a.y>r.y && a.y<r.y+r.height && Math.max(a.x,b.x)>r.x && Math.min(a.x,b.x)<r.x+r.width;
}
describe('global overview routing',()=>{
  it('adversarial: keeps all reference transfers and labels outside area content',()=>{
    const area=(asset:string)=>PLANT_AREAS.find(a=>a.assetIds.includes(asset))?.id;
    const unique=new Map<string,{source:AreaId;target:AreaId}>();
    for(const s of graph.streams){
      const source=area(s.source),target=area(s.target);
      if(source&&target&&source!==target) unique.set(`${source}|${target}|${s.material}|${s.unit}`,{source,target});
    }
    const routes=routeGlobalOverview(positions,[...unique.values()]);
    const areas=Object.values(positions).map(overviewAreaRect);
    const labels:DiagramRect[]=[];
    for(const route of routes){
      for(let i=1;i<route.points.length;i++){
        const a=route.points[i-1],b=route.points[i];
        expect(a.x===b.x||a.y===b.y).toBe(true);
        expect(areas.some(r=>segmentHits(a,b,r))).toBe(false);
      }
      const box={x:route.label.x-71,y:route.label.y-20,width:142,height:40};
      expect(box.x>=0&&box.y>=0&&box.x+box.width<=1500&&box.y+box.height<=950).toBe(true);
      expect([...areas,...labels].some(r=>intersects(box,r))).toBe(false);
      expect(routes.some(other=>other.points.slice(1).some((b,i)=>{
        const a=other.points[i], stroke={x:Math.min(a.x,b.x)-4,y:Math.min(a.y,b.y)-4,
          width:Math.abs(a.x-b.x)+8,height:Math.abs(a.y-b.y)+8};
        return intersects(box,stroke);
      }))).toBe(false);
      labels.push(box);
    }
  });
});
