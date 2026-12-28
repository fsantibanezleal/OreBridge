import * as T from 'three';
import type { Observation, Plant, Trace } from '../lib/contract.types';
import { snapshotValue } from './model';
import { streamObservation, streamTag } from './stream-evidence';

/** Bounded visual speed, relative to the authored rate. Zero and unknown never move. */
export function flowSpeeds(plant: Plant, trace: Trace|null, step: number, method: string, live: Observation[]|null, now: number) {
  const channels = new Map(trace?.channels.map((c,i)=>[c.id,i]));
  return plant.streams.map(stream=>{
    const tag=streamTag(stream,plant);
    let rate: number|null;
    if (live!==null) {
      rate=streamObservation(stream,plant,live,now)?.value ?? null;
    } else {
      const index=tag ? channels.get(tag) : undefined;
      rate=index!==undefined && trace ? snapshotValue(trace,step,method,index) : stream.nominal;
    }
    if (rate===null || !Number.isFinite(rate) || rate<=0) return 0;
    return Math.max(.25,Math.min(3,rate/((stream.nominal ?? 0)>0?stream.nominal!:1)));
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
