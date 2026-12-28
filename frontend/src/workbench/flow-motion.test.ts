import { describe, expect, it } from 'vitest';
import * as T from 'three';
import type { Observation, Plant, Trace } from '../lib/contract.types';
import { flowPoint, flowSpeeds } from './flow-motion';

const plant={streams:[
  {id:'S16',source:'FL1',target:'FL2',unit:'t/h',nominal:20},
  {id:'S23',source:'FL2',target:'TTH',unit:'t/h',nominal:0},
  {id:'S31',source:'PWT',target:'FL1',unit:'m3/h',nominal:150},
],tags:[{tag_id:'FL1.concentrate',asset_id:'FL1',unit:'t/h',minimum:0},
  {tag_id:'FL2.tailings',asset_id:'FL2',unit:'t/h',minimum:0}]} as unknown as Plant;
const now=Date.now(), stamp=new Date(now).toISOString();
const observation=(value:number):Observation=>({tag_id:'FL1.concentrate',asset_id:'FL1',unit:'t/h',value,
  quality:'good',source_time:stamp,server_time:stamp,receipt_time:stamp,freshness_basis:'source',sequence:1} as Observation);

describe('flow motion evidence',()=>{
  it('suppresses zero authored rates and never substitutes nominal values for missing live measurements',()=>{
    expect(flowSpeeds(plant,null,0,'threshold',null,now)).toEqual([1,0,1]);
    expect(flowSpeeds(plant,null,0,'threshold',[observation(40)],now)).toEqual([2,0,0]);
    expect(flowSpeeds(plant,null,0,'threshold',[observation(0)],now)).toEqual([0,0,0]);
    expect(flowSpeeds(plant,null,0,'threshold',[observation(40)],now+16000)).toEqual([0,0,0]);
    expect(flowSpeeds(plant,null,0,'threshold',[{...observation(40),unit:'m3/h'}],now)).toEqual([0,0,0]);
    const changed={...plant,streams:plant.streams.map(s=>s.id==='S16'?{...s,target:'TTH'}:s)};
    expect(flowSpeeds(changed,null,0,'threshold',[observation(40)],now)).toEqual([0,0,0]);
  });
  it('does not replace an invalid bound replay channel with its nominal rate',()=>{
    const trace={channels:[{id:'FL1.concentrate'}],time_s:[0],evidence_lag_s:{threshold:[0]},
      valid:[[false]],observed:[[20]]} as unknown as Trace;
    expect(flowSpeeds(plant,trace,0,'threshold',null,now)).toEqual([0,0,1]);
  });
  it('integrates bounded motion and resets timing when stopped or unavailable',()=>{
    const marker=new T.Object3D(), point=new T.Vector3();
    marker.userData={speed:2,curve:new T.QuadraticBezierCurve3(new T.Vector3(),new T.Vector3(5,0,0),new T.Vector3(10,0,0))};
    expect(flowPoint(marker,0,100,true,point)).toBe(true);
    flowPoint(marker,0,200,true,point); const x=point.x;
    expect(x).toBeGreaterThan(0);
    expect(flowPoint(marker,0,300,false,point)).toBe(false);
    flowPoint(marker,0,10000,true,point); expect(point.x).toBeCloseTo(x);
    marker.userData.speed=0; expect(flowPoint(marker,0,10100,true,point)).toBe(false);
  });
});
