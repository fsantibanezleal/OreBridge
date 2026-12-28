import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createStreamBatches } from './stream-batches';
import { createFlowInstances } from './flow-instances';

function edge(source: string, target: string, x: number, water = false) {
  const curve = new T.QuadraticBezierCurve3(new T.Vector3(x,2,0),new T.Vector3(x+2,5,0),new T.Vector3(x+4,2,0));
  const mesh = new T.Mesh(new T.TubeGeometry(curve,18,.4,5,false),new T.MeshStandardMaterial());
  mesh.userData = {stream:{source,target},water};
  return mesh;
}
describe('stream rendering batches', () => {
  it('retains visibility, material and selected opacity per stream', () => {
    const a=edge('A','B',0), b=edge('C','D',10), c=edge('E','F',20,true);
    c.visible=false;
    const batch=createStreamBatches(); batch.select('A'); batch.rebuild([a,b,c]);
    expect(batch.group.children).toHaveLength(1);
    const geometry=(batch.group.children[0] as T.Mesh).geometry;
    const color=geometry.getAttribute('color');
    expect(color.getW(0)).toBeCloseTo(.95);
    expect(color.getW(a.geometry.getAttribute('position').count)).toBeCloseTo(.35);
    batch.select('D');
    expect(color.getW(0)).toBeCloseTo(.35);
    expect(color.getW(a.geometry.getAttribute('position').count)).toBeCloseTo(.95);
    c.visible=true; batch.rebuild([a,b,c]);
    expect(batch.group.children).toHaveLength(2);
    batch.dispose();
  });
  it('moves only available flow markers and clears stopped animation', () => {
    const a=new T.Object3D(), b=new T.Object3D();
    a.userData={speed:1,curve:new T.QuadraticBezierCurve3(new T.Vector3(),new T.Vector3(1,0,0),new T.Vector3(2,0,0))};
    b.userData={...a.userData,water:true,available:false};
    const flow=createFlowInstances(2); flow.update([a,b],100,true);
    expect((flow.group.children[0] as T.InstancedMesh).count).toBe(1);
    expect((flow.group.children[1] as T.InstancedMesh).count).toBe(0);
    flow.update([a,b],100,false);
    expect((flow.group.children[0] as T.InstancedMesh).count).toBe(0);
    flow.dispose();
  });
});
