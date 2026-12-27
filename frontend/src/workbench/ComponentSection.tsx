import { useShellLang } from '@fasl-work/caos-app-shell';
import type { ViewState } from './views';
import { assetState, channelIndices, formatValue, liveValue, snapshotValue } from './model';
import { MillChargeAngles } from './MillChargeAngles';

const SOURCE = 'https://www.metso.com/globalassets/insights/ebooks/ebook-mill-liners-4491-01-2022-en-cns-lores.pdf';

/** Engineering section for the authored SAG mill asset. Geometry is explanatory and not to scale or a plant survey. */
export function ComponentSection({ s, showSource = true, showReading = true }: { s: ViewState; showSource?: boolean; showReading?: boolean }) {
  const lang = useShellLang();
  const mill = s.plant.assets.find((asset) => asset.id === s.selected);
  if (!mill || mill.kind !== 'mill') return <section className="ob-component-section ob-fill" aria-label={lang === 'es' ? 'Sección del componente' : 'Component section'}>
    <p className="ob-component-empty">{lang === 'es' ? 'Seleccione un molino del área de molienda para inspeccionar su sección de referencia.' : 'Select a mill in the grinding area to inspect its reference section.'}</p>
  </section>;
  const channel = channelIndices(s.trace, mill.id)[0];
  const liveRecord = s.live?.find((record) => record.asset_id === mill.id && liveValue(record, s.now, s.plant) !== null);
  const reading = s.live !== null ? liveRecord ? liveValue(liveRecord, s.now, s.plant) : null : channel === undefined ? null : snapshotValue(s.trace, s.step, s.method, channel);
  const unit = s.live !== null ? liveRecord?.unit : s.trace.channels[channel ?? -1]?.unit;
  const status = assetState(mill, s.trace, s.step, s.method, s.live, s.now, s.plant);
  const incoming = s.plant.streams.filter((stream) => stream.target === mill.id);
  const outgoing = s.plant.streams.filter((stream) => stream.source === mill.id);
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const reference = mill.id === 'SAG' ? s.engines.records.find(r => r.id === 'milldem' && r.asset_id === mill.id) : undefined;

  return <section className="ob-component-section ob-fill" aria-label={t('Mill engineering section', 'Sección de ingeniería del molino')} data-component-section={mill.id}>
    <header className="ob-component-heading"><div><span className="ob-eyebrow">{t('REFERENCE SECTION · NOT TO SCALE', 'SECCIÓN DE REFERENCIA · NO A ESCALA')}</span><h2><code>{mill.id}</code> · {mill.name[lang]}</h2><p>{mill.id === 'SAG'
      ? t('Lifters raise the ore and grinding-media charge; the lifted charge then falls and cascades through the mill.', 'Los levantadores elevan la carga de mineral y medios de molienda; luego la carga cae y fluye en cascada dentro del molino.')
      : mill.id === 'BAL'
        ? t('The ball mill reduces particle size through impact and abrasion of the steel-media charge.', 'El molino de bolas reduce el tamaño de partículas mediante impacto y abrasión de los medios de acero.')
        : t('The regrind stage reduces the size of cleaner concentrate before it returns to flotation.', 'La remolienda reduce el tamaño del concentrado de limpieza antes de su retorno a flotación.')}</p></div>
      {showReading && <div className={`ob-component-reading ${status}`}><span>{liveRecord?.tag_id ?? (channel === undefined ? t('BOUND CHANNEL', 'CANAL ENLAZADO') : s.trace.channels[channel]?.id)}</span><strong>{reading === null ? t('No valid reading', 'Sin lectura válida') : `${formatValue(reading, lang)} ${unit ?? ''}`}</strong><small>{s.live === null ? t('Synthetic replay', 'Replay sintético') : liveRecord ? t('Read-only gateway observation', 'Observación de gateway de solo lectura') : t('No accepted observation for this asset', 'Sin observación aceptada para este equipo')}</small></div>}</header>
    {mill.id !== 'SAG' ? <OtherMillDrawing regrind={mill.id === 'RGM'} /> :
    <div className="ob-component-drawing-wrap"><svg className="ob-component-drawing" viewBox="0 0 1120 500" role="img" aria-label={t('Reference mill cross section with shell, liners, lifters and charge', 'Corte de referencia del molino con carcasa, revestimientos, levantadores y carga')}>
      <defs><linearGradient id="sag-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-surface-2)"/><stop offset="1" stopColor="var(--color-surface)"/></linearGradient><linearGradient id="sag-charge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--color-accent-soft)"/><stop offset="1" stopColor="var(--color-accent)" stopOpacity=".56"/></linearGradient><marker id="sag-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="var(--color-accent)"/></marker></defs>
      <path className="ob-sag-trunnion" d="M122 250H233M887 250H998"/><circle className="ob-sag-shell" cx="560" cy="250" r="197"/><path className="ob-sag-opening" d="M560 250L560 53A197 197 0 0 1 718 132L560 250Z"/>
      <path className="ob-sag-charge" d="M380 327C394 254 441 203 503 168C566 132 625 104 687 114C719 164 725 201 717 240C706 294 672 337 623 365C545 408 439 394 380 327Z"/>
      {[0,1,2,3,4,5,6,7,8,9,10,11].map((n)=>{const a=(n*30-135)*Math.PI/180;const x1=560+174*Math.cos(a),y1=250+174*Math.sin(a),x2=560+194*Math.cos(a),y2=250+194*Math.sin(a);return <g key={n}><line className="ob-sag-liner" x1={x1} y1={y1} x2={x2} y2={y2}/><circle className="ob-sag-lifter" cx={x2} cy={y2} r="7"/></g>;})}
      {[0,1,2,3,4,5,6,7,8].map((n)=><circle key={n} className="ob-sag-media" cx={430+(n%4)*54+(Math.floor(n/4)%2)*20} cy={274+Math.floor(n/4)*39} r={n%3===0?7:5}/>)}
      <path className="ob-sag-rotation" d="M454 62A202 202 0 0 1 736 132" markerEnd="url(#sag-arrow)"/>
      <g className="ob-sag-label"><path d="M403 87L290 38H110"/><text x="16" y="34">{t('Feed trunnion', 'Muñón de alimentación')}</text><path d="M694 393L810 456H1005"/><text x="822" y="484">{t('Discharge end', 'Extremo de descarga')}</text><path d="M427 352L290 422H128"/><text x="16" y="438">{t('Ore + media charge', 'Carga de mineral + medios')}</text><path d="M694 177L817 103H1008"/><text x="824" y="91">{t('Lifter bars', 'Levantadores')}</text><path d="M560 62V22H767"/><text x="777" y="27">{t('Liner plates', 'Placas de revestimiento')}</text></g>
      <text className="ob-sag-center-note" x="560" y="471" textAnchor="middle">{t('Charge motion is a reference explanation; no mill speed or geometry is inferred.', 'El movimiento de carga es una explicación de referencia; no se infiere velocidad ni geometría del molino.')}</text>
    </svg></div>}
    {showSource && reference && <MillChargeAngles record={reference} />}
    <div className="ob-component-boundaries"><section><span className="ob-eyebrow">{t('FEED BOUNDARY', 'LÍMITE DE ALIMENTACIÓN')}</span>{incoming.length ? incoming.map((stream) => <p key={stream.id}><strong>{stream.source}</strong> · {formatValue(stream.nominal, lang, 1)} {stream.unit}<small>{t('Authored reference rate', 'Tasa de referencia declarada')}</small></p>) : <p>{t('No authored incoming stream', 'No hay corriente de entrada declarada')}</p>}</section><section><span className="ob-eyebrow">{t('PRODUCT BOUNDARY', 'LÍMITE DE PRODUCTO')}</span>{outgoing.length ? outgoing.map((stream) => <p key={stream.id}><strong>{stream.target}</strong> · {formatValue(stream.nominal, lang, 1)} {stream.unit}<small>{t('Authored reference rate', 'Tasa de referencia declarada')}</small></p>) : <p>{t('No authored outgoing stream', 'No hay corriente de salida declarada')}</p>}</section>{showSource && <a href={SOURCE} target="_blank" rel="noreferrer">{t('Geometry basis: Metso mill-liner design guide', 'Base geométrica: guía de diseño de revestimientos Metso')}</a>}</div>
  </section>;
}

