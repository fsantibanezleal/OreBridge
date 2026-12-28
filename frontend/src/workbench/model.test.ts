import { describe, it, expect } from 'vitest';
import { linked, liveValue, assetReading, assetState, safeStep, acceptSnapshot, evidenceStep, snapshotValue, refusalLabel } from './model';
import graph from '../../../data/derived/plant.json';
import trace from '../../../data/derived/PL-01/trace.json';
import type { Plant, Trace, Observation } from '../lib/contract.types';
const p=graph as Plant,t=trace as Trace,now=Date.parse('2026-10-31T12:00:00Z');
const r:Observation={tag_id:'ROM.feed',asset_id:'ROM',unit:'t/h',value:720,quality:'good',sequence:100,source_time:'2026-10-31T11:57:00Z',server_time:'2026-10-31T12:00:00Z',receipt_time:'2026-10-31T12:00:00Z',freshness_basis:'server'};
describe('connected plant state',()=>{
 it('adversarial: accepts a server confirmation without inventing a source timestamp',()=>{
   const row:Observation={...r,source_time:null};
   const previous=new Map<string,Observation>();
   expect(liveValue(row,now,p)).toBe(720);
   expect(acceptSnapshot(p,[row],previous,now)[0].source_time).toBeNull();
   expect(acceptSnapshot(p,[{...row,sequence:101}],previous,now)[0].quality).toBe('good');
   expect(liveValue({...row,freshness_basis:'source'},now,p)).toBeNull();
   expect(liveValue({...row,server_time:null},now,p)).toBeNull();
   expect(liveValue(row,now+16000,p)).toBeNull();
   expect(liveValue({...row,server_time:'2026-10-31T12:01:00Z'},now,p)).toBeNull();
   expect(()=>acceptSnapshot(p,[row],previous,now)).toThrow('Out-of-order');
 });
 it('preserves bounded refusal evidence and translates it without accepting the value',()=>{
   const rejected:Observation={...r,value:null,quality:'bad',rejection_reason:'stale'};
   expect(acceptSnapshot(p,[rejected],new Map(),now)[0].rejection_reason).toBe('stale');
   expect(refusalLabel(rejected,'en')).toContain('stale');
   expect(refusalLabel(rejected,'es')).toContain('vencida');
   expect(liveValue(rejected,now,p)).toBeNull();
   expect(()=>acceptSnapshot(p,[{...r,rejection_reason:'stale'}],new Map(),now)).toThrow();
 });
 it('accepts a later gateway restart sequence and rejects unsafe integers',()=>{
   const previous=new Map<string,Observation>();
   acceptSnapshot(p,[{...r,sequence:1_800_000_000_000_000}],previous,now);
   expect(acceptSnapshot(p,[{...r,sequence:1_800_000_001_000_000}],previous,now)[0].quality).toBe('good');
   expect(()=>acceptSnapshot(p,[{...r,sequence:Number.MAX_SAFE_INTEGER+1}],previous,now)).toThrow();
   expect(()=>acceptSnapshot(p,[{...r,sequence:1}],previous,now)).toThrow('Out-of-order');
 });
 it('keeps area readings on the selected source and masks stale and unaligned values',()=>{
   expect(assetReading(p,t,80,'tasc','ROM',[{...r,value:12345}],now)).toEqual({value:12345,unit:'t/h'});
   expect(assetReading(p,t,80,'tasc','ROM',[r],now+16000)?.value).toBeNull();
   expect(assetReading(p,t,80,'tasc','ROM',[],now)?.value).toBeNull();
   const i=t.channels.findIndex(c=>c.asset_id==='FL1');
   expect(assetReading(p,t,80,'tasc','FL1',null,now)?.value).toBe(snapshotValue(t,80,'tasc',i));
   expect(assetReading(p,t,6,'tasc','FL1',null,now)?.value).toBeNull();
 });

 it('withholds the whole aligned snapshot during common warmup',()=>{expect(evidenceStep(t,6,'tasc',5)).toBe(-1);expect(snapshotValue(t,6,'tasc',5)).toBeNull();expect(evidenceStep(t,6,'threshold',5)).toBe(6);expect(evidenceStep(t,14,'tasc',5)).toBe(8);});
 it('adversarial: keeps traversal bounded despite recirculation',()=>{const down=linked(p,'SAG','downstream');expect(down.has('CY1')).toBe(true);expect(down.has('SAG')).toBe(false);expect(down.size).toBeLessThan(p.assets.length);expect(safeStep(999,160)).toBe(159);});
 it('adversarial: keeps source change age separate from server confirmation',()=>{expect(liveValue(r,now,p)).toBe(720);expect(liveValue({...r,freshness_basis:'source'},now,p)).toBeNull();expect(liveValue({...r,value:0},now,p)).toBe(0);expect(liveValue(r,now+16000,p)).toBeNull();});
 it('adversarial: refuses wrong asset, unit and older delivery without overwriting history',()=>{for(const patch of [{asset_id:'SAG'},{unit:'MW'},{tag_id:'unknown'}]){expect(liveValue({...r,...patch},now,p)).toBeNull();expect(()=>acceptSnapshot(p,[{...r,...patch}],new Map(),now)).toThrow();}const previous=new Map();acceptSnapshot(p,[r],previous,now);expect(()=>acceptSnapshot(p,[{...r,sequence:99,value:721}],previous,now)).toThrow('Out-of-order');expect(previous.get(r.tag_id).value).toBe(720);});
 it('associates aligned scores with their actual evidence reading',()=>{const at=evidenceStep(t,80,'tasc',5);expect(at).toBe(74);expect(snapshotValue(t,80,'tasc',5)).toBe(t.observed[74][5]);const copy=structuredClone(t);copy.observed[74][5]=null;expect(assetState(p.assets.find(a=>a.id==='FL1')!,copy,80,'tasc')).toBe('unavailable');expect(assetState(p.assets[0],t,80,'tasc',[],now,p)).toBe('unavailable');});
});
