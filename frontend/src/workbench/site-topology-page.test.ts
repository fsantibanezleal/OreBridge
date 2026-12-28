import { describe, expect, it } from 'vitest';
import { siteTopologyPage } from './site-topology-page';

describe('site schematic pagination', () => {
  const ids=Array.from({length:52},(_,i)=>`A${i}`);
  it('adversarial: retains selected cross-page endpoints without duplicating or inventing equipment', () => {
    const stream={source:'A2',target:'A49'};
    const first=siteTopologyPage(ids,0,24,stream);
    expect(first.ids).toHaveLength(25);
    expect(first.ids.at(-1)).toBe('A49');
    expect([...first.pinned]).toEqual(['A49']);
    const last=siteTopologyPage(ids,2,24,stream);
    expect([...last.pinned]).toEqual(['A2']);
    expect(last.ids).toContain('A49');
    expect(siteTopologyPage(ids,1,24,stream).pinned.size).toBe(0);
    expect(siteTopologyPage(ids,0,24,{source:'A2',target:'missing'}).ids).toHaveLength(24);
  });
  it('keeps same-page and self-loop endpoints unique', () => {
    expect(siteTopologyPage(ids,0,24,{source:'A2',target:'A2'}).ids).toEqual(ids.slice(0,24));
    expect(siteTopologyPage(ids,0,24,{source:'A2',target:'A3'}).pinned.size).toBe(0);
  });
});
