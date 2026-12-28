import { useShellLang } from '@fasl-work/caos-app-shell';
import { areaForAsset, plantAreas } from './areas';
import type { ViewState } from './views';
import { assetState, evidenceStep, formatValue, liveValue, refusalLabel, snapshotValue } from './model';
import { streamMaterialLabel } from './stream-material';
import { StreamObservation } from './StreamObservation';
import { AlarmPanel } from './AlarmPanel';
import { CrusherContactPlot } from './CrusherContactPlot';
import { LiveMinehaul } from './LiveMinehaul';
import { LiveMilldem } from './LiveMilldem';
import { LiveBedblend } from './LiveBedblend';
import { SiteEnginePanel } from './SiteEnginePanel';
import { ObservedSpecificEnergy } from './ObservedSpecificEnergy';
import { ObservedFaraday } from './ObservedFaraday';
import { isSpecificEnergyAsset } from '../engine/live-balance';

function fmtTime(value: string | null | undefined, lang: string) {
  if (!value) return lang === 'es' ? 'sin hora de origen' : 'no source timestamp';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'medium' });
}

function ageSeconds(value: string | null | undefined, now: number) {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, Math.round((now - at) / 1000)) : null;
}

export function AssetInspector({ s, assetId = s.selected, focus = false }: { s: ViewState; assetId?: string; focus?: boolean }) {
  const lang = useShellLang();
  const asset = s.plant.assets.find((row) => row.id === assetId);
  if (!asset) return null;
  const assetAreaId = areaForAsset(s.plant, asset.id);
  const assetArea = plantAreas(s.plant).find((row) => row.id === assetAreaId);
  const catalog = s.plant.tags.filter((tag) => tag.asset_id === asset.id);
  const hasReplay = (tag: typeof catalog[number]) => s.trace.channels.some(c => c.asset_id === asset.id && c.id === tag.tag_id);
  const tags = s.live === null ? catalog.filter(hasReplay) : catalog;
  const siteOnly = s.live === null ? catalog.filter(tag => !hasReplay(tag)) : [];
  const liveRecords = s.live?.filter((record) => record.asset_id === asset.id) ?? [];
  const status = assetState(asset, s.trace, s.step, s.method, s.live, s.now, s.plant);
  const binding = s.siteBindings?.find(b => b.asset_id === asset.id);
  const referencePlant = s.plant.provenance !== 'operator_supplied_unverified';
  const linkedEngines = referencePlant ? s.engines.records.filter((record) => record.asset_id === asset.id) : [];
  const relatedStreams = s.plant.streams.filter((stream) => stream.source === asset.id || stream.target === asset.id);
  const tagFor = (tagId: string) => liveRecords.find((record) => record.tag_id === tagId);
  return <aside className={`ob-asset-inspector ${focus ? 'focus' : ''}`} aria-label={lang === 'es' ? 'Detalle del equipo seleccionado' : 'Selected equipment detail'} data-asset-inspector={asset.id}>
    <header className="ob-inspector-header">
      <div><span className="ob-eyebrow">{lang === 'es' ? 'EQUIPO SELECCIONADO' : 'SELECTED EQUIPMENT'}</span><h2><code>{asset.id}</code> · {asset.name[lang]}</h2></div>
      <span className={`ob-inspector-state ${status}`}><i className={`ob-dot ${status}`}/>{status === 'normal' ? (s.live === null ? (lang === 'es' ? 'Dentro del umbral del replay' : 'Within replay threshold') : (lang === 'es' ? 'Observación válida' : 'Valid observation')) : status === 'alarm' ? (lang === 'es' ? 'Discrepancia del replay' : 'Replay discrepancy') : status === 'context' ? (lang === 'es' ? 'Contexto de referencia' : 'Reference context') : (lang === 'es' ? 'Sin observación válida' : 'No valid observation')}</span>
    </header>
    <p className="ob-inspector-description">{asset.description[lang]}</p>
    <AlarmPanel s={s} assetId={asset.id}/>
    {referencePlant && s.live !== null && isSpecificEnergyAsset(asset.id) && <ObservedSpecificEnergy key={asset.id} asset={asset.id} s={s}/>}
    {referencePlant && s.live !== null && (asset.id === 'EW1' || asset.id === 'CAT') && <ObservedFaraday key={asset.id} s={s}/>}
    {binding && s.runSiteEngine && !s.siteEngineInWorkspace && <SiteEnginePanel key={binding.model+asset.id} s={s} binding={binding}/>}
    {referencePlant && !binding && asset.id === 'TRK' && s.live !== null && s.loadMinehaul && <LiveMinehaul s={s} load={s.loadMinehaul}/>}
    {referencePlant && !binding && asset.id === 'SAG' && s.live !== null && s.loadMilldem && <LiveMilldem s={s} load={s.loadMilldem}/>}
    {referencePlant && !binding && asset.id === 'ROM' && s.live !== null && s.loadBedblend && <LiveBedblend load={s.loadBedblend}/>}
    <div className="ob-inspector-context"><span>{lang === 'es' ? 'Área' : 'Area'} <strong>{assetArea?.name[lang] ?? (lang === 'es' ? 'Compartido / contexto' : 'Shared / context')}</strong></span><span>{lang === 'es' ? 'Tipo' : 'Type'} <strong>{asset.kind.replaceAll('_', ' ')}</strong></span><span>{lang === 'es' ? 'Fuente mostrada' : 'Displayed source'} <strong>{s.live === null ? (lang === 'es' ? 'Replay sintético' : 'Synthetic replay') : (lang === 'es' ? 'Gateway de solo lectura' : 'Read-only gateway')}</strong></span></div>

    <section className="ob-inspector-section"><h3>{lang === 'es' ? 'Variables vinculadas' : 'Bound variables'} <small>{tags.length} {lang === 'es' ? 'canales' : 'channels'}</small></h3>
      {tags.length ? <div className="ob-inspector-signals">{tags.map((tag) => {
        const record = tagFor(tag.tag_id);
        const channel = s.trace.channels.findIndex((row) => row.asset_id === asset.id && (row.id === tag.tag_id || row.label.en === tag.label.en));
        const replayValue = channel >= 0 ? snapshotValue(s.trace, s.step, s.method, channel) : null;
        const value = s.live === null ? replayValue : record ? liveValue(record, s.now, s.plant) : null;
        const valid = s.live === null ? channel >= 0 && replayValue !== null : !!record && liveValue(record, s.now, s.plant) !== null;
        const sourceTime = record ? (record.freshness_basis === 'server' ? record.server_time : record.source_time) : null;
        const timeBasis = record?.freshness_basis === 'server' ? (lang === 'es' ? 'hora del servidor' : 'server time') : (lang === 'es' ? 'hora de origen' : 'source time');
        const replayTime = channel >= 0 ? s.trace.time_s[evidenceStep(s.trace, s.step, s.method, channel)] : undefined;
        const age = ageSeconds(sourceTime, s.now);
        return <article key={tag.tag_id} className={`ob-inspector-signal ${valid ? 'valid' : 'missing'}`}><div><strong>{tag.label[lang]}</strong><small><code>{tag.tag_id}</code></small></div><b>{formatValue(value, lang)} <small>{tag.unit}</small></b><span>{s.live === null ? (channel >= 0 ? `${lang === 'es' ? 'evidencia replay' : 'replay evidence'} · ${replayTime === undefined ? (lang === 'es' ? 'no disponible' : 'unavailable') : `${replayTime} s`}` : (lang === 'es' ? 'sin canal de replay' : 'no replay channel')) : record ? `${record.quality} · ${timeBasis} · ${fmtTime(sourceTime, lang)}${age === null ? '' : ` · ${age} s`}` : (lang === 'es' ? 'sin lectura de la fuente' : 'no reading from source')}</span>{record && !valid && refusalLabel(record, lang) && <small className="ob-inspector-note">{refusalLabel(record, lang)}</small>}</article>;
      })}</div> : <p className="ob-inspector-empty">{lang === 'es' ? 'Este equipo no tiene tags de planta enlazados en el contrato actual.' : 'No plant tags are bound to this equipment in the current contract.'}</p>}
      {s.live !== null && liveRecords.length === 0 && <p className="ob-inspector-empty">{lang === 'es' ? 'La conexión está configurada, pero no entregó observaciones para este equipo.' : 'A source is configured, but it returned no observations for this equipment.'}</p>}
    </section>

    {siteOnly.length > 0 && <details className="ob-inspector-section"><summary>{lang === 'es' ? 'Variables disponibles para enlazar al sitio' : 'Site-bindable variables'} ({siteOnly.length})</summary>
      <p className="ob-inspector-note">{lang === 'es' ? 'Definiciones de enlace opcionales. El replay no contiene mediciones para estas variables.' : 'Optional binding definitions. The replay contains no measurements for these variables.'}</p>
      <ul className="ob-inspector-unbound">{siteOnly.map(tag => <li key={tag.tag_id}><i/> {tag.label[lang]} <code>{tag.tag_id}</code> ({tag.unit})</li>)}</ul></details>}

    <section className="ob-inspector-section"><h3>{lang === 'es' ? 'Conexiones de proceso' : 'Process connections'} <small>{relatedStreams.length}</small></h3>
      {relatedStreams.length ? <div className="ob-inspector-streams">{relatedStreams.map((stream) => <div key={stream.id} className={stream.source === asset.id ? 'outgoing' : 'incoming'}><span>{stream.source === asset.id ? 'OUT' : 'IN'}</span><strong>{stream.source === asset.id ? stream.target : stream.source} · {streamMaterialLabel(stream.material, lang)}</strong><b>{formatValue(stream.nominal, lang, 1)} <small>{stream.unit}</small></b>{s.live !== null && <StreamObservation stream={stream} plant={s.plant} live={s.live} now={s.now} lang={lang}/>}<em>{lang === 'es' ? 'Tasa de referencia' : 'Reference rate'}{(stream.water_m3_h ?? 0) > 0 ? ` · ${formatValue(stream.water_m3_h, lang, 1)} m³/h ${lang === 'es' ? 'aporte de agua' : 'water contribution'}` : ''}</em></div>)}</div> : <p className="ob-inspector-empty">{lang === 'es' ? 'No hay corrientes enlazadas en el grafo.' : 'No streams are linked in the graph.'}</p>}
    </section>

    <section className="ob-inspector-section">
      <h3>{lang === 'es' ? 'Evidencia CAOS vinculada' : 'Linked CAOS evidence'} <small>{linkedEngines.length}</small></h3>
      {linkedEngines.length ? linkedEngines.map(record => <article className="ob-inspector-engine" key={record.id}>
        <strong>{record.id}</strong>
        <span>{record.version} · {lang === 'es' && record.provenance_es ? record.provenance_es : record.provenance}</span>
        {record.metrics.filter(metric => !metric.path?.startsWith('contact_sweep.')).map((metric, index) =>
          <small key={`${record.id}-${metric.path ?? metric.label}-${index}`}>
            {lang === 'es' && metric.label_es ? metric.label_es : metric.label}: {formatValue(metric.value, lang)} {metric.unit}
          </small>)}
        {record.id === 'crushdem' && <CrusherContactPlot record={record} />}
        <a href={record.source_url} target="_blank" rel="noreferrer">{lang === 'es' ? 'Abrir fuente' : 'Open source'}</a>
      </article>) : <p className="ob-inspector-empty">{lang === 'es' ? 'No hay artefactos CAOS vinculados directamente a este equipo.' : 'No CAOS artifacts are directly linked to this equipment.'}</p>}
    </section>
    <footer>{s.live === null ? (lang === 'es' ? 'El replay y las tasas de referencia son datos sintéticos; no son mediciones de la planta.' : 'Replay and reference rates are synthetic data; they are not plant measurements.') : (lang === 'es' ? 'Fuente de solo lectura. Calidad, unidad y antigüedad se validan por observación.' : 'Read-only source. Quality, unit and freshness are validated per observation.')}</footer>
  </aside>;
}
