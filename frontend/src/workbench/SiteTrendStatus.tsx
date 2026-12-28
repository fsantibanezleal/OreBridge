import type { Observation, Plant } from '../lib/contract.types';
import { formatValue, liveValue, refusalLabel } from './model';

/** Display the same admission decision used by the chart, with its clock evidence. */
export function SiteTrendStatus({ record, plant, now, unit, lang }: {
  record?: Observation; plant: Plant; now: number; unit: string; lang: 'en' | 'es';
}) {
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  if (!record) return <p className="ob-note">{t('No current observation from the gateway.', 'No hay observación actual de la pasarela.')}</p>;
  const value = liveValue(record, now, plant);
  const stamp = record.freshness_basis === 'server' ? record.server_time : record.source_time;
  const time = stamp === null ? NaN : Date.parse(stamp);
  const age = Number.isFinite(time) && time <= now ? (now - time) / 1000 : null;
  const quality = { good: t('Good', 'Buena'), uncertain: t('Uncertain', 'Incierta'), bad: t('Bad', 'Mala') }[record.quality];
  const reason = refusalLabel(record, lang);
  return <section className="ob-trend-status" aria-label={t('Current observation evidence', 'Evidencia de la observación actual')}>
    <p><strong>{value === null ? t('Unavailable', 'No disponible') : `${formatValue(value, lang)} ${unit}`}</strong></p>
    <dl>
      <div><dt>{t('Reported quality', 'Calidad informada')}</dt><dd>{quality}</dd></div>
      <div><dt>{t('Freshness clock', 'Reloj de vigencia')}</dt><dd>{record.freshness_basis === 'server' ? t('Server confirmation', 'Confirmación del servidor') : t('Source timestamp', 'Hora de origen')}</dd></div>
      <div><dt>{t('Freshness time', 'Hora de vigencia')}</dt><dd>{stamp ?? t('Unavailable', 'No disponible')}{age !== null && <> · {formatValue(age, lang, 1)} s</>}</dd></div>
      <div><dt>{t('Gateway receipt', 'Recepción en pasarela')}</dt><dd>{record.receipt_time}</dd></div>
    </dl>
    {value === null && <p className="ob-note">{reason ?? t('Observation failed identity, time, quality or engineering-bound checks.', 'La observación no superó los controles de identidad, tiempo, calidad o límites de ingeniería.')}</p>}
  </section>;
}
