import { useMemo, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { AreaModel } from './areas';
import type { ViewState } from './views';
import { EquipmentGlyph } from './EquipmentGlyph';
import { formatValue } from './model';
import { streamMaterialLabel } from './stream-material';
import { StreamObservation } from './StreamObservation';

/** A scrollable, directed site flowsheet. Geometry here is schematic, never surveyed. */
export function SiteTopologySchematic({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [streamId, setStreamId] = useState('');
  const [allRoutes, setAllRoutes] = useState(false);
  const [requestedPage, setPage] = useState(0);
  const assets = useMemo(() => [...model.coreAssets, ...model.contextAssets], [model]);
  const pageSize = 24;
  const pages = Math.max(1, Math.ceil(assets.length / pageSize));
  const page = Math.min(requestedPage, pages - 1);
  const selectStream = (id: string) => {
    setStreamId(id);
    const stream = model.streams.find(item => item.id === id);
    if (stream) setPage(Math.max(0, Math.floor(assets.findIndex(a => a.id === stream.source) / pageSize)));
  };
  const layout = useMemo(() => {
    const core = new Set(model.coreAssets.map(a => a.id));
    const visible = assets.slice(page * pageSize, (page + 1) * pageSize);
    const cols = Math.min(3, Math.max(1, visible.length));
    const w = 220, h = 128, dx = 310, dy = 224, margin = 32;
    const positions = new Map(visible.map((asset, index) => [asset.id, {
      x: margin + index % cols * dx, y: margin + Math.floor(index / cols) * dy,
    }]));
    return { assets: visible, core, positions, w, h,
      width: margin * 2 + cols * dx - (dx - w) + 44,
      height: margin * 2 + Math.ceil(visible.length / cols) * dy - (dy - h) };
  }, [model, assets, page]);
  const selected = model.streams.find(stream => stream.id === streamId);
  const showAll = allRoutes || model.streams.length <= 24;
  const routes = model.streams.filter(stream => layout.positions.has(stream.source) && layout.positions.has(stream.target) &&
    (showAll || stream.id === streamId || stream.source === s.selected || stream.target === s.selected));
  const route = (source: string, target: string, index: number) => {
    const a = layout.positions.get(source), b = layout.positions.get(target);
    if (!a || !b) return '';
    const lane = 19 + (index % 4) * 13;
    const ax = a.x + layout.w * .42, bx = b.x + layout.w * .62;
    const ay = a.y + layout.h, by = b.y + layout.h;
    const gutter = layout.width - 22;
    return a.y === b.y
      ? `M ${ax} ${ay} V ${ay + lane} H ${bx} V ${by}`
      : `M ${ax} ${ay} V ${ay + lane} H ${gutter} V ${by + lane} H ${bx} V ${by}`;
  };
  return <section className="ob-site-topology" aria-label={t('Operator site process schematic', 'Esquema de proceso del sitio')}>
    <div className="ob-section-title"><h3>{t('Site process connections', 'Conexiones de proceso del sitio')}</h3>
      <span>{model.coreAssets.length} {t('in-area assets', 'equipos internos')} · {model.streams.length} {t('directed streams', 'corrientes dirigidas')}</span></div>
    <p>{t('Operator-supplied topology · unverified. Scroll to inspect. Select equipment or a stream for its evidence.',
      'Topología del operador · sin verificar. Deslice para explorar. Seleccione equipos o corrientes para ver su evidencia.')}</p>
    <div className="ob-site-topology-controls">
      <label>{t('Inspect stream', 'Inspeccionar corriente')} <select value={streamId} onChange={e => selectStream(e.target.value)}>
        <option value="">{t('Select a stream', 'Seleccione una corriente')}</option>
        {model.streams.map(stream => <option key={stream.id} value={stream.id}>{stream.id} · {stream.source} → {stream.target}</option>)}
      </select></label>
      {model.streams.length > 24 && <label><input type="checkbox" checked={allRoutes} onChange={e => setAllRoutes(e.target.checked)}/>
        {t('Show all connections', 'Mostrar todas las conexiones')}</label>}
      {pages > 1 && <div><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Previous', 'Anterior')}</button>
        <span> {page + 1} / {pages} </span><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t('Next', 'Siguiente')}</button></div>}
    </div>
    <div className="ob-site-topology-scroll" tabIndex={0} role="region" aria-label={t('Scrollable site schematic', 'Esquema desplazable')}>
      <svg width={layout.width} height={layout.height} role="group" aria-label={t('Directed equipment flowsheet', 'Flujograma dirigido')}>
        <defs><marker id="ob-site-topology-arrow" markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto">
          <path d="M0 0 8 4 0 8z" fill="context-stroke"/></marker></defs>
        {routes.map((stream, index) => <g key={stream.id} className={stream.id === streamId ? 'active' : ''}>
          <path d={route(stream.source, stream.target, index)} className="ob-site-topology-route" markerEnd="url(#ob-site-topology-arrow)"/>
          <path d={route(stream.source, stream.target, index)} className="ob-site-topology-hit" onClick={() => selectStream(stream.id)}>
            <title>{stream.id} · {stream.source} → {stream.target}</title></path>
        </g>)}
        {layout.assets.map(asset => {
          const p = layout.positions.get(asset.id)!;
          return <g key={asset.id} transform={`translate(${p.x} ${p.y})`} role="button" tabIndex={0}
            aria-label={`${asset.id} · ${asset.name[lang]}`} aria-pressed={s.selected === asset.id}
            className={`ob-site-topology-node ${s.selected === asset.id ? 'active' : ''} ${layout.core.has(asset.id) ? '' : 'context'}`}
            onClick={() => s.onSelect(asset.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onSelect(asset.id); } }}>
            <rect width={layout.w} height={layout.h} rx="9"/>
            <g transform="translate(8 13)"><EquipmentGlyph asset={asset}/></g>
            <text x="104" y="35" className="ob-site-topology-id">{asset.id}</text>
            <text x="104" y="55">{asset.kind}</text>
            <text x="12" y="88" className="ob-site-topology-name">{asset.name[lang].length > 31 ? asset.name[lang].slice(0, 30) + '…' : asset.name[lang]}</text>
            <text x="12" y="111">{layout.core.has(asset.id) ? t('Area equipment', 'Equipo del área') : t('Boundary context', 'Contexto de límite')}</text>
            <title>{asset.name[lang]} · {asset.description[lang]}</title>
          </g>;
        })}
      </svg>
    </div>
    {selected && <div className="ob-schematic-stream-detail">
      <div><strong>{selected.id} · {streamMaterialLabel(selected.material, lang)}</strong>
        <span>{selected.source} → {selected.target} · {formatValue(selected.nominal, lang)} {selected.unit}</span>
        <small>{t('Declared rate · unverified', 'Tasa declarada · sin verificar')} · {t('Delay', 'Retardo')}: {formatValue(selected.delay_s, lang)} s</small></div>
      {s.live !== null && <StreamObservation stream={selected} plant={s.plant} live={s.live} now={s.now} lang={lang}/>}
      <div>{[selected.source, selected.target].map((id, i) => <button type="button" key={i} onClick={() => {
        setPage(Math.max(0, Math.floor(assets.findIndex(a => a.id === id) / pageSize))); s.onSelect(id);
      }}>{id}</button>)}</div>
    </div>}
  </section>;
}
