import type { PlantScope } from './areas';

export type PlantView = 'overview' | 'site-plan' | 'schematic' | '3d' | 'trends' | 'engines';

/** Keep the chosen visualization when changing areas. The global overview
 * drills into the area's process schematic. */
export function scopeView(view: PlantView, current: PlantScope, next: PlantScope): PlantView {
  return current === 'global' && next !== 'global' && view === 'overview' ? 'schematic' : view;
}