/** Explanatory longitudinal sections. Dimensions and media positions are illustrative. */
function OtherMillDrawing({ regrind }: { regrind: boolean }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const left = regrind ? 250 : 220, right = regrind ? 870 : 900;
  const media = Array.from({ length: regrind ? 90 : 48 }, (_, i) => {
    const columns = regrind ? 18 : 12;
    return { x: left + 24 + (i % columns) * (right - left - 48) / columns,
      y: 305 - Math.floor(i / columns) * (regrind ? 12 : 18), r: regrind ? 5 : 8 };
  });
  return <div className="ob-component-drawing-wrap"><svg className="ob-component-drawing" viewBox="0 0 1120 500"
    role="img" aria-label={t('Illustrative longitudinal mill section', 'Sección longitudinal ilustrativa del molino')}>
    <defs>
      <linearGradient id="sag-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-surface-2)"/><stop offset="1" stopColor="var(--color-surface)"/></linearGradient>
      <linearGradient id="sag-charge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--color-accent-soft)"/><stop offset="1" stopColor="var(--color-accent)" stopOpacity=".56"/></linearGradient>
    </defs>
    <path className="ob-sag-trunnion" d={`M95 235 H${left} M${right} 235 H1025`} />
    <path className="ob-sag-shell" d={`M${left} 125 H${right} Q${right + 42} 235 ${right} 345 H${left} Q${left - 42} 235 ${left} 125Z`} />
    <path className="ob-sag-charge" d={`M${left + 8} 260 Q560 245 ${right - 8} 266 L${right} 333 H${left}Z`} />
    {Array.from({ length: 18 }, (_, i) => <g key={i}>
      <path className="ob-sag-liner" d={`M${left + i * (right-left)/18} 130 v18 M${left + i * (right-left)/18} 322 v18`} />
    </g>)}
    {media.map((m, i) => <circle key={i} className="ob-sag-media" cx={m.x} cy={m.y} r={m.r} />)}
    {[left + 36, right - 36].map(x => <path key={x} className="ob-sag-trunnion" d={`M${x - 22} 352 H${x + 22} L${x + 40} 400 H${x - 40}Z`} />)}
    <g className="ob-sag-label">
      <path d={`M${left + 60} 125 L310 58 H130`} /><text x="20" y="49">{t('Lined shell', 'Carcasa revestida')}</text>
      <path d="M115 235 L86 175 H20" /><text x="20" y="163">{t('Feed end', 'Entrada')}</text>
      <path d="M1000 235 L1030 175 H1100" /><text x="1100" y="163" textAnchor="end">{t('Discharge end', 'Descarga')}</text>
      <path d="M560 275 V410 H730" /><text x="740" y="417">{t('Grinding media and slurry', 'Medios de molienda y pulpa')}</text>
    </g>
    <text className="ob-sag-center-note" x="560" y="475" textAnchor="middle">{t('Illustrative longitudinal section · not a surveyed geometry', 'Sección longitudinal ilustrativa · sin geometría de levantamiento')}</text>
  </svg></div>;
}
