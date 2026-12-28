import { describe, expect, it } from 'vitest';
import { boundaryPortOffsets, leachRecycleRoute, toggleStreamSelection } from './process-schematic-routes';

describe('shared schematic ports', () => {
  it('adversarial: separates shared boundary ports and leach return tracks', () => {
    const edges=[{id:'S25',source:'TTH',target:'PU2'},{id:'S26',source:'CTH',target:'PU2'},
      {id:'S27',source:'FIL',target:'PU2'}];
    const offsets=boundaryPortOffsets(edges,new Set(['PU2']),[{id:'S29',source:'MWT',target:'PWT'}]);
    expect(new Set(offsets.values()).size).toBe(3);
    expect([...offsets.values()]).toEqual([-22,0,22]);
    const p=new Map([['RAF',{x:780,y:421.6}],['HEP',{x:330,y:205.6}],['LCH',{x:330,y:414.4}],
      ['EW1',{x:1160,y:241.6}],['SX2',{x:990,y:241.6}],['SX1',{x:780,y:241.6}]]);
    const routes=[['RAF','HEP'],['RAF','LCH'],['EW1','SX2'],['SX2','SX1']]
      .map(([source,target])=>leachRecycleRoute({id:'test',source,target},p)!.path);
    expect(new Set(routes).size).toBe(4);
    expect(routes[0]).not.toContain('M780 ');
    expect(routes[1]).not.toContain('M780 ');
    expect(routes[2]).toContain('H1008');
    expect(routes[3]).toContain('M972 ');
  });
});

it('adversarial: toggles stream selection without changing another stream', () => {
  expect(toggleStreamSelection(null,'S17')).toBe('S17');
  expect(toggleStreamSelection('S17','S18')).toBe('S18');
  expect(toggleStreamSelection('S18','S18')).toBeNull();
});
