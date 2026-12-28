import { useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { BALANCE_MAX_SKEW_MS, LIVE_BALANCES, flotationCopperRecovery, flotationHuber, flotationMassPull, flotationReconciliation, liveBalance, thickenerFlowRatio, waterBoundaryVolume } from '../engine/live-balance';
import { formatValue } from './model';
import { admitGatewayHuber, admitGatewayWls } from '../engine/gateway-wls';
import { oreflowRecoveryReference, oreflowReference, OREFLOW_VERSION } from '../engine/oreflow-reference';
import { chancademPower, chancademP80 } from '../engine/chancadem-reference';
import type { ViewState } from './views';

export function LiveBalances({ s, assets }: { s: ViewState; assets?: string[] }) {
  const lang = useShellLang();
  if (s.live === null) return null;
  const present = new Set(s.plant.assets.map(asset => asset.id));
  const definitions = LIVE_BALANCES.filter(d => present.has(d.asset) && (!assets || assets.includes(d.asset)));
  const crusher = present.has('CR1') && (!assets || assets.includes('CR1'));
  if (!definitions.length && !crusher) return null;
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
    {crusher && <><ChancademComparison s={s} /><ChancademComparison s={s} sizing /></>}
    {definitions.map(d => {
      const result = liveBalance(d, s.live!, s.plant, s.now);
      const pull = d.asset === 'FL1' || d.asset === 'FL2' ? flotationMassPull(s.live!, s.plant, s.now, d.asset) : null;
      const reconciliation = d.asset === 'FL1' || d.asset === 'FL2' ? flotationReconciliation(s.live!, s.plant, s.now, d.asset) : null;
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
        {(d.asset === 'FL1' || d.asset === 'FL2') && <GatewayWls s={s} asset={d.asset} />}
        {reconciliation && <section aria-label={lang === 'es' ? 'Referencia WLS del navegador' : 'Browser WLS reference'}>
          <h5>{lang === 'es' ? 'Comprobación WLS del navegador' : 'Browser WLS cross-check'}</h5>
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
        {(d.asset === 'FL1' || d.asset === 'FL2') && <LiveHuber s={s} asset={d.asset} />}
        {d.asset === 'FL1' && <OreflowComparison s={s} />}
        {(d.asset === 'FL1' || d.asset === 'FL2') && <CopperRecovery key={d.asset} s={s} asset={d.asset} />}
        {d.asset === 'PWT' && <LiveWaterWindow s={s} />}
        {(d.asset === 'CTH' || d.asset === 'TTH') && <ThickenerRatio s={s} asset={d.asset} />}
        <small>{lang === 'es' ? 'Ventana máxima' : 'Maximum time spread'} · {BALANCE_MAX_SKEW_MS / 1000} s</small>
      </article>;
    })}
  </section>;
}

function CopperRecovery({ s, asset }: { s: ViewState; asset: 'FL1' | 'FL2' }) {
  const lang = useShellLang();
  const [basis, setBasis] = useState(false);
  const [compare, setCompare] = useState(false);
  const observed = flotationCopperRecovery(asset, s.live ?? [], s.plant, s.now);
  const reference = asset === 'FL1' && basis && compare
    ? oreflowRecoveryReference(s.engines, s.live ?? [], s.plant, s.now, true) : null;
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  return <section aria-label={t('Observed copper rate ratio', 'Relación de cobre observada')}>
    <h5>{t('Apparent copper recovery', 'Recuperación aparente de cobre')}</h5>
    <p className="ob-note">{t('Concentrate copper rate / feed copper rate. This instantaneous ratio excludes inventory changes and does not establish reconciled recovery.',
      'Caudal de cobre en concentrado / caudal de cobre en alimentación. Esta relación instantánea excluye cambios de inventario y no establece recuperación reconciliada.')}</p>
    <label><input type="checkbox" checked={basis} onChange={e => { setBasis(e.target.checked); if (!e.target.checked) setCompare(false); }} />{' '}
      {t('I confirm both flows are dry solids and both assays are copper mass percent on that basis.',
        'Confirmo que ambos caudales son sólidos secos y ambas leyes son porcentaje másico de cobre en esa base.')}</label>
    {!basis ? <p>{t('Confirm the measurement basis to calculate.', 'Confirme la base de medición para calcular.')}</p>
      : observed.state === 'available' ? <>
        <strong>{formatValue(observed.percent, lang, 2)} %</strong>
        <table className="caos-table"><thead><tr><th>Tag</th><th>{t('Observed', 'Observado')}</th></tr></thead>
          <tbody>{observed.ids.map((id, i) => <tr key={id}><td>{id}</td><td>{formatValue(observed.values[i], lang, 3)} {i < 2 ? 't/h' : '%'}</td></tr>)}</tbody></table>
        <p className="ob-note">{observed.times.map(v => new Date(v).toISOString()).join(' · ')}</p>
      </> : <p>{observed.reason === 'zero-feed' ? t('Feed rate and grade must be positive.', 'El caudal y la ley de alimentación deben ser positivos.')
        : observed.reason === 'outside-range' ? t('Ratio outside 0–100%. Check timing, inventory and measurement basis.', 'Relación fuera de 0–100%. Revise tiempos, inventario y base de medición.')
          : t('Aligned, fresh and valid flows and assays are required.', 'Se requieren caudales y leyes válidos, vigentes y alineados.')}</p>}
    {asset === 'FL1' && basis && <><label><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} />{' '}
      {t('I confirm the OreFlow reference uses equivalent copper and dry-solids boundaries.',
        'Confirmo que la referencia OreFlow usa límites equivalentes de cobre y sólidos secos.')}</label>
      {reference && (reference.state === 'available' ? <>
        <p>{t('OreFlow reference', 'Referencia OreFlow')} · {formatValue(reference.reference, lang, 3)} % · Δ {formatValue(reference.delta, lang, 3)} {t('percentage points', 'puntos porcentuales')}</p>
        <a href={reference.source} target="_blank" rel="noreferrer">{t('Pinned source case', 'Caso fuente fijado')}</a>
        <p className="ob-note"><code>SHA-256 {reference.sha256}</code></p>
      </> : <p>{t('A valid pinned reference and aligned observations are required.', 'Se requieren una referencia fijada válida y observaciones alineadas.')}</p>)}</>}
  </section>;
}

function OreflowComparison({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const [confirmed, setConfirmed] = useState(false);
  const result = oreflowReference(s.engines, s.live ?? [], s.plant, s.now, confirmed);
  return <section aria-label={lang === 'es' ? 'Comparación OreFlow' : 'OreFlow comparison'}>
    <h5>{lang === 'es' ? 'Referencia OreFlow · alimentación y concentrado' : 'OreFlow reference · feed and concentrate'}</h5>
    <p className="ob-note">{lang === 'es'
      ? `Caso sintético publicado, versión ${OREFLOW_VERSION}. La comparación no ejecuta OreFlow ni predice el comportamiento de la planta.`
      : `Published synthetic case, version ${OREFLOW_VERSION}. This comparison does not execute OreFlow or predict plant behavior.`}</p>
    <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{' '}
      {lang === 'es' ? 'Confirmo que ambos flujos corresponden a sólidos secos y a los límites equivalentes del caso.'
        : 'I confirm both flows use dry solids and boundaries equivalent to the reference case.'}</label>
    {result.state === 'available' ? <>
      <table className="caos-table"><thead><tr><th>{lang === 'es' ? 'Flujo' : 'Flow'}</th>
        <th>{lang === 'es' ? 'Observado' : 'Observed'}</th><th>{lang === 'es' ? 'Referencia' : 'Reference'}</th><th>Δ</th></tr></thead>
        <tbody>{[lang === 'es' ? 'Alimentación' : 'Feed', lang === 'es' ? 'Concentrado' : 'Concentrate'].map((label, i) =>
          <tr key={label}><td>{label}</td><td>{formatValue(result.measured[i], lang, 3)} t/h</td>
            <td>{formatValue(result.reference[i], lang, 3)} t/h</td>
            <td>{formatValue(result.measured[i] - result.reference[i], lang, 3)} t/h</td></tr>)}</tbody></table>
      <p>{lang === 'es' ? 'Extracción másica observada / referencia' : 'Observed / reference mass pull'} ·{' '}
        {formatValue(result.measuredPull, lang, 2)} % / {formatValue(result.referencePull, lang, 2)} %</p>
      <p className="ob-note">#{result.sequence} · {result.times.map(t => new Date(t).toISOString()).join(' · ')}</p>
      <a href={result.source} target="_blank" rel="noreferrer">{lang === 'es' ? 'Caso fuente fijado' : 'Pinned source case'}</a>
      <p className="ob-note"><code>SHA-256 {result.sha256}</code></p>
    </> : <p>{result.reason === 'basis' ? (lang === 'es' ? 'Se requiere confirmación de la base.' : 'Basis confirmation required.')
      : result.reason === 'reference' ? (lang === 'es' ? 'La referencia fijada no es válida.' : 'Pinned reference is invalid.')
      : (lang === 'es' ? 'Se requieren observaciones válidas y alineadas de la misma secuencia.' : 'Valid aligned observations from the same sequence are required.')}</p>}
  </section>;
}

function GatewayWls({ s, asset }: { s: ViewState; asset: 'FL1' | 'FL2' }) {
  const lang = useShellLang();
  const result = admitGatewayWls(asset === 'FL1' ? s.gatewayAnalysis : s.cleanerAnalysis, s.live ?? [], s.plant, s.now, asset);
  const reasons = {
    missing: { en: 'Required observations are missing.', es: 'Faltan observaciones requeridas.' },
    invalid: { en: 'Observation identity, quality, time or sequence is invalid.', es: 'La identidad, calidad, hora o secuencia no es válida.' },
    skew: { en: 'Observation times exceed five seconds of spread.', es: 'Los tiempos superan cinco segundos de diferencia.' },
    'outside-domain': { en: 'The estimate violates the nonnegative flow domain.', es: 'La estimación viola el dominio no negativo.' },
    'solver-unavailable': { en: 'The gateway solver is unavailable.', es: 'El solucionador de la pasarela no está disponible.' },
  };
  return <section aria-label={lang === 'es' ? 'WLS de pasarela' : 'Gateway WLS'}>
    <h5>{lang === 'es' ? 'WLS ejecutado en la pasarela' : 'Gateway-executed WLS'}</h5>
    {result?.state === 'available' ? <>
      <table className="caos-table"><thead><tr><th>Tag</th><th>{lang === 'es' ? 'Medido' : 'Measured'}</th>
        <th>{lang === 'es' ? 'Estimado WLS' : 'WLS estimate'}</th></tr></thead>
        <tbody>{result.tag_ids.map((id, i) => <tr key={id}><td>{id}</td>
          <td>{formatValue(result.measured[i], lang)} t/h</td><td>{formatValue(result.estimates[i], lang)} t/h</td></tr>)}</tbody>
      </table>
      <p className="ob-note">{result.engine.id} · {result.engine.version} · #{result.sequence}</p>
      <p className="ob-note">SHA-256 <code>{result.engine.source_sha256}</code></p>
      <p className="ob-note">{result.times.join(' · ')}</p>
    </> : <p>{result?.reason ? reasons[result.reason][lang] : (lang === 'es'
      ? 'La pasarela no proporcionó una ejecución válida para esta muestra.'
      : 'The gateway supplied no valid execution for this snapshot.')}</p>}
    <p className="ob-note">{lang === 'es'
      ? 'Balance estacionario con pesos absolutos iguales, sin calibración de sitio.'
      : 'Steady-state balance with equal absolute weights, without site calibration.'}</p>
  </section>;
}

function ThickenerRatio({ s, asset }: { s: ViewState; asset: 'CTH' | 'TTH' }) {
  const lang = useShellLang();
  const result = thickenerFlowRatio(asset, s.live ?? [], s.plant, s.now);
  return <section aria-label={lang === 'es' ? 'Relación de espesador' : 'Thickener flow ratio'}>
    <h5>{lang === 'es' ? 'Descarga / alimentación' : 'Underflow / feed'}</h5>
    {result.state === 'available' ? <strong>{formatValue(result.percent, lang, 2)} %</strong>
      : <p>{result.reason === 'zero-feed' ? (lang === 'es' ? 'La alimentación debe ser positiva.' : 'Feed must be positive.')
        : (lang === 'es' ? 'Observaciones ausentes, inválidas o desalineadas.' : 'Observations missing, invalid or misaligned.')}</p>}
    <p className="ob-note">{lang === 'es'
      ? 'Relación de tasas másicas sobre la misma base confirmada en terreno. No mide recuperación. La descarga puede superar la alimentación durante transitorios. El rebose y la acumulación no se miden aquí.'
      : 'Mass-rate ratio on a site-confirmed common basis. This does not measure recovery. Underflow can exceed feed during transients. Overflow and accumulation are unmeasured here.'}</p>
  </section>;
}

function LiveWaterWindow({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const result = waterBoundaryVolume(s.history, s.plant, s.now);
  return <section aria-label={lang === 'es' ? 'Volumen neto observado' : 'Observed net volume'}>
    <h5>{lang === 'es' ? 'Volumen neto en límites medidos' : 'Net measured boundary volume'}</h5>
    {result.state === 'available' ? <>
      <strong>{formatValue(result.volume, lang, 3)} m³</strong>
      <p className="ob-note">{new Date(result.start).toISOString()} → {new Date(result.end).toISOString()}
        {' · '}{result.samples} {lang === 'es' ? 'muestras' : 'samples'}</p>
    </> : <p>{lang === 'es' ? 'Se requieren dos muestras recientes y continuas.' : 'Two recent, continuous samples are required.'}</p>}
    <p className="ob-note">{lang === 'es'
      ? 'Integral trapezoidal de entrada menos salida. Excluye límites no medidos. El cambio de inventario requiere confirmar todos los flujos.'
      : 'Trapezoidal integral of inflow minus outflow. Unmeasured boundaries are excluded. Inventory change requires confirmation of all flows.'}</p>
  </section>;
}

function LiveHuber({ s, asset }: { s: ViewState; asset: 'FL1' | 'FL2' }) {
  const lang = useShellLang();
  const [localSigma, setLocalSigma] = useState(['10', '2', '10']);
  const sigma = (asset === 'FL1' ? s.huberSigma : s.cleanerSigma) ?? localSigma;
  const setSigma = (asset === 'FL1' ? s.onHuberSigma : s.onCleanerSigma) ?? setLocalSigma;
  const ids = [`${asset}.feed`, `${asset}.concentrate`, `${asset}.tailings`];
  const uncertainty = sigma.map(v => v.trim() === '' ? NaN : Number(v));
  const local = flotationHuber(s.live ?? [], s.plant, s.now, uncertainty, asset);
  const gateway = admitGatewayHuber(asset === 'FL1' ? s.gatewayHuber : s.cleanerHuber, uncertainty, s.live ?? [], s.plant, s.now, asset);
  const result = gateway?.state === 'available' ? { ...gateway, state: 'available' as const } : local;
  return <section aria-label={lang === 'es' ? 'Reconciliación Huber' : 'Huber reconciliation'}>
    <h5>{lang === 'es' ? 'Reconciliación robusta Huber' : 'Robust Huber reconciliation'}</h5>
    <p className="ob-note">{lang === 'es'
      ? 'Supuestos editables de desviación estándar en t/h. Valores iniciales ilustrativos, sin calibración de sitio. Umbral Huber 1,5 y balance estacionario.'
      : 'Editable standard deviations in t/h. Initial values are illustrative and lack site calibration. Huber threshold 1.5 and steady-state balance.'}</p>
    <div className="ob-huber-inputs">{ids.map((id, i) => <label key={id}>
      {id} σ (t/h)
      <input type="number" min="0.000001" max="1000000" step="any" value={sigma[i]}
        onChange={e => setSigma(sigma.map((v, j) => j === i ? e.target.value : v))} />
    </label>)}</div>
    {gateway?.state === 'available' ? <>
      <p className="ob-note">{lang === 'es' ? 'Ejecución Huber en pasarela' : 'Gateway-executed Huber'} · {gateway.engine.id} · {gateway.engine.version} · #{gateway.sequence}</p>
      <p className="ob-note">SHA-256 <code>{gateway.engine.source_sha256}</code></p>
      <p className="ob-note">{gateway.times.join(' · ')}</p>
    </> : <p className="ob-note">{lang === 'es'
      ? 'Comprobación del navegador. No hay ejecución Huber válida de pasarela para esta muestra y estos parámetros.'
      : 'Browser cross-check. No valid gateway Huber execution for this snapshot and these parameters.'}</p>}
    {result.state === 'available' ? <>
      <table className="caos-table"><thead><tr><th>Tag</th>
        <th>{lang === 'es' ? 'Medido' : 'Measured'}</th><th>{lang === 'es' ? 'Estimado Huber' : 'Huber estimate'}</th>
        <th>|Δ|/σ</th></tr></thead><tbody>{ids.map((id, i) => <tr key={id}>
          <td>{id}</td><td>{formatValue(result.measured[i], lang)} t/h</td>
          <td>{formatValue(result.estimates[i], lang)} t/h</td><td>{formatValue(result.scores[i], lang, 3)}</td>
        </tr>)}</tbody></table>
      <p className="ob-note">{lang === 'es' ? 'Iteraciones' : 'Iterations'} · {result.iterations}
        {!result.converged && (lang === 'es' ? ' · Límite alcanzado sin convergencia' : ' · Limit reached without convergence')}</p>
    </> : <p>{result.reason === 'uncertainty'
      ? (lang === 'es' ? 'Ingrese tres desviaciones positivas válidas.' : 'Enter three valid positive standard deviations.')
      : result.reason === 'solver-unavailable' ? (lang === 'es' ? 'El solucionador no convergió dentro del límite de iteraciones.' : 'The solver did not converge within the iteration limit.')
      : result.reason === 'outside-domain' ? (lang === 'es' ? 'Estimación fuera del dominio físico.' : 'Estimate outside the physical domain.')
        : (lang === 'es' ? 'Observaciones ausentes, inválidas o desalineadas.' : 'Observations missing, invalid or misaligned.')}</p>}
  </section>;
}

function ChancademComparison({ s, sizing = false }: { s: ViewState; sizing?: boolean }) {
  const lang = useShellLang();
  const [confirmed, setConfirmed] = useState(false);
  const result = (sizing ? chancademP80 : chancademPower)(s.engines, s.live ?? [], s.plant, s.now, confirmed);
  const unit = sizing ? 'mm' : 'kW';
  return <article className="ob-evidence">
    <h4>{sizing ? (lang === 'es' ? 'CR1 · P80 del producto' : 'CR1 · Product P80') : (lang === 'es' ? 'CR1 · Potencia del chancador' : 'CR1 · Crusher power')}</h4>
    <p className="ob-note">{lang === 'es'
      ? 'Caso sintético ChancaDEM G01. La diferencia no es una predicción ni un diagnóstico de planta.'
      : 'Synthetic ChancaDEM G01 case. The difference is not a plant prediction or diagnosis.'}</p>
    <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{' '}
      {sizing ? (lang === 'es' ? 'Confirmo la misma base granulométrica y límite de producto.' : 'I confirm the same particle-size basis and product boundary.')
        : (lang === 'es' ? 'Confirmo que la medición y el modelo usan la misma base y límite de potencia.'
        : 'I confirm the measurement and model use the same power basis and boundary.')}</label>
    {result.state === 'available' ? <>
      <table className="caos-table"><thead><tr><th>{lang === 'es' ? 'Observada' : 'Observed'}</th>
        <th>{lang === 'es' ? 'Referencia' : 'Reference'}</th><th>Δ</th></tr></thead>
        <tbody><tr><td>{formatValue(result.measured, lang, 3)} {unit}</td><td>{formatValue(result.reference, lang, 3)} {unit}</td>
          <td>{formatValue(result.delta, lang, 3)} {unit}</td></tr></tbody></table>
      <p className="ob-note">#{result.sequence} · {result.time}</p>
      <a href={result.source} target="_blank" rel="noreferrer">{lang === 'es' ? 'Caso fuente fijado' : 'Pinned source case'}</a>
      <p className="ob-note"><code>SHA-256 {result.sha256}</code></p>
    </> : <p>{result.reason === 'basis' ? (lang === 'es' ? 'Se requiere confirmar la base.' : 'Basis confirmation required.')
      : result.reason === 'reference' ? (lang === 'es' ? 'La referencia no es válida.' : 'Reference is invalid.')
        : (lang === 'es' ? `Se requiere una observación ${sizing ? 'CR1.p80' : 'CR1.power'} válida y vigente.` : `A valid, fresh ${sizing ? 'CR1.p80' : 'CR1.power'} observation is required.`)}</p>}
  </article>;
}
