import { useEffect, useRef, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { LiveBedblend as Result } from '../engine/live-bedblend';
import { formatValue } from './model';
import type { ViewState } from './views';

export function LiveBedblend({load, assetLabel = 'ROM'}: {load: NonNullable<ViewState['loadBedblend']>; assetLabel?: string}) {
  const lang = useShellLang();
  const t = (en:string, es:string) => lang === 'es' ? es : en;
  const [result,setResult] = useState<Result|null>(null);
  const [state,setState] = useState<'idle'|'loading'|'error'>('idle');
  const [error,setError] = useState('');
  const pending = useRef<AbortController|null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function run() {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setResult(null); setState('loading'); setError('');
    try {
      const data = await load(request.signal);
      if (!request.signal.aborted) { setResult(data); setState('idle'); }
    } catch (e) {
      if (!request.signal.aborted) { setError(e instanceof Error ? e.message : ''); setState('error'); }
    }
  }
  const samples = result?.histories.flatMap(h => h.samples) ?? [];
  const start = samples.length ? Math.min(...samples.map(s=>Date.parse(s.time))) : 0;
  const end = samples.length ? Math.max(...samples.map(s=>Date.parse(s.time))) : 1;
  const low = samples.length ? Math.max(0,Math.min(...samples.map(s=>s.value))-.05) : 0;
  const high = samples.length ? Math.min(100,Math.max(...samples.map(s=>s.value))+.05) : 1;
  return <section className="ob-inspector-section" aria-label={t('Site BedBlend comparison','Comparación BedBlend del sitio')}>
    <h3>BedBlend · {assetLabel}</h3>
    <p className="ob-inspector-note">{t('Compare stacked and reclaimed copper assays over the last hour. The site must confirm equal-mass parcels and the same assay basis. Residence time and inventory can confound the comparison.',
      'Compare ensayes de cobre apilado y recuperado durante la última hora. El sitio debe confirmar lotes de igual masa y la misma base de ensaye. La residencia y el inventario pueden afectar la comparación.')}</p>
    <button type="button" disabled={state==='loading'} onClick={()=>void run()}>{state==='loading' ? t('Reading history…','Leyendo historial…') : t('Compare parcel histories','Comparar historiales de lotes')}</button>
    {state==='error' && <p role="alert">{error.includes('404') ? t('Site comparison is not configured.','La comparación del sitio no está configurada.')
      : error.includes('422') ? t('Comparable, recent, complete parcel histories are required.','Se requieren historiales de lotes recientes, completos y comparables.')
      : t('History or engine unavailable; comparison rejected.','Historial o motor no disponible. Comparación rechazada.')}</p>}
    {result && <div>
      <p><strong>{t('Observed window comparison','Comparación de ventanas observadas')}</strong> · {result.evaluated_at}</p>
      <svg viewBox="0 0 340 180" role="img" aria-label={t('Stack and reclaim parcel copper assays by source time','Ensayes de cobre de lotes apilados y recuperados por hora de origen')} style={{width:'100%',maxWidth:460}}>
        <path d="M44 12 V146 H328" fill="none" stroke="currentColor" opacity=".5"/>
        {[0,.5,1].map(f=><g key={f}><text x="39" y={146-f*130+4} textAnchor="end" fontSize="10" fill="currentColor">{formatValue(low+f*(high-low),lang,2)}</text>
          <path d={`M44 ${146-f*130} H328`} stroke="currentColor" opacity=".12"/></g>)}
        {result.histories.map((h,i)=>h.samples.map((s,j)=>{
          const x=44+284*(Date.parse(s.time)-start)/(end-start);
          const y=146-130*(s.value-low)/(high-low);
          return i===0 ? <circle key={`${i}-${j}`} cx={x} cy={y} r="3.5" fill="#d97706"><title>{s.time} · {s.value}%</title></circle>
            : <rect key={`${i}-${j}`} x={x-3} y={y-3} width="6" height="6" fill="#1689ba"><title>{s.time} · {s.value}%</title></rect>;
        }))}
        <text x="44" y="162" fontSize="10" fill="currentColor">{new Date(start).toLocaleTimeString(lang,{hour:'2-digit',minute:'2-digit'})}</text>
        <text x="328" y="162" textAnchor="end" fontSize="10" fill="currentColor">{new Date(end).toLocaleTimeString(lang,{hour:'2-digit',minute:'2-digit'})}</text>
      </svg>
      <p className="ob-inspector-note"><span style={{color:'#d97706'}}>●</span> {t('Stack','Apilado')} · <span style={{color:'#1689ba'}}>■</span> {t('Reclaim','Recuperado')} · {t('Copper mass %','% masa de cobre')}</p>
      <table className="caos-table"><tbody>
        {result.stats.map((s,i)=><tr key={i}><th>{i===0?t('Stack','Apilado'):t('Reclaim','Recuperado')} · n={s.count}</th>
          <td>{formatValue(s.mean_percent,lang,3)} % · σ² {formatValue(s.variance_percent2,lang,5)}</td></tr>)}
        <tr><th>{t('Variance ratio out/in','Razón de varianza salida/entrada')}</th><td>{formatValue(result.variance_ratio,lang,4)}</td></tr>
        <tr><th>{t('Mixing effect','Efecto de mezcla')}</th><td>{result.mixing_effect===null ? t('No finite value','Sin valor finito') : formatValue(result.mixing_effect,lang,3)}</td></tr>
      </tbody></table>
      <p className="ob-inspector-note">{formatValue(result.parcel_tonnes,lang)} t/{t('parcel, site confirmed','lote, confirmado por el sitio')} · BedBlend {result.engine.version}</p>
      <p className="ob-inspector-note"><code>SHA-256 {result.engine.source_sha256}</code></p>
    </div>}
  </section>;
}
