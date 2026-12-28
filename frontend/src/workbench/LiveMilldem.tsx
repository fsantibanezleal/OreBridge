import { useEffect, useRef, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { LiveMilldem as Result } from '../engine/live-milldem';
import { formatValue } from './model';
import type { ViewState } from './views';
import { ModelSnapshotNotice } from './ModelSnapshotNotice';
import { anglePoint } from './MillChargeAngles';

export function LiveMilldem({ load, s, assetLabel = 'SAG' }: { s: ViewState; load: NonNullable<ViewState['loadMilldem']>; assetLabel?: string }) {
  const lang = useShellLang();
  const [result, setResult] = useState<Result | null>(null);
  const [state, setState] = useState<'idle'|'loading'|'error'>('idle');
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  async function run() {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setState('loading'); setResult(null); setError('');
    try {
      const data = await load(request.signal);
      if (!request.signal.aborted) { setResult(data); setState('idle'); }
    } catch (e) {
      if (!request.signal.aborted) { setError(e instanceof Error ? e.message : ''); setState('error'); }
    }
  }
  return <section className="ob-inspector-section" aria-label={t('Live MillDEM simulation', 'Simulación MillDEM con datos de planta')}>
    <h3>MillDEM · {assetLabel}</h3>
    <p className="ob-inspector-note">{t('Run a reduced 2D simulation using a fresh speed and charge-fill snapshot and operator-configured geometry. Results are uncalibrated model outputs, not measured power or a plant prediction.',
      'Ejecute una simulación 2D reducida con velocidad y llenado vigentes y geometría configurada por el operador. Los resultados son del modelo sin calibrar y no son potencia medida ni una predicción de planta.')}</p>
    <button type="button" disabled={state === 'loading'} onClick={() => void run()}>
      {state === 'loading' ? t('Running simulation…', 'Simulando…') : t('Run MillDEM on snapshot', 'Ejecutar MillDEM con la muestra')}
    </button>
    {state === 'error' && <p role="alert">{error.includes('404') ? t('Site geometry is not configured for MillDEM.', 'La geometría para MillDEM no está configurada.')
      : error.includes('409') ? t('The gateway is running another simulation.', 'La pasarela está ejecutando otra simulación.')
      : error.includes('422') ? t('Fresh aligned inputs or the model resource limits were not satisfied.', 'Las entradas no están vigentes o alineadas, o se exceden los límites del modelo.')
      : t('Simulation unavailable or response rejected.', 'Simulación no disponible o respuesta rechazada.')}</p>}
    {result && <div>
      <ModelSnapshotNotice inputs={result.observations} s={s}/>
      <p><strong>{t('Simulation snapshot', 'Muestra simulada')}</strong> · {result.evaluated_at}</p>
      <div className="ob-mill-angles"><svg viewBox="0 0 360 260" role="img"
        aria-label={t('Simulated toe and shoulder directions from downward vertical', 'Direcciones simuladas de pie y hombro desde la vertical inferior')}>
        <circle cx="180" cy="125" r="91" className="ob-angle-shell"/>
        <circle cx="180" cy="125" r="85" className="ob-angle-inner"/>
        <path d="M180 125 V230 M80 125 H280" className="ob-angle-axis"/>
        {(['toe','shoulder'] as const).map(kind => {
          const angle = kind === 'toe' ? result.metrics.toe_deg : result.metrics.shoulder_deg;
          const [x,y] = anglePoint(angle, 91);
          return <g key={kind} className={`ob-angle-${kind}`}>
            <path d={`M180 125 L${x} ${y - 10}`} className="ob-angle-ray"/><circle cx={x} cy={y-10} r="4"/>
          </g>;
        })}
        <text x="180" y="250" textAnchor="middle">{t('0° · downward', '0° · hacia abajo')}</text>
      </svg></div>
      <table className="caos-table"><tbody>
        <tr><th>{t('Model power', 'Potencia del modelo')}</th><td>{formatValue(result.metrics.net_power_kw,lang)} kW</td></tr>
        <tr><th>{t('Toe angle', 'Ángulo de pie')}</th><td>{formatValue(result.metrics.toe_deg,lang)}°</td></tr>
        <tr><th>{t('Shoulder angle', 'Ángulo de hombro')}</th><td>{formatValue(result.metrics.shoulder_deg,lang)}°</td></tr>
        <tr><th>{t('Regime', 'Régimen')}</th><td>{result.metrics.regime}</td></tr>
        <tr><th>{t('Cataracting fraction', 'Fracción cataractante')}</th><td>{formatValue(result.metrics.frac_cataracting,lang,3)}</td></tr>
        <tr><th>{t('Centrifuging fraction', 'Fracción centrifugante')}</th><td>{formatValue(result.metrics.frac_centrifuging,lang,3)}</td></tr>
        <tr><th>{t('Mean speed', 'Velocidad media')}</th><td>{formatValue(result.metrics.mean_speed_ms,lang,3)} m/s</td></tr>
        <tr><th>{t('Particles / steps', 'Partículas / pasos')}</th><td>{result.metrics.n_particles} / {result.metrics.steps}</td></tr>
      </tbody></table>
      <p className="ob-inspector-note">{result.observations.map(o => `${o.tag_id}: ${formatValue(o.value,lang)} ${o.unit} · ${o.freshness_basis === 'server' ? o.server_time : o.source_time}`).join(' | ')}</p>
      <p className="ob-inspector-note">{t('Geometry', 'Geometría')} · D {result.inputs.geometry.diameter_m} m · d {result.inputs.geometry.ball_diameter_m} m · L {result.inputs.geometry.length_m} m · {result.inputs.geometry.n_lifters} {t('lifters', 'levantadores')}</p>
      <p className="ob-inspector-note">MillDEM {result.engine.version} · seed {result.engine.seed} · {result.engine.sim_time_s} s</p>
      <p className="ob-inspector-note"><code>SHA-256 {result.engine.source_sha256}</code></p>
      <p className="ob-inspector-note"><code>{t('Input SHA-256', 'SHA-256 de entradas')} {result.input_sha256}</code></p>
    </div>}
  </section>;
}
