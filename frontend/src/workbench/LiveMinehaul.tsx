import { useEffect, useRef, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { LiveMinehaul as Result } from '../engine/live-minehaul';
import { formatValue } from './model';
import type { ViewState } from './views';
import { ModelSnapshotNotice } from './ModelSnapshotNotice';

export function LiveMinehaul({load, s, assetLabel = 'TRK'}: {s: ViewState; load: NonNullable<ViewState['loadMinehaul']>; assetLabel?: string}) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [result,setResult] = useState<Result|null>(null);
  const [state,setState] = useState<'idle'|'loading'|'error'>('idle');
  const [error,setError] = useState('');
  const pending = useRef<AbortController|null>(null);
  useEffect(() => () => pending.current?.abort(),[]);
  async function run() {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setState('loading'); setResult(null);
    try {
      const data = await load(request.signal);
      if (!request.signal.aborted) {setResult(data);setState('idle');}
    } catch(e) {
      if (!request.signal.aborted) {setError(e instanceof Error ? e.message : '');setState('error');}
    }
  }
  return <section className="ob-inspector-section" aria-label={t('MineHaul scenario','Escenario MineHaul')}>
    <h3>MineHaul · {assetLabel}</h3>
    <p className="ob-inspector-note">{t('Compare a fresh truck cycle-equivalent rate with an uncalibrated, operator-configured one-hour scenario. The simulation uses the configured route and catalog truck, not measured cycle times as model parameters.',
      'Compare la tasa equivalente del ciclo vigente con un escenario de una hora sin calibrar configurado por el operador. La simulación usa la ruta y el camión de catálogo configurados, sin usar los ciclos medidos como parámetros.')}</p>
    <button type="button" disabled={state === 'loading'} onClick={() => void run()}>
      {state === 'loading' ? t('Running scenario…','Simulando…') : t('Run MineHaul comparison','Comparar con MineHaul')}
    </button>
    {state === 'error' && <p role="alert">{error.includes('404') ? t('Site scenario is not configured.','El escenario de planta no está configurado.')
      : error.includes('422') ? t('Fresh aligned inputs or truck class did not match.','Las entradas vigentes o la clase de camión no coinciden.')
      : error.includes('409') ? t('The gateway is running another scenario.','La pasarela está ejecutando otro escenario.')
      : t('Scenario unavailable or response rejected.','Escenario no disponible o respuesta rechazada.')}</p>}
    {result && <div>
      <ModelSnapshotNotice inputs={result.observations} s={s}/>
      <p><strong>{t('Comparison snapshot','Muestra de comparación')}</strong> · {result.evaluated_at}</p>
      <table className="caos-table"><tbody>
        <tr><th>{t('Observed payload','Carga observada')}</th><td>{formatValue(result.inputs.observed_payload_t,lang)} t</td></tr>
        <tr><th>{t('Observed cycle','Ciclo observado')}</th><td>{formatValue(result.inputs.observed_cycle_s,lang)} s</td></tr>
        <tr><th>{t('Cycle-equivalent rate','Tasa equivalente del ciclo')}</th><td>{formatValue(result.metrics.observed_equivalent_tph,lang)} t/h</td></tr>
        <tr><th>{t('Catalog payload','Carga de catálogo')}</th><td>{formatValue(result.inputs.nominal_payload_t,lang)} t</td></tr>
        <tr><th>{t('Simulated tonnes in 1 h','Toneladas simuladas en 1 h')}</th><td>{formatValue(result.metrics.tonnes,lang)} t</td></tr>
        <tr><th>{t('Completed cycles','Ciclos completos')}</th><td>{result.metrics.cycles}</td></tr>
        <tr><th>{t('Truck wait','Espera del camión')}</th><td>{formatValue(result.metrics.truck_wait_s,lang)} s</td></tr>
      </tbody></table>
      {!result.metrics.throughput_sanity_passed && <p role="status">{t('The single-truck scenario failed the engine throughput sanity check. Interpret the comparison with caution.',
        'El escenario de un camión no superó la comprobación de producción del motor. Interprete la comparación con cautela.')}</p>}
      <p className="ob-inspector-note">{result.observations.map(o => `${o.tag_id} · ${o.freshness_basis === 'server' ? o.server_time : o.source_time}`).join(' | ')}</p>
      <p className="ob-inspector-note">MineHaul {result.engine.version} · seed {result.engine.seed} · {result.engine.duration_s} s</p>
      <p className="ob-inspector-note"><code>{t('Scenario SHA-256','SHA-256 del escenario')} {result.inputs.spec_sha256}</code></p>
      <p className="ob-inspector-note"><code>{t('Engine SHA-256','SHA-256 del motor')} {result.engine.source_sha256}</code></p>
      <p className="ob-inspector-note"><code>{t('Input SHA-256','SHA-256 de entradas')} {result.input_sha256}</code></p>
    </div>}
  </section>;
}
