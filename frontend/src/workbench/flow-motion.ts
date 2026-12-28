import * as T from 'three';
import type { Observation, Plant, Trace } from '../lib/contract.types';
import { liveValue, snapshotValue } from './model';

// Authored correspondences. Endpoints and units are checked against the graph.
// A site must map the canonical tag to the equivalent physical measurement.
const bindings: Record<string, [string,string,string,string]> = {
  S06:['CR1','SC1','CR1.product','t/h'], S08:['CR2','SC1','CR2.product','t/h'],
  S14:['CY1','BAL','CY1.recycle','t/h'], S16:['FL1','FL2','FL1.concentrate','t/h'],
  S19:['FL2','CTH','FL2.concentrate','t/h'], S20:['CTH','FIL','CTH.underflow','t/h'],
  S22:['FL1','TTH','FL1.tailings','t/h'], S23:['FL2','TTH','FL2.tailings','t/h'],
  S24:['TTH','TSF','TTH.underflow','t/h'], S28:['PU2','PWT','PU2.flow','m3/h'],
  S29:['MWT','PWT','MWT.flow','m3/h'], S40:['EW1','CAT','CAT.production','t/h'],
};

/** Bounded visual speed, relative to the authored rate. Zero and unknown never move. */
export function flowSpeeds(plant: Plant, trace: Trace|null, step: number, method: string, live: Observation[]|null, now: number) {
  const observed = new Map(live?.map(r=>[r.tag_id,r]));
  const channels = new Map(trace?.channels.map((c,i)=>[c.id,i]));
  return plant.streams.map(stream=>{
    const b=bindings[stream.id];
    const tag=b && b[0]===stream.source && b[1]===stream.target && b[3]===stream.unit
      && plant.tags.some(t=>t.tag_id===b[2] && t.unit===b[3] && (t.asset_id===stream.source || t.asset_id===stream.target)) ? b[2] : null;
    let rate: number|null;
    if (live!==null) {
      const row=tag ? observed.get(tag) : undefined;
      rate=row ? liveValue(row,now,plant) : null;
    } else {
      const index=tag ? channels.get(tag) : undefined;
      rate=index!==undefined && trace ? snapshotValue(trace,step,method,index) : stream.nominal;
    }
    if (rate===null || !Number.isFinite(rate) || rate<=0) return 0;
    return Math.max(.25,Math.min(3,rate/(stream.nominal>0?stream.nominal:1)));
  });
}

/** Shared by individual and instanced markers so their motion agrees. */
export function flowPoint(marker: T.Object3D, index: number, time: number, playing: boolean, point: T.Vector3): boolean {
  const data=marker.userData, speed=data.speed as number|undefined;
  if (!playing || data.available===false || !Number.isFinite(speed) || !speed || speed<=0 || !data.curve) {
    delete data.lastFlowTime;
    return false;
  }
  const phase=typeof data.flowPhase==='number' ? data.flowPhase : (index*.13)%1;
  const dt=typeof data.lastFlowTime==='number' ? Math.max(0,Math.min(100,time-data.lastFlowTime)) : 0;
  data.flowPhase=(phase+dt*.00012*speed)%1; data.lastFlowTime=time;
  (data.curve as T.QuadraticBezierCurve3).getPoint(data.flowPhase,point);
  return true;
}
