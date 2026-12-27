import { CitationsProvider } from '@fasl-work/caos-app-shell';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CITATIONS } from '../content/citations';
import evidence from '../content/state-filter-evidence.json';
import confirmation from '../content/conditional-confirmation.json';
import stacked from '../content/stacked-fault-evidence.json';
import temporal from '../content/temporal-detector-evidence.json';
import transition from '../content/discriminative-transition.json';
import peer from '../content/aligned-peer-change.json';
import structured from '../content/structured-innovation.json';
import runlength from '../content/runlength-evidence.json';
import tree from '../content/tree-coupled-faults.json';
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
    expect(html).toContain('Discriminative transition experiment');
    expect(html).toContain(transition.report);
    expect(html).toContain(transition.sha256);
    expect(html).toContain('Run-length evidence experiment');
    expect(html).toContain(runlength.report);
    expect(html).toContain(runlength.sha256);
    expect(html).toContain('Structured innovation experiment');
    expect(html).toContain(structured.report);
    expect(html).toContain(structured.sha256);
    expect(html).toContain('Aligned peer change experiment');
    expect(html).toContain(peer.report);
    expect(html).toContain(peer.sha256);
    expect(html).toContain('Tree-coupled fault experiment');
    expect(html).toContain(tree.report);
    expect(html).toContain(tree.sha256);
    for (const experiment of temporal) {
      expect(html).toContain(experiment.report);
      expect(html).toContain(experiment.sha256);
    }
    expect(html).toContain('Healthy subsequence experiment');
  });
});
