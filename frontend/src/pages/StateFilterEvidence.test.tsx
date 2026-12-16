import { CitationsProvider } from '@fasl-work/caos-app-shell';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CITATIONS } from '../content/citations';
import evidence from '../content/state-filter-evidence.json';
import confirmation from '../content/conditional-confirmation.json';
import stacked from '../content/stacked-fault-evidence.json';
import temporal from '../content/temporal-detector-evidence.json';
import { StateFilterEvidence } from './StateFilterEvidence';

describe('fault-state evidence', () => {
  it('shows paired results and the pinned source without claiming acceptance', () => {
    const html = renderToString(<CitationsProvider items={CITATIONS}><MemoryRouter>
      <StateFilterEvidence />
    </MemoryRouter></CitationsProvider>);
    expect(html.replaceAll('\u00a0', ' ')).toContain('97.24 %');
    expect(html.replaceAll('\u00a0', ' ')).toContain('1.03 %');
    expect(html).toContain(evidence.sha256);
    expect(html).toContain(evidence.report);
    expect(html).toContain('failed the false-positive comparison');
    expect(html).toContain(confirmation.sha256);
    expect(html).toContain(confirmation.report);
    expect(html).toContain('The fresh holdout rejected confirmation');
    expect(html).toContain(stacked.report);
    expect(html).toContain(stacked.sha256);
    expect(html).toContain('not an accepted production detector');
    for (const experiment of temporal) {
      expect(html).toContain(experiment.report);
      expect(html).toContain(experiment.sha256);
    }
    expect(html).toContain('Healthy subsequence experiment');
  });
});
