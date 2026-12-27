import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scoreJoint, type JointModel } from './joint-pattern-runtime';

const read = (name: string) => JSON.parse(readFileSync(new URL('../../../data/derived/' + name, import.meta.url), 'utf8'));
const model = read('joint-runtime-model.json') as JointModel;
const replay = read('joint-runtime-replay.json') as {cases: {
  observed: (number|null)[][]; valid: boolean[][]; scores: (number|null)[][];
}[]};

describe('portable joint-pattern detector', () => {
  it('matches the independent Python forward and mixture calculations', () => {
    let maximum = 0, count = 0;
    for (const c of replay.cases) {
      const result = scoreJoint(model, c.observed, c.valid).scores;
      result.forEach((row,t) => row.forEach((v,j) => {
        const expected = c.scores[t][j];
        if (expected === null) expect(v).toBeNull();
        else {
          expect(v).not.toBeNull();
          maximum = Math.max(maximum, Math.abs(v! - expected));
          count++;
        }
      }));
    }
    expect(count).toBeGreaterThan(4000);
    expect(maximum).toBeLessThan(1e-10);
  });
  it('is causal and refuses malformed accepted observations', () => {
    const c = replay.cases[1];
    const full = scoreJoint(model, c.observed, c.valid).scores;
    expect(scoreJoint(model, c.observed.slice(0,70), c.valid.slice(0,70)).scores).toEqual(full.slice(0,70));
    const invalid = c.observed.map(row => [...row]);
    invalid[20][0] = null;
    expect(() => scoreJoint(model, invalid, c.valid)).toThrow('Invalid joint detector input');
  });
});
