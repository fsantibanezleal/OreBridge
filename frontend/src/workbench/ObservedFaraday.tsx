import { useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { observedFaraday } from '../engine/live-balance';
import { formatValue } from './model';
import type { ViewState } from './views';

export function ObservedFaraday({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [cells, setCells] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const result = observedFaraday(s.live ?? [], s.plant, s.now, cells.trim() ? Number(cells) : NaN, confirmed);
  return <section className="ob-inspector-section" aria-label={t('Observed Faraday balance', 'Balance observado de Faraday')}>
    <h3>{t('Observed Faraday balance', 'Balance observado de Faraday')}</h3>
    <p className="ob-inspector-note">{t('Compare deposited copper with the Faraday limit for identical series cells. Cathode shipments or intermittent harvests do not establish an instantaneous deposition rate.',
      'Compare el cobre depositado con el límite de Faraday para celdas idénticas en serie. Los despachos o cosechas intermitentes no establecen una tasa instantánea de deposición.')}</p>
    <label className="ob-control">{t('Energized cells in one series string', 'Celdas energizadas en una serie')}
      <input type="number" min="1" max="10000" step="1" value={cells} onChange={e => { setCells(e.target.value); setConfirmed(false); }}/>
    </label>
    <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{' '}
      {t('I confirm current is per series string, voltage is mean per cell, and deposited copper covers these cells over the same time basis.',
        'Confirmo que la corriente es por serie, el voltaje es el promedio por celda y el cobre depositado cubre estas celdas en la misma base temporal.')}</label>
    {result.state === 'available' ? <>
      <table className="caos-table"><tbody>
        <tr><th>{t('Faraday limit', 'Límite de Faraday')}</th><td>{formatValue(result.faradayKgH,lang)} kg/h</td></tr>
        <tr><th>{t('Observed deposition', 'Deposición observada')}</th><td>{formatValue(result.depositedKgH,lang)} kg/h</td></tr>
        <tr><th>{t('Apparent current efficiency', 'Eficiencia de corriente aparente')}</th><td>{formatValue(result.efficiency*100,lang)} %</td></tr>
        <tr><th>{t('Cell electrical power', 'Potencia eléctrica de celdas')}</th><td>{formatValue(result.powerKw,lang)} kW</td></tr>
        <tr><th>{t('Cell energy per deposited mass', 'Energía de celdas por masa depositada')}</th><td>{result.kwhPerKg === null ? t('Unavailable', 'No disponible') : formatValue(result.kwhPerKg,lang,3)+' kWh/kg'}</td></tr>
      </tbody></table>
      <p className="ob-inspector-note">EW1.current · EW1.voltage · CAT.production · {result.times.map(time => new Date(time).toLocaleString(lang)).join(' · ')}</p>
    </> : <p className="ob-inspector-note" role="status">{result.reason === 'basis' || result.reason === 'cells'
      ? t('Enter the cell count and confirm the measurement boundary.', 'Ingrese el número de celdas y confirme el límite de medición.')
      : result.reason === 'outside-range' ? t('Unavailable · deposition exceeds the Faraday limit for this boundary.', 'No disponible · la deposición supera el límite de Faraday para este límite.')
      : t('Unavailable · fresh aligned current, voltage and deposition readings are required.', 'No disponible · se requieren corriente, voltaje y deposición vigentes y alineados.')}</p>}
  </section>;
}
