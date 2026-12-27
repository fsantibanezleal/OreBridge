import { useId, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { EngineEvidence } from '../lib/contract.types';
import './crusher-contact.css';

type Record = EngineEvidence['records'][number];

export function contactSweep(record: Record): { restitution: number; rebound: number }[] {
  if (record.id !== 'crushdem' || record.lane !== 'executed_model' || record.asset_id !== 'CR1') return [];
  const sweep = record.metrics.filter(metric => metric.path?.startsWith('contact_sweep.'));
  const points = sweep.flatMap(metric => {
    const match = /^contact_sweep\.(0\.\d{2}|1\.00)$/.exec(metric.path ?? '');
    const restitution = match ? Number(match[1]) : NaN;
    return Number.isFinite(restitution) && restitution > 0 && restitution <= 1 &&
      metric.unit === 'fraction' && Number.isFinite(metric.value) && metric.value > 0 && metric.value <= 1
      ? [{ restitution, rebound: metric.value }] : [];
  }).sort((a, b) => a.restitution - b.restitution);
  return points.length === sweep.length && points.length >= 2 && points.length <= 10 &&
    new Set(points.map(p => p.restitution)).size === points.length ? points : [];
}

export function CrusherContactPlot({ record }: { record: Record }) {
  const lang = useShellLang();
  const [index, setIndex] = useState(2);
  const titleId = useId();
  const points = contactSweep(record);
  if (!points.length) return null;
  const active = Math.min(index, points.length - 1);
  const point = points[active];
  const number = (v: number) => v.toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const x = (v: number) => 36 + 240 * v;
  const y = (v: number) => 152 - 126 * v;
  const errorScale = Math.max(0.00001, ...points.map(p => Math.abs(p.rebound - p.restitution)));
  const residualHeight = 22 * points.length + 24;
  return <section className="ob-contact-plot" aria-labelledby={titleId}>
    <h4 id={titleId}>{lang === 'es' ? 'Contacto normal · barrido de restitución' : 'Normal contact · restitution sweep'}</h4>
    <p>{lang === 'es' ? 'Colisiones sintéticas de esferas iguales. La diagonal indica el rebote ideal.' :
      'Synthetic equal-sphere collisions. The diagonal marks ideal rebound.'}</p>
    <svg viewBox="0 0 300 194" role="img" aria-label={lang === 'es' ?
      'Restitución solicitada frente a rebote calculado' : 'Requested restitution versus computed rebound'}>
      {[0, .5, 1].map(v => <g key={v}>
        <path className="ob-contact-grid" d={`M ${x(0)} ${y(v)} H ${x(1)}`} />
        <text x="30" y={y(v) + 4} textAnchor="end">{v}</text>
        <text x={x(v)} y="168" textAnchor="middle">{v}</text>
      </g>)}
      <path className="ob-contact-ideal" d={`M ${x(0)} ${y(0)} L ${x(1)} ${y(1)}`} />
      <polyline className="ob-contact-line" points={points.map(p => `${x(p.restitution)},${y(p.rebound)}`).join(' ')} />
      {points.map((p, i) => <circle key={p.restitution} cx={x(p.restitution)} cy={y(p.rebound)}
        r={i === active ? 5.5 : 3} className={i === active ? 'ob-contact-active' : 'ob-contact-dot'} />)}
      <text x="156" y="187" textAnchor="middle">{lang === 'es' ? 'Restitución solicitada' : 'Requested restitution'}</text>
      <text transform="translate(11 89) rotate(-90)" textAnchor="middle">
        {lang === 'es' ? 'Rebote calculado' : 'Computed rebound'}</text>
    </svg>
    <p>{lang === 'es' ? 'Desviación del ideal · escala ampliada' : 'Deviation from ideal · expanded scale'}</p>
    <svg viewBox={`0 0 300 ${residualHeight}`} role="img" aria-label={lang === 'es' ?
      'Diferencia entre rebote y restitución solicitada' : 'Difference between rebound and requested restitution'}>
      <path className="ob-contact-grid" d={`M 166 3 V ${residualHeight - 19}`} />
      {points.map((p, i) => {
        const end = 166 + (p.rebound - p.restitution) / errorScale * 74;
        return <g key={p.restitution}>
          <text x="43" y={16 + i * 22} textAnchor="end">{number(p.restitution)}</text>
          <rect x={Math.min(166, end)} y={5 + i * 22} width={Math.max(1, Math.abs(end - 166))}
            height="13" className={i === active ? 'ob-contact-active' : 'ob-contact-dot'} />
        </g>;
      })}
      <text x="92" y={residualHeight - 3} textAnchor="middle">{(-errorScale).toExponential(1)}</text>
      <text x="166" y={residualHeight - 3} textAnchor="middle">0</text>
      <text x="240" y={residualHeight - 3} textAnchor="middle">{errorScale.toExponential(1)}</text>
    </svg>
    <label>{lang === 'es' ? 'Selecciona una ejecución' : 'Select an engine run'}
      <input type="range" min={0} max={points.length - 1} step={1} value={active}
        aria-valuetext={number(point.restitution)} onChange={e => setIndex(Number(e.target.value))} />
    </label>
    <output>{lang === 'es' ? 'Restitución' : 'Restitution'} {number(point.restitution)} ·
      {' '}{lang === 'es' ? 'rebote' : 'rebound'} {number(point.rebound)} ·
      {' Δ '}{(point.rebound - point.restitution).toLocaleString(lang, { maximumFractionDigits: 5 })}</output>
    <p>{lang === 'es' ? 'Referencia numérica de contacto. No estima tonelaje ni potencia de planta.' :
      'Numerical contact reference. It does not estimate plant throughput or power.'}</p>
  </section>;
}
