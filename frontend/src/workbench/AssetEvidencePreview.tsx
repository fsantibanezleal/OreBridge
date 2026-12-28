import { useShellLang } from '@fasl-work/caos-app-shell';
import { assetPreviewReadings } from './asset-preview';
import { formatValue } from './model';
import type { ViewState } from './views';

/** Compact evidence in the rail, outside the drawing's hit targets. */
export function AssetEvidencePreview({ s, assetId }: { s: ViewState; assetId: string }) {
  const lang = useShellLang();
  const asset = s.plant.assets.find(row => row.id === assetId);
  if (!asset) return null;
  const rows = assetPreviewReadings(s.plant, s.trace, assetId, s.step, s.method, s.live, s.now);
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  return <section className="ob-asset-evidence-preview" data-asset-preview={assetId}
    aria-label={t('Equipment evidence preview', 'Vista previa de evidencia del equipo')}>
    <span className="ob-eyebrow">{s.live === null ? t('SYNTHETIC REPLAY', 'REPRODUCCIÓN SINTÉTICA') : t('READ-ONLY OBSERVATIONS', 'OBSERVACIONES DE SOLO LECTURA')}</span>
    <strong>{asset.id} · {asset.name[lang]}</strong><p>{asset.description[lang]}</p>
    {rows.length ? <dl>{rows.map(row => <div key={row.id}><dt>{row.label[lang]} <small>{row.id}</small></dt>
      <dd>{row.value === null ? t('Unavailable', 'No disponible') : `${formatValue(row.value, lang)} ${row.unit}`}
        {row.time !== null && <small>{row.basis === 'replay' ? `${row.time} s` :
          `${row.basis === 'server' ? t('Server time', 'Hora del servidor') : t('Source time', 'Hora de origen')} · ${new Date(row.time).toLocaleString(lang)}`}</small>}</dd>
    </div>)}</dl> : <p>{t('No bound variables for this equipment.', 'No hay variables vinculadas a este equipo.')}</p>}
  </section>;
}
