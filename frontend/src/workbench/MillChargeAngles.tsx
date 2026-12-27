import { useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { EngineEvidence } from '../lib/contract.types';
import './mill-charge-angles.css';

type Record = EngineEvidence['records'][number];

/** The released MillDEM example reports angles from downward vertical toward +x. */
export function millChargeAngles(record: Record) {
  if (record.id !== 'milldem' || record.asset_id !== 'SAG' || record.lane !== 'executed_model' ||
      record.version !== '0.3.1' || record.source_url !== 'https://pypi.org/project/milldem/0.3.1/' ||
      record.result_sha256 !== '2c84b574d6bc68b686a17914265bdf6eae0f4749a9292fda38f09159a859176f') return null;
  const toe = record.metrics.filter(m => m.label === 'Toe' && m.unit === 'deg');
  const shoulder = record.metrics.filter(m => m.label === 'Shoulder' && m.unit === 'deg');
  if (toe.length !== 1 || shoulder.length !== 1 || !Number.isFinite(toe[0].value) ||
      !Number.isFinite(shoulder[0].value) || toe[0].value < -180 || shoulder[0].value > 180 ||
      toe[0].value >= shoulder[0].value) return null;
  return { toe: toe[0].value, shoulder: shoulder[0].value };
}

export function anglePoint(degrees: number, radius: number) {
  const a = degrees * Math.PI / 180;
  return [180 + radius * Math.sin(a), 135 + radius * Math.cos(a)] as const;
}

export function MillChargeAngles({ record }: { record: Record }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const angles = millChargeAngles(record);
  const [active, setActive] = useState<'toe' | 'shoulder' | 'both'>('both');
  if (!angles) return <p role="status">{t('Mill angle evidence is unavailable or invalid.', 'La evidencia angular del molino no está disponible o es inválida.')}</p>;
  const num = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 2 });
  const marker = (kind: 'toe' | 'shoulder') => {
    const a = angles[kind], end = anglePoint(a, 92), arc = anglePoint(a, kind === 'toe' ? 39 : 54);
    const r = kind === 'toe' ? 39 : 54;
    return <g className={`ob-angle-${kind}`}>
      <path d={`M180 135 L${end[0]} ${end[1]}`} className="ob-angle-ray" />
      <path d={`M180 ${135 + r} A${r} ${r} 0 0 ${a < 0 ? 1 : 0} ${arc[0]} ${arc[1]}`} className="ob-angle-arc" />
      <circle cx={end[0]} cy={end[1]} r="4" />
    </g>;
  };
  return <section className="ob-mill-angles" aria-label={t('MillDEM charge angles', 'Ángulos de carga MillDEM')}>
    <h4>{t('Charge angles · MillDEM', 'Ángulos de carga · MillDEM')}</h4>
    <p>{t('Synthetic 3 m mill, reduced 2D transient. Angles are the 10th and 90th percentiles of interior particle angles in the settled window.',
      'Molino sintético de 3 m, transitorio 2D reducido. Los ángulos son los percentiles 10 y 90 de los ángulos de partículas interiores en la ventana estabilizada.')}</p>
    <svg viewBox="0 0 360 275" role="img" aria-label={t('Toe and shoulder angles from downward vertical', 'Ángulos de pie y hombro desde la vertical inferior')}>
      <circle cx="180" cy="135" r="92" className="ob-angle-shell" />
      <circle cx="180" cy="135" r="86" className="ob-angle-inner" />
      <path d="M180 135 V242 M80 135 H280" className="ob-angle-axis" />
      {active !== 'shoulder' && marker('toe')}
      {active !== 'toe' && marker('shoulder')}
      <circle cx="180" cy="135" r="3" fill="currentColor" />
      <text x="180" y="258" textAnchor="middle">{t('0° · downward', '0° · hacia abajo')}</text>
      <text x="16" y="72" className="ob-angle-toe">{t('Toe', 'Pie')} {num(angles.toe)}°</text>
      <text x="344" y="72" textAnchor="end" className="ob-angle-shoulder">{t('Shoulder', 'Hombro')} {num(angles.shoulder)}°</text>
    </svg>
    <div className="ob-angle-modes" role="group" aria-label={t('Angle markers', 'Marcadores angulares')}>
      {(['both', 'toe', 'shoulder'] as const).map(key => <button type="button" key={key} aria-pressed={active === key}
        onClick={() => setActive(key)}>{key === 'both' ? t('Both', 'Ambos') : key === 'toe' ? t('Toe', 'Pie') : t('Shoulder', 'Hombro')}</button>)}
    </div>
    <p>{t('Rays indicate angular directions only. Particle positions, charge shape and site geometry are not available from these two metrics.',
      'Los rayos indican solo direcciones angulares. Estas dos métricas no aportan posiciones de partículas, forma de carga ni geometría del sitio.')}</p>
  </section>;
}
