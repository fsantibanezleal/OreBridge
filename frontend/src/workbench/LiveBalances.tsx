import { useShellLang } from '@fasl-work/caos-app-shell';
import { BALANCE_MAX_SKEW_MS, LIVE_BALANCES, liveBalance } from '../engine/live-balance';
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
      return <article className="ob-evidence" key={d.asset}>
        <h4>{d.asset} · {d.name[lang]}</h4>
        {result.state === 'available' ? <>
          <strong>{formatValue(result.residual, lang)} {d.unit}</strong>
          <table className="caos-table"><thead><tr><th>{lang === 'es' ? 'Tag' : 'Tag'}</th><th>{lang === 'es' ? 'Valor' : 'Value'}</th><th>{lang === 'es' ? 'Hora de vigencia (UTC)' : 'Freshness time (UTC)'}</th></tr></thead>
            <tbody>{[...d.inputs, ...d.outputs].map((id, i) => <tr key={id}><td>{id}</td><td>{formatValue(result.values[i], lang)} {d.unit}</td><td>{new Date(result.times[i]).toISOString()}</td></tr>)}</tbody>
          </table>
        </> : <p>{reasons[result.reason][lang]}</p>}
        <small>{lang === 'es' ? 'Ventana máxima' : 'Maximum time spread'} · {BALANCE_MAX_SKEW_MS / 1000} s</small>
      </article>;
    })}
  </section>;
}
