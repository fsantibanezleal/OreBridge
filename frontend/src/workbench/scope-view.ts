import type { PlantScope } from './areas';

export type PlantView = 'overview' | 'site-plan' | 'schematic' | '3d' | 'trends' | 'engines';

/** Keep the chosen visualization when changing areas. The global overview
 * drills into the area's process schematic. */
export function scopeView(view: PlantView, current: PlantScope, next: PlantScope): PlantView {
  return current === 'global' && next !== 'global' && view === 'overview' ? 'schematic' : view;
}

/** Request gateway execution wherever the live flotation results are displayed. */
export function needsFlotationGatewayAnalysis(view: PlantView, selected: string, scope: PlantScope, coreAssetIds: readonly string[]): boolean {
  return (view === 'engines' && (selected === 'FL1' || selected === 'FL2'))
    || (view === 'overview' && (scope === 'global' || coreAssetIds.some(id => id === 'FL1' || id === 'FL2')));
}
