import { describe, expect, it } from 'vitest';
import { connectionHealth, recordConnectionSample } from './connection-health';
import type { Observation } from '../lib/contract.types';

describe('browser connection measurements', () => {
  it('adversarial: measures successful response cadence separately from failed requests', () => {
    let samples = recordConnectionSample([], {completedAt:1000,durationMs:12,usable:2,total:3});
    samples = recordConnectionSample(samples, {completedAt:1100,durationMs:24,usable:0,total:0});
    samples = recordConnectionSample(samples, {completedAt:1200,durationMs:18,usable:1,total:2});
    const base={tag_id:'T',asset_id:'A',unit:'t/h',source_time:null,server_time:null,receipt_time:new Date(1000).toISOString(),sequence:1};
    const records:Observation[] = [{...base,quality:'good',value:4,freshness_basis:'server',server_time:new Date(900).toISOString()},
      {...base,quality:'bad',value:null,freshness_basis:'source',source_time:null}];
    expect(connectionHealth(samples,1300,records)).toEqual({
      requests:3,failed:1,acceptedPerSecond:5,lastDurationMs:18,lastAcceptedAt:1200,
      usable:1,total:2,oldestAgeMs:400,
    });
    expect(connectionHealth(samples,32000,[]).acceptedPerSecond).toBeNull();
  });
  it('bounds history and rejects malformed samples', () => {
    let samples: ReturnType<typeof recordConnectionSample> = [];
    for(let i=0;i<500;i++) samples=recordConnectionSample(samples,{completedAt:i,durationMs:1,usable:1,total:1});
    expect(samples).toHaveLength(301);
    expect(recordConnectionSample(samples,{completedAt:501,durationMs:-1,usable:2,total:1})).toEqual(samples);
    expect(recordConnectionSample(samples,{completedAt:40000,durationMs:1,usable:0,total:0})).toHaveLength(1);
  });
  it('does not infer source age from absent or future timestamps', () => {
    const records:Observation[]=[{tag_id:'T',asset_id:'A',unit:'t/h',server_time:null,receipt_time:new Date(1000).toISOString(),sequence:1,quality:'good',value:1,freshness_basis:'source',source_time:new Date(3000).toISOString()}];
    expect(connectionHealth([],1000,records).oldestAgeMs).toBeNull();
  });
});
