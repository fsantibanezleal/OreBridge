import { useMemo, useState } from 'react';
import { DocSection, Equation, Knob, PlotCard, useFormat, useShellLang } from '@fasl-work/caos-app-shell';
import { UPlotChart } from '@fasl-work/caos-app-shell/chart';
import { getJSON, useArtifact } from '../api/artifacts';
import { useT } from '../content/bi';
import { bi } from '../content/plant-doc';
import { scoreJoint, type JointModel } from '../lib/joint-pattern-runtime';
import summary from '../content/joint-pattern-confirmation.json';
import './joint-pattern-evidence.css';

interface ReplayCase {
  family: string; seed: number; observed: (number|null)[][]; valid: boolean[][];
  fault: boolean[][];
}
interface Replay { schema: string; cases: ReplayCase[] }

export function JointPatternEvidence() {
  const t = useT(), format = useFormat(), lang = useShellLang();
  const m = useArtifact(s => getJSON<JointModel>('joint-runtime-model.json', s), []);
  const r = useArtifact(s => getJSON<Replay>('joint-runtime-replay.json', s), []);
  const channels = useArtifact(s => getJSON<{channels: {asset_id: string; label: {en:string;es:string}}[]}>('PL-02/trace.json', s), []);
  const [family,setFamily] = useState('bias'), [channel,setChannel] = useState(5);
  const [offset,setOffset] = useState(0);
  const selected = r.state === 'ready' ? r.data.cases.find(c => c.family === family) : undefined;
  const result = useMemo(() => m.state === 'ready' && selected ?
    scoreJoint(m.data, selected.observed, selected.valid).scores : null, [m, selected]);
  const threshold = m.state === 'ready' ? Math.max(0, Math.min(1, m.data.threshold + offset)) : 0;
  const counts = useMemo(() => {
    let tp=0, fp=0, fn=0, tn=0, absent=0;
    if (result && selected) result.forEach((row,i) => row.forEach((v,j) => {
      if (v === null) { absent++; return; }
      const alarm = v > threshold, fault = selected.fault[i][j];
      if (alarm && fault) tp++; else if (alarm) fp++; else if (fault) fn++; else tn++;
    }));
    return {tp,fp,fn,tn,absent};
  }, [result, selected, threshold]);
  const number = (v: number) => format(v, {decimals: 5});
  return <DocSection area="joint-patterns" title={bi('Joint fault-pattern inference','Inferencia de patrones conjuntos de falla')} refs={['hgb']}>
    <p>{t('The frozen detector combines a causal channel-state filter with a bounded distribution of simultaneous fault patterns. Its browser replay runs the fitted trees, forward filter and joint marginal calculation from observations. Missing or unsupported channels abstain. All replay data are synthetic.',
      'El detector congelado combina un filtro causal por canal con una distribución acotada de fallas simultáneas. La reproducción ejecuta árboles ajustados, el filtro y las marginales conjuntas a partir de observaciones. Los canales ausentes o sin modelo se abstienen. Los datos son sintéticos.')}</p>
    <Equation tex={String.raw`p(z\mid s) \propto \left[0.9\,p_{\mathrm{patterns}}(z)+0.1\,p_{\mathrm{independent}}(z)\right]\prod_j L_j(s_j)^{0.5}`}
      caption={t('Tempered likelihoods limit repeated evidence. The mixture retains support for unseen patterns.',
        'Las verosimilitudes atenuadas limitan evidencia repetida. La mezcla conserva soporte para patrones nuevos.')} />
    <table className="caos-table"><thead><tr><th>{t('Method','Método')}</th><th>{t('Recall','Sensibilidad')}</th><th>FPR</th><th>F1 {t('event','evento')}</th></tr></thead>
      <tbody>{summary.rows.map(row => <tr key={row.id}><td>{row.id}</td><td>{number(row.recall)}</td>
        <td>{number(row.fpr)}</td><td>{number(row.eventF1)}</td></tr>)}</tbody></table>
    <p>{t('Fresh confirmation, 768 paired scenarios per method. The recall gain over conditional HMM was 0.001, with 95% interval [0.00040625, 0.001625]. Precision and event F1 fell. This is a synthetic result and does not establish site performance.',
      'Confirmación nueva, 768 escenarios pareados por método. La ganancia de sensibilidad frente al HMM condicional fue 0,001, con intervalo del 95 % [0,00040625, 0,001625]. Bajaron la precisión y F1 por evento. Es un resultado sintético sin validación en planta.')}</p>
    <div className="ob-joint-controls"><label>{t('Scenario','Escenario')} <select aria-label={t('Scenario','Escenario')} value={family} onChange={e => setFamily(e.target.value)}>
      {['healthy','bias','drift','frozen'].map((f,i) => <option key={f} value={f}>
        {[t('Healthy load change','Cambio de carga normal'),t('Flotation feed bias','Sesgo de alimentación a flotación'),
          t('Cyclone flow drift','Deriva de caudal de ciclones'),t('Frozen mill observation','Observación congelada del molino')][i]}</option>)}
    </select></label><label>{t('Channel','Canal')} <select aria-label={t('Channel','Canal')} value={channel} onChange={e => setChannel(Number(e.target.value))}>
      {Array.from({length:16},(_,j) => <option key={j} value={j}>{channels.state === 'ready' ?
        channels.data.channels[j].asset_id + ' · ' + channels.data.channels[j].label[lang] : j+1}</option>)}
    </select></label></div>
    <Knob id="joint-threshold-offset" label={bi('Exploratory threshold offset','Desplazamiento exploratorio del umbral')}
      value={offset} min={-.03} max={.3} step={.01} onChange={setOffset}/>
    {result && selected && <><p>{t('Threshold','Umbral')} {number(threshold)} · TP {counts.tp} · FP {counts.fp} · FN {counts.fn} · TN {counts.tn} · {t('Abstained','Sin puntuar')} {counts.absent}</p>
      <PlotCard title={bi('Causal joint score by channel','Puntaje conjunto causal por canal')} lane="replay" provenance="synthetic">
        <UPlotChart height={300} title={bi('Joint fault score','Puntaje conjunto de falla')}
          x={{values:result.map((_,i)=>i),label:bi('Sample','Muestra'),unit:'s'}}
          y={{label:bi('Fault probability score','Puntaje de probabilidad de falla')}}
          series={[{label:bi('Score','Puntaje'),values:result.map(row=>row[channel]),color:'--color-accent'},
            {label:bi('Threshold','Umbral'),values:result.map(()=>threshold),color:'--color-bad',dash:[4,4]},
            {label:bi('Injected fault','Falla inyectada'),values:selected.fault.map(row=>Number(row[channel])),color:'--color-good'}]}/>
      </PlotCard></>}
    {(m.state !== 'ready' || r.state !== 'ready') && <p role="status" data-state={m.state === 'error' || r.state === 'error' ? 'error' : 'loading'}>
      {m.state === 'error' || r.state === 'error' ? t('Detector replay unavailable. No scores are shown.','Reproducción no disponible. No se muestran puntajes.') :
        t('Loading detector replay','Cargando reproducción del detector')}</p>}
    <p><a href={summary.report}>{t('Confirmation case counts','Conteos de confirmación por caso')}</a> · SHA-256 <code>{summary.sha256}</code></p>
    <p>{t('The threshold control changes only this replay. Labels are used after scoring for error counts and never enter inference. The frozen confirmation remains unchanged.',
      'El control modifica solo esta reproducción. Las etiquetas se usan después de puntuar para contar errores y nunca entran en la inferencia. La confirmación congelada no cambia.')}</p>
  </DocSection>;
}
