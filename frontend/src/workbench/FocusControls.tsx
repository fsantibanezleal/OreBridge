import type { ReactNode } from 'react';
import type { PlantScope } from './areas';
import type { PlantView } from './scope-view';

type Option<T extends string> = { id: T; label: string };
type Props = {
  lang: 'en' | 'es';
  area: PlantScope;
  asset: string;
  view: PlantView;
  areas: Option<PlantScope>[];
  assets: Option<string>[];
  views: Option<PlantView>[];
  onArea: (area: PlantScope) => void;
  onAsset: (asset: string) => void;
  onView: (view: PlantView) => void;
  children: ReactNode;
};

/** Context controls stay available when the shell hides its explorer rail. */
export function FocusControls(p: Props) {
  const t = (en: string, es: string) => p.lang === 'es' ? es : en;
  return <div className="ob-focus-controls" role="group" aria-label={t('Focus configuration', 'Configuraci\u00f3n de enfoque')}>
    <label>{t('Area', '\u00c1rea')}
      <select aria-label={t('Focus area', '\u00c1rea enfocada')} value={p.area} onChange={e => p.onArea(e.target.value as PlantScope)}>
        {p.areas.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
    <label>{t('Equipment', 'Equipo')}
      <select aria-label={t('Focus equipment', 'Equipo enfocado')} value={p.asset} onChange={e => p.onAsset(e.target.value)}>
        {p.assets.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
    <label>{t('View', 'Vista')}
      <select aria-label={t('Focus view', 'Vista enfocada')} value={p.view} onChange={e => p.onView(e.target.value as PlantView)}>
        {p.views.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
    <details><summary>{t('Configuration', 'Configuraci\u00f3n')}</summary>
      <div className="ob-focus-settings">{p.children}</div>
    </details>
  </div>;
}
