import { describe, expect, it } from 'vitest';
import type { Observation, Plant, Stream } from '../lib/contract.types';
import { streamObservation, streamTag } from './stream-evidence';

const stream = { id:'S16', source:'FL1', target:'FL2', unit:'t/h', nominal:18 } as Stream;
const plant = { tags:[{ tag_id:'FL1.concentrate', asset_id:'FL1', unit:'t/h', minimum:0 }] } as Plant;
const now = Date.parse('2026-12-28T12:00:00Z');
const stamp = new Date(now).toISOString();
const row = { tag_id:'FL1.concentrate', asset_id:'FL1', unit:'t/h', value:21,
  quality:'good', source_time:stamp, server_time:stamp, receipt_time:stamp,
  freshness_basis:'source', sequence:1 } as Observation;

describe('stream measurement evidence', () => {
  it('returns the measured value and its declared clock, including zero', () => {
    expect(streamObservation(stream,plant,[row],now)).toEqual({
      value:21, tag:row.tag_id, time:stamp, basis:'source'
    });
    expect(streamObservation(stream,plant,[{...row,value:0,freshness_basis:'server',source_time:null}],now))
      .toMatchObject({value:0,time:stamp,basis:'server'});
  });
  it('refuses mismatched graph identity, duplicate tags and incompatible units', () => {
    expect(streamTag({...stream,target:'TTH'},plant)).toBeNull();
    expect(streamTag({...stream,unit:'m3/h'},plant)).toBeNull();
    expect(streamTag(stream,{...plant,tags:[...plant.tags,...plant.tags]})).toBeNull();
    expect(streamObservation(stream,plant,[row,row],now)).toBeNull();
    expect(streamObservation(stream,plant,[{...row,unit:'m3/h'}],now)).toBeNull();
  });
  it('never substitutes the reference rate for missing, stale or rejected observations', () => {
    expect(streamObservation(stream,plant,[],now)).toBeNull();
    expect(streamObservation(stream,plant,[row],now+16000)).toBeNull();
    expect(streamObservation(stream,plant,[{...row,quality:'bad'}],now)).toBeNull();
    expect(streamObservation(stream,plant,[{...row,asset_id:'FL2'}],now)).toBeNull();
    expect(streamObservation(stream,plant,[{...row,source_time:null}],now)).toBeNull();
  });
});
