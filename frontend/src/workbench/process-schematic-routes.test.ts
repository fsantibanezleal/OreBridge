import { describe, expect, it } from 'vitest';
import { flotationInternalRoute, flotationCleanerBoundary, materialStroke } from './process-schematic-routes';

const positions = new Map([['FL2',{x:820,y:198.4}],['RGM',{x:820,y:400}]]);
describe('process schematic routes', () => {
  it('adversarial: separates opposite recycle directions and cleaner boundary ports', () => {
    const down = flotationInternalRoute({id:'S17',source:'FL2',target:'RGM'},positions)!;
    const up = flotationInternalRoute({id:'S18',source:'RGM',target:'FL2'},positions)!;
    expect(down.ports[0].y).toBeLessThan(positions.get('FL2')!.y);
    expect(up.ports[1].y).toBeGreaterThan(positions.get('FL2')!.y);
    expect(down.path).toContain('H1000');
    expect(up.path).toContain('H1080');
    const cleaner = positions.get('FL2')!, port = {x:1250,y:130};
    const product = flotationCleanerBoundary({id:'S19',source:'FL2',target:'CTH'},cleaner,port)!;
    const tailings = flotationCleanerBoundary({id:'S23',source:'FL2',target:'TTH'},cleaner,{...port,y:510})!;
    expect(product.port.y).not.toBe(tailings.port.y);
    expect(flotationInternalRoute({id:'other',source:'FL1',target:'FL2'},positions)).toBeNull();
  });
  it('adversarial: preserves material colors even when slurry carries water', () => {
    expect(materialStroke('concentrate')).not.toBe(materialStroke('water'));
    expect(materialStroke('tailings')).not.toBe(materialStroke('water'));
    expect(materialStroke('solution')).toBe(materialStroke('water'));
    expect(materialStroke('tailings')).not.toBe(materialStroke('concentrate'));
  });
});
