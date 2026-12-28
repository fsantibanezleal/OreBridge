import { useEffect, useRef, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { LiveHuber, LiveReconciliation } from '../lib/contract.types';
import { type SiteExecution, type SiteBinding } from '../engine/site-engine-bindings';
import type { LiveMilldem } from '../engine/live-milldem';
import type { LiveMinehaul } from '../engine/live-minehaul';
import type { LiveBedblend } from '../engine/live-bedblend';
import { LiveMilldem as Milldem } from './LiveMilldem';
import { LiveMinehaul as Minehaul } from './LiveMinehaul';
import { LiveBedblend as Bedblend } from './LiveBedblend';
import { formatValue } from './model';
import type { ViewState } from './views';

export function SiteEnginePanel({ s, binding }: { s:ViewState; binding:SiteBinding }) {
  const lang = useShellLang();
  const t = (en:string, es:string) => lang === 'es' ? es : en;
  const run = (signal:AbortSignal):Promise<SiteExecution> => {
    if (!s.runSiteEngine) return Promise.reject(new Error("Site gateway disconnected"));
    return s.runSiteEngine(binding,signal);
  };
  if (binding.model === 'milldem') return <Milldem s={s} assetLabel={binding.asset_id} load={async signal => (await run(signal)).result as LiveMilldem}/>;
  if (binding.model === 'minehaul') return <Minehaul s={s} assetLabel={binding.asset_id} load={async signal => (await run(signal)).result as LiveMinehaul}/>;
  if (binding.model === 'bedblend') return <Bedblend assetLabel={binding.asset_id} load={async signal => (await run(signal)).result as LiveBedblend}/>;
  return <SiteFlotation key={binding.model+binding.asset_id} binding={binding} run={run} t={t}/>;
}

function SiteFlotation({ binding, run, t }: { binding:SiteBinding; run:(signal:AbortSignal)=>Promise<SiteExecution>;
  t:(en:string,es:string)=>string }) {
  const lang = useShellLang();
  const [result,setResult] = useState<{analysis:LiveReconciliation;huber:LiveHuber}|null>(null);
  const [state,setState] = useState<'idle'|'loading'|'error'>('idle');
  const pending = useRef<AbortController|null>(null);
  useEffect(() => () => pending.current?.abort(),[]);
  async function execute() {
    pending.current?.abort();
    const request = new AbortController(); pending.current = request;
    setResult(null); setState('loading');
    try {
      const data = await run(request.signal);
      if (!request.signal.aborted) { setResult(data.result as {analysis:LiveReconciliation;huber:LiveHuber}); setState('idle'); }
    } catch { if (!request.signal.aborted) setState('error'); }
  }
  return <section className="ob-inspector-section" aria-label={t('Site flotation reconciliation','Reconciliación de flotación del sitio')}>
    <h3>{t('Flotation reconciliation','Reconciliación de flotación')} · {binding.asset_id}</h3>
    <p>{t('Steady-state dry-solids balance. Equal-weight WLS and fixed-uncertainty Huber estimates use an aligned site snapshot. Accumulation is excluded.',
      'Balance estacionario de sólidos secos. WLS con pesos iguales y Huber con incertidumbre fija usan una muestra alineada del sitio. Se excluye acumulación.')}</p>
    <button type="button" disabled={state==='loading'} onClick={()=>void execute()}>{state==='loading'?t('Calculating…','Calculando…'):t('Reconcile site snapshot','Reconciliar muestra del sitio')}</button>
    {state==='error' && <p role="alert">{t('Site inputs or model unavailable.','Entradas o modelo del sitio no disponibles.')}</p>}
    {result && <><table className="caos-table"><thead><tr><th>{t('Site tag','Canal del sitio')}</th><th>{t('Measured','Medido')}</th><th>WLS</th><th>Huber</th></tr></thead>
      <tbody>{['feed','concentrate','tailings'].map((role,i)=><tr key={role}><td>{binding.tags[role]}</td>
        {[result.analysis.measured[i],result.analysis.estimates[i],result.huber.estimates[i]].map((v,j)=><td key={j}>{formatValue(v,lang)} t/h</td>)}</tr>)}</tbody></table>
      <p>{result.analysis.times.join(' · ')}</p><small>{t('Huber absolute uncertainties','Incertidumbres absolutas Huber')} · 10 / 2 / 10 t/h</small>
    </>}
  </section>;
}
