import { useShellLang } from '@fasl-work/caos-app-shell';
import { BALANCE_MAX_SKEW_MS, LIVE_BALANCES, flotationMassPull, flotationReconciliation, liveBalance } from '../engine/live-balance';
import { formatValue } from './model';
import type { ViewState } from './views';

export function LiveBalances({ s, assets }: { s: ViewState; assets?: string[] }) {
  const lang = useShellLang();
  if (s.live === null) return null;
  const definitions = LIVE_BALANCES.filter(d => !assets || assets.includes(d.asset));
  if (!definitions.length) return null;
  const reasons = {
    missing: { en: 'Required observation missing', es: 'Falta una observación requerida' },
    invalid: { en: 'Invalid, stale or incompatible observation', es: 'Observación inválida, vencida o incompatible' },
    skew: { en: 'Observation times exceed the alignment window', es: 'Los tiempos superan la ventana de alineación' },
  };
  return <section className="ob-area-boundaries" aria-label={lang === 'es' ? 'Diferencias de flujo observadas' : 'Observed flow differences'}>
    <h3>{lang === 'es' ? 'Diferencias de flujo observadas' : 'Observed flow differences'}</h3>
    <p className="ob-note">{lang === 'es'
      ? 'Entrada menos salida, sin acumulación ni flujos no medidos. No demuestra cierre ni diagnostica fallas.'
      : 'Input minus output, excluding accumulation and unmeasured flows. This does not establish closure or diagnose faults.'}</p>
    {definitions.map(d => {
      const result = liveBalance(d, s.live!, s.plant, s.now);
      const pull = d.asset === 'FL1' ? flotationMassPull(s.live!, s.plant, s.now) : null;
      const reconciliation = d.asset === 'FL1' ? flotationReconciliation(s.live!, s.plant, s.now) : null;
      return <article className="ob-evidence" key={d.asset}>
        <h4>{d.asset} · {d.name[lang]}</h4>
        {result.state === 'available' ? <>
          <strong>{formatValue(result.residual, lang)} {d.unit}</strong>
          <table className="caos-table"><thead><tr><th>{lang === 'es' ? 'Tag' : 'Tag'}</th><th>{lang === 'es' ? 'Valor' : 'Value'}</th><th>{lang === 'es' ? 'Hora de vigencia (UTC)' : 'Freshness time (UTC)'}</th></tr></thead>
            <tbody>{[...d.inputs, ...d.outputs].map((id, i) => <tr key={id}><td>{id}</td><td>{formatValue(result.values[i], lang)} {d.unit}</td><td>{new Date(result.times[i]).toISOString()}</td></tr>)}</tbody>
          </table>
        </> : <p>{reasons[result.reason][lang]}</p>}
        {pull && <section aria-label={lang === 'es' ? 'Extracción másica observada' : 'Observed mass pull'}>
          <h5>{lang === 'es' ? 'Extracción másica de sólidos secos' : 'Dry-solids mass pull'}</h5>
          {pull.state === 'available'
            ? <strong>{formatValue(pull.percent, lang, 2)} %</strong>
            : <p>{pull.reason === 'zero-feed' ? (lang === 'es' ? 'La alimentación debe ser positiva.' : 'Feed must be positive.')
              : pull.reason === 'outside-range' ? (lang === 'es' ? 'Relación fuera del intervalo 0–100 %.' : 'Ratio outside the 0–100% display range.')
                : reasons[pull.reason][lang]}</p>}
          <p className="ob-note">{lang === 'es'
            ? 'Sólidos de concentrado / sólidos de alimentación × 100. La recuperación de cobre requiere leyes químicas.'
            : 'Concentrate solids / feed solids × 100. Copper recovery requires assays.'}</p>
        </section>}
        {reconciliation && <section aria-label={lang === 'es' ? 'Reconciliación WLS' : 'WLS reconciliation'}>
          <h5>{lang === 'es' ? 'Reconciliación por mínimos cuadrados ponderados' : 'Weighted least-squares reconciliation'}</h5>
          <p className="ob-note">{lang === 'es'
            ? 'Referencia estacionaria con igual peso absoluto para los tres caudales. Los valores estimados conservan sólidos secos. Los pesos no están calibrados al sitio.'
            : 'Steady-state reference with equal absolute weights for the three flows. Estimates conserve dry solids. Weights are not site-calibrated.'}</p>
          {reconciliation.state === 'available' ? <table className="caos-table">
            <thead><tr><th>Tag</th><th>{lang === 'es' ? 'Medido' : 'Measured'}</th><th>{lang === 'es' ? 'Estimado WLS' : 'WLS estimate'}</th></tr></thead>
            <tbody>{[...d.inputs, ...d.outputs].map((id, i) => <tr key={id}>
              <td>{id}</td><td>{formatValue(reconciliation.measured[i], lang)} {d.unit}</td>
              <td>{formatValue(reconciliation.estimates[i], lang)} {d.unit}</td>
            </tr>)}</tbody>
          </table> : <p>{reconciliation.reason === 'outside-domain'
            ? (lang === 'es' ? 'La estimación viola el dominio no negativo.' : 'Estimate violates the nonnegative flow domain.')
            : reasons[reconciliation.reason][lang]}</p>}
        </section>}
        <small>{lang === 'es' ? 'Ventana máxima' : 'Maximum time spread'} · {BALANCE_MAX_SKEW_MS / 1000} s</small>
      </article>;
    })}
  </section>;
}
