import { useEffect, useMemo, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { AreaModel } from './areas';
import type { ViewState } from './views';
import { EquipmentGlyph } from './EquipmentGlyph';
import { formatValue } from './model';
import { streamMaterialLabel } from './stream-material';
import { StreamObservation } from './StreamObservation';
import { materialStroke } from './process-schematic-routes';
import { siteTopologyPage } from './site-topology-page';

/** A scrollable, directed site flowsheet. Geometry here is schematic, never surveyed. */
export function SiteTopologySchematic({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [streamId, setStreamId] = useState('');
  const [hoveredStreamId, setHoveredStreamId] = useState('');
  const [allRoutes, setAllRoutes] = useState(false);
  const [requestedPage, setPage] = useState(0);
  useEffect(() => () => s.onHoverAsset(null), [s.onHoverAsset]);
  const assets = useMemo(() => [...model.coreAssets, ...model.contextAssets], [model]);
  const pageSize = 24;
  const pages = Math.max(1, Math.ceil(assets.length / pageSize));
  const page = Math.min(requestedPage, pages - 1);
  const selected = model.streams.find(stream => stream.id === streamId);
  const selectStream = (id: string) => {
    setStreamId(id);
    const stream = model.streams.find(item => item.id === id);
    if (stream) setPage(Math.max(0, Math.floor(assets.findIndex(a => a.id === stream.source) / pageSize)));
  };
  const layout = useMemo(() => {
    const core = new Set(model.coreAssets.map(a => a.id));
    if (assets.length <= 12 && model.streams.length <= 24) {
      const incoming = new Set(model.incoming.map(s => s.source));
      const left = model.contextAssets.filter(a => incoming.has(a.id));
      const right = model.contextAssets.filter(a => !incoming.has(a.id));
      const order = ['extraction','stockpiling','crushing','grinding','flotation','leaching','refining','thickening','tailings','utilities'];
      const ordered = [...model.coreAssets].sort((a,b) => order.indexOf(a.stage)-order.indexOf(b.stage) || a.id.localeCompare(b.id));
      const groups = model.scope === 'global'
        ? [0,1,2].map(col => ordered.filter((_,i) => i % 3 === col))
        : [left, model.coreAssets, right];
      const rows = Math.max(1, ...groups.map(g => g.length));
      const w = 250, h = 128, dy = 190;
      const positions = new Map<string, {x:number;y:number}>();
      groups.forEach((group, col) => group.forEach((asset, row) => positions.set(asset.id, {
        x: 28 + col * 420, y: 42 + (row + (rows - group.length) / 2) * dy,
      })));
      return { assets, core, positions, w, h, pinned:new Set<string>(), compact:true, width:1130, height:rows * dy + 34 };
    }
    const pageAssets = siteTopologyPage(assets.map(a => a.id), page, pageSize, selected);
    const byId = new Map(assets.map(a => [a.id, a]));
    const visible = pageAssets.ids.map(id => byId.get(id)!);
    const cols = Math.min(3, Math.max(1, visible.length));
    const w = 220, h = 128, dx = 310, dy = 224, margin = 32;
    const positions = new Map(visible.map((asset, index) => [asset.id, {
      x: margin + index % cols * dx, y: margin + Math.floor(index / cols) * dy,
    }]));
    return { assets: visible, core, positions, w, h, pinned:pageAssets.pinned, compact:false,
      width: margin * 2 + cols * dx - (dx - w) + 44,
      height: margin * 2 + Math.ceil(visible.length / cols) * dy - (dy - h) };
  }, [model, assets, page, selected]);
  const preview = model.streams.find(stream => stream.id === hoveredStreamId);
  const assetName = (id: string) => s.plant.assets.find(asset => asset.id === id)?.name[lang] ?? id;
  const showAll = allRoutes || model.streams.length <= 24;
  const routes = model.streams.filter(stream => layout.positions.has(stream.source) && layout.positions.has(stream.target) &&
    (showAll || stream.id === streamId || stream.source === s.selected || stream.target === s.selected));
  const route = (source: string, target: string, index: number) => {
    const a = layout.positions.get(source), b = layout.positions.get(target);
    if (!a || !b) return {d:'', label:null};
    if (layout.compact) {
      const forward = b.x > a.x, same = a.x === b.x;
      const sideA = forward || same ? 1 : 0, sideB = forward ? 0 : 1;
      const port = (id:string, end:'source'|'target') => {
        const touching = model.streams.flatMap(s => [
          ...(s.source === id ? [s.id + ':source'] : []), ...(s.target === id ? [s.id + ':target'] : []),
        ]).sort();
        const i = touching.indexOf((model.streams[index]?.id ?? '') + ':' + end);
        return (i - (touching.length - 1) / 2) * Math.min(12, 66 / Math.max(1, touching.length - 1));
      };
      const ax = a.x + sideA * layout.w, bx = b.x + sideB * layout.w;
      const ay = a.y + layout.h / 2 + port(source,'source'), by = b.y + layout.h / 2 + port(target,'target');
      const lane = same ? ax + 35 + index % 4 * 14 : (ax + bx) / 2 + (index % 3 - 1) * 13;
      return {d:`M ${ax} ${ay} H ${lane} V ${by} H ${bx}`,
        label:{x:same ? lane + 9 : (ax + bx) / 2, y:ay - 8}};
    }
    const lane = 19 + (index % 4) * 13;
    const ax = a.x + layout.w * .42, bx = b.x + layout.w * .62;
    const ay = a.y + layout.h, by = b.y + layout.h;
    const gutter = layout.width - 22;
    const d = a.y === b.y
      ? `M ${ax} ${ay} V ${ay + lane} H ${bx} V ${by}`
      : `M ${ax} ${ay} V ${ay + lane} H ${gutter} V ${by + lane} H ${bx} V ${by}`;
    return {d, label:null};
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
        {t('Show all connections on this page', 'Mostrar todas las conexiones de esta página')}</label>}
      {pages > 1 && <div><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('Previous', 'Anterior')}</button>
        <span> {page + 1} / {pages} </span><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{t('Next', 'Siguiente')}</button></div>}
    </div>
    <div className="ob-site-stream-preview" aria-label={t('Stream preview', 'Vista previa de corriente')}>
      {preview ? <><strong>{preview.id} · {streamMaterialLabel(preview.material, lang)}</strong>
        <span>{assetName(preview.source)} → {assetName(preview.target)}</span>
        <small>{t('Declared rate', 'Tasa declarada')}: {formatValue(preview.nominal, lang)} {preview.unit} · {t('Unverified', 'Sin verificar')}</small>
        {s.live !== null && <StreamObservation stream={preview} plant={s.plant} live={s.live} now={s.now} lang={lang}/>}</> :
        <small>{t('Hover or focus a connection to preview its evidence.', 'Sitúe el cursor o enfoque una conexión para ver su evidencia.')}</small>}
    </div>
    <div className="ob-site-topology-scroll" tabIndex={0} role="region" aria-label={t('Scrollable site schematic', 'Esquema desplazable')}>
      <svg className={layout.compact ? 'ob-site-compact-svg' : undefined} viewBox={`0 0 ${layout.width} ${layout.height}`}
        width={layout.width} height={layout.height} role="group" aria-label={t('Directed equipment flowsheet', 'Flujograma dirigido')}>
        <defs><marker id="ob-site-topology-arrow" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="9" refX="8" refY="4" orient="auto">
          <path d="M0 0 8 4 0 8z" fill="context-stroke"/></marker></defs>
        {routes.map(stream => {
          const geometry = route(stream.source, stream.target, model.streams.indexOf(stream));
          return <g key={stream.id} className={stream.id === streamId ? 'active' : ''}>
          <path d={geometry.d} className="ob-site-topology-route" style={{stroke:materialStroke(stream.material)}} markerEnd="url(#ob-site-topology-arrow)"/>
          <path d={geometry.d} className="ob-site-topology-hit" role="button" tabIndex={0}
            aria-label={`${stream.id} · ${stream.source} → ${stream.target}`} aria-pressed={streamId === stream.id}
            onMouseEnter={() => setHoveredStreamId(stream.id)} onMouseLeave={() => setHoveredStreamId('')}
            onFocus={() => setHoveredStreamId(stream.id)} onBlur={() => setHoveredStreamId('')}
            onClick={() => selectStream(stream.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault(); selectStream(stream.id);
            } }}>
            <title>{stream.id} · {stream.source} → {stream.target}</title></path>
          {geometry.label && (model.streams.length <= 6 || stream.id === streamId) && <text className="ob-site-route-label" x={geometry.label.x} y={geometry.label.y} textAnchor="middle">
            {stream.id}{stream.nominal !== null ? ` · ${formatValue(stream.nominal,lang,1)} ${stream.unit}` : ''}
          </text>}
        </g>;})}
        {layout.assets.map(asset => {
          const p = layout.positions.get(asset.id)!;
          return <g key={asset.id} transform={`translate(${p.x} ${p.y})`} role="button" tabIndex={0}
            aria-label={`${asset.id} · ${asset.name[lang]}`} aria-pressed={s.selected === asset.id}
            className={`ob-site-topology-node ${s.selected === asset.id ? 'active' : ''} ${layout.core.has(asset.id) ? '' : 'context'} ${layout.pinned.has(asset.id) ? 'linked-endpoint' : ''}`}
            onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)}
            onFocus={() => s.onHoverAsset(asset.id)} onBlur={() => s.onHoverAsset(null)}
            onClick={() => s.onSelect(asset.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onSelect(asset.id); } }}>
            <rect width={layout.w} height={layout.h} rx="9"/>
            <g transform="translate(8 10)"><EquipmentGlyph asset={asset}/></g>
            <text x="104" y="34" className="ob-site-topology-id">{asset.id}</text>
            <text x="104" y="54">{asset.kind}</text>
            <text x="12" y="92" className="ob-site-topology-name">{asset.name[lang].length > 31 ? asset.name[lang].slice(0, 30) + '…' : asset.name[lang]}</text>
            <text x="12" y="114">{layout.pinned.has(asset.id) ? t('Linked endpoint on another page', 'Extremo vinculado en otra página') : layout.core.has(asset.id) ? t('Area equipment', 'Equipo del área') : t('Boundary context', 'Contexto de límite')}</text>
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
