import { useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { observedSpecificEnergy, specificEnergyFeedTag, type SpecificEnergyAsset } from '../engine/live-balance';
import { formatValue } from './model';
import type { ViewState } from './views';

export function ObservedSpecificEnergy({ asset, s }: { asset: SpecificEnergyAsset; s: ViewState }) {
  const lang = useShellLang();
  const [confirmed, setConfirmed] = useState(false);
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const result = observedSpecificEnergy(asset, s.live ?? [], s.plant, s.now, confirmed);
  return <section className="ob-inspector-section" aria-label={t('Observed specific energy', 'Energía específica observada')}>
    <h3>{t('Observed specific energy', 'Energía específica observada')}</h3>
    <p className="ob-inspector-note">{t('Drive power divided by dry-solids feed rate. This instantaneous ratio includes the mapped drive boundary and is not a calibrated breakage model.',
      'Potencia del accionamiento dividida por la tasa de sólidos secos. La razón instantánea incluye el límite del accionamiento asignado y no es un modelo de fractura calibrado.')}</p>
    <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{' '}
      {t('I confirm the mapped power and dry-solids feed refer to the same equipment boundary.',
        'Confirmo que la potencia y los sólidos secos asignados corresponden al mismo límite del equipo.')}</label>
    {result.state === 'available' ? <>
      <p><strong>{formatValue(result.kwhPerTonne, lang, 2)} kWh/t</strong></p>
      <p className="ob-inspector-note">{asset}.power · {formatValue(result.powerKw, lang)} kW / {specificEnergyFeedTag(asset)} · {formatValue(result.feedTph, lang)} t/h</p>
      <p className="ob-inspector-note">{result.times.map(time => new Date(time).toLocaleString(lang)).join(' · ')}</p>
    </> : <p className="ob-inspector-note" role="status">{result.reason === 'basis'
      ? t('Confirm the measurement basis to calculate.', 'Confirme la base de medición para calcular.')
      : result.reason === 'zero-feed' ? t('Unavailable · feed is zero.', 'No disponible · alimentación cero.')
      : t('Unavailable · fresh, aligned power and feed readings are required.', 'No disponible · se requieren lecturas vigentes y alineadas de potencia y alimentación.')}</p>}
  </section>;
}
