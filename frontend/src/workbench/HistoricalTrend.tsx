import { useEffect, useRef, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { UPlotChart } from '@fasl-work/caos-app-shell/chart';
import type { Plant } from '../lib/contract.types';
import type { HistoryEnvelope } from './gateway';

export function HistoricalTrend({ tag, load }: {
  tag: Plant['tags'][number]; load: (tagId: string, signal: AbortSignal) => Promise<HistoryEnvelope>;
}) {
  const lang = useShellLang();
  const [result, setResult] = useState<HistoryEnvelope | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const refresh = async () => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setState('loading');
    setResult(null);
    try {
      const data = await load(tag.tag_id, request.signal);
      if (request.signal.aborted) return;
      if (data.samples.some(sample => sample.value !== null && sample.value < tag.minimum)) {
        throw new Error('History outside engineering bounds');
      }
      setResult(data);
      setState('ready');
    } catch {
      if (!request.signal.aborted) setState('error');
    }
  };
  return <section aria-label={lang === 'es' ? 'Historiador OPC UA' : 'OPC UA historian'}>
    <button type="button" disabled={state === 'loading'} onClick={() => void refresh()}>
      {state === 'loading' ? (lang === 'es' ? 'Consultando…' : 'Reading…') :
        (lang === 'es' ? 'Consultar última hora del historiador' : 'Load last hour from historian')}
    </button>
    <p className="ob-note">{lang === 'es' ? 'Lectura histórica del servidor OPC UA. La disponibilidad depende del historiador del sitio.' : 'Historical OPC UA server read. Availability depends on site historization.'}</p>
    {state === 'error' && <p role="alert">{lang === 'es' ? 'Historiador no disponible o respuesta inválida.' : 'Historian unavailable or response invalid.'}</p>}
    {result && <>
      <p className="ob-note" role="status">{result.start} – {result.end} · {result.freshness_basis} · {result.samples.length} {lang === 'es' ? 'muestras' : 'samples'}{result.truncated && (lang === 'es' ? ' · Resultado truncado' : ' · Result truncated')}</p>
      {result.samples.length < 2 ? <p>{lang === 'es' ? 'Datos insuficientes para graficar.' : 'Insufficient samples to plot.'}</p> :
        <div style={{height: 280}}><UPlotChart height="fill" title={{en:'Historian raw values',es:'Valores históricos originales'}}
          x={{values:result.samples.map(sample => (Date.parse(sample.time) - Date.parse(result.start)) / 1000),label:{en:'Time from window start',es:'Tiempo desde inicio'},unit:'s'}}
          y={{label:tag.label,unit:tag.unit}} series={[{label:tag.label,values:result.samples.map(sample => sample.value),color:'--color-accent'}]}/></div>}
    </>}
  </section>;
}
