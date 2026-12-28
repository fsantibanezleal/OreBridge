import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FocusControls } from './FocusControls';

describe('focus controls', () => {
  it('adversarial: keeps area equipment view and configuration available in both languages', () => {
    const noop = () => {};
    const props = {
      area: 'flotation' as const, asset: 'FL2', view: 'schematic' as const,
      areas: [{ id: 'global' as const, label: 'Whole plant' }, { id: 'flotation' as const, label: 'Flotation' }],
      assets: [{ id: 'FL1', label: 'Rougher' }, { id: 'FL2', label: 'Cleaner' }],
      views: [{ id: 'schematic' as const, label: 'Process schematic' }, { id: '3d' as const, label: '3D plant' }],
      onArea: noop, onAsset: noop, onView: noop, children: <input aria-label="Replay time" type="range" />,
    };
    const en = renderToStaticMarkup(<FocusControls {...props} lang="en" />);
    expect(en).toContain('aria-label="Focus area"');
    expect(en).toContain('aria-label="Focus equipment"');
    expect(en).toContain('aria-label="Focus view"');
    expect(en).toContain('<option value="FL2" selected="">Cleaner</option>');
    expect(en).toContain('<summary>Configuration</summary>');
    expect(en).toContain('aria-label="Replay time"');
    const es = renderToStaticMarkup(<FocusControls {...props} lang="es" />);
    expect(es).toContain('aria-label="Equipo enfocado"');
    expect(es).toContain('Configuraci');
  });
});
