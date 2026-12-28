import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { areaForAsset, buildAreaModel, PLANT_AREAS } from './areas';
import { metricSiteLayout } from './metric-site-layout';
import { SpatialEquipment } from './SpatialEquipment';
import { streamMaterialLabel } from './stream-material';
import { formatValue } from './model';
import type { ViewState } from './views';

/** Operator geometry is drawn at a uniform scale. Reference links are not pipe surveys. */
export function MetricSitePlan({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const model = useMemo(() => buildAreaModel(s.plant, s.scope), [s.plant, s.scope]);
  const layout = useMemo(() => metricSiteLayout(model.coreAssets), [model]);
  const [zoom, setZoom] = useState(1);
  const [showLinks, setShowLinks] = useState(false);
  const [streamId, setStreamId] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const stream = model.streams.find(item => item.id === streamId);
  const selected = s.plant.assets.find(asset => asset.id === s.selected);
  const source = stream && s.plant.assets.find(asset => asset.id === stream.source);
  const target = stream && s.plant.assets.find(asset => asset.id === stream.target);
  const visibleIds = new Set(model.coreAssets.map(asset => asset.id));
  const incoming = new Set(model.incoming.map(item => item.id));
  const outgoing = new Set(model.outgoing.map(item => item.id));
  const assetName = (id: string) => s.plant.assets.find(a => a.id === id)?.name[lang] ?? id;
  const choose = (id: string) => {
    s.onHoverAsset(null);
    const area = areaForAsset(s.plant, id);
    if ((s.scope === 'global' || !visibleIds.has(id)) && area) s.onScopeChange(area, id);
    else s.onSelect(id);
  };
  const centerSelected = () => {
    const point = layout.footprints.find(f => f.asset.id === s.selected)?.center;
    if (!point || !viewport.current || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    viewport.current.scrollTo({ left: point.x / 1200 * box.width - viewport.current.clientWidth / 2,
      top: point.y / 650 * box.height - viewport.current.clientHeight / 2 });
  };
  const links = showLinks ? model.streams : stream ? [stream] : [];
  return <section className="ob-view-surface" aria-label={t('Operator site plan', 'Plano del operador')}>
    <div className="ob-view-content ob-metric-plan">
      <div className="ob-view-caption"><div><span className="ob-eyebrow">{t('OPERATOR GEOMETRY', 'GEOMETRÍA DEL OPERADOR')}</span>
        <h2>{model.area?.name[lang] ?? t('Plant site plan', 'Plano de planta')}</h2></div>
        <span>{s.siteLayout?.site_label} · {t('Unverified', 'Sin verificar')}</span></div>
      {s.scope === 'global' && <nav className="ob-spatial-area-nav" aria-label={t('Plant areas', 'Áreas de planta')}>
        {PLANT_AREAS.map(area => <button type="button" key={area.id} className="ob-plan-area"
          style={{ '--area-color': area.color } as CSSProperties} onClick={() => s.onScopeChange(area.id)}>{area.name[lang]}</button>)}
      </nav>}
      <div className="ob-metric-controls">
        <label>{t('Zoom', 'Ampliación')} <select value={zoom} onChange={e => setZoom(Number(e.target.value))}>
          {[1, 1.5, 2, 3, 4].map(z => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
        </select></label>
        <button type="button" onClick={centerSelected} disabled={!visibleIds.has(s.selected)}>{t('Center selected asset', 'Centrar equipo seleccionado')}</button>
        <label><input type="checkbox" checked={showLinks} onChange={e => setShowLinks(e.target.checked)}/>
          {t('Show reference connections', 'Mostrar conexiones de referencia')}</label>
        <label>{t('Inspect asset', 'Inspeccionar equipo')} <select value={visibleIds.has(s.selected) ? s.selected : ''} onChange={e => choose(e.target.value)}>
          <option value="" disabled>{t('Select an asset', 'Seleccione un equipo')}</option>
          {model.coreAssets.map(a => <option key={a.id} value={a.id}>{a.id} · {a.name[lang]}</option>)}
        </select></label>
        <label>{t('Inspect reference stream', 'Inspeccionar corriente de referencia')} <select value={stream?.id ?? ''} onChange={e => setStreamId(e.target.value)}>
          <option value="">{t('Select a stream', 'Seleccione una corriente')}</option>
          {model.streams.map(item => <option key={item.id} value={item.id}>{item.id} · {item.source} → {item.target}</option>)}
        </select></label>
      </div>
      <p className="ob-note">{t('Footprints use the supplied x/z coordinates and dimensions at a uniform scale. Dashed links show reference connectivity, not surveyed pipe routes. Scroll to pan when zoomed.', 'Las huellas usan coordenadas x/z y dimensiones aportadas a escala uniforme. Las líneas discontinuas muestran conexiones de referencia, sin trazados de tuberías medidos. Desplace el plano al ampliar.')}</p>
      <div className="ob-metric-viewport" ref={viewport} role="region" tabIndex={0} aria-label={t('Scrollable operator site plan', 'Plano del operador desplazable')}>
        <svg ref={svg} className="ob-metric-svg" style={{ width: (zoom * 100) + '%', minWidth: (720 * zoom) + 'px' }}
          viewBox="0 0 1200 650" role="group" aria-label={t('Metric equipment footprints', 'Huellas métricas de equipos')}>
          <defs><pattern id="ob-metric-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M32 0H0V32" fill="none" stroke="var(--ob-grid, #8799a6)" strokeWidth=".6" opacity=".4"/>
          </pattern><clipPath id="ob-metric-clip"><rect width="1200" height="650"/></clipPath></defs>
          <rect width="1200" height="650" fill="url(#ob-metric-grid)"/>
          <g clipPath="url(#ob-metric-clip)">
            {links.map(link => {
              const a = s.plant.assets.find(item => item.id === link.source), b = s.plant.assets.find(item => item.id === link.target);
              if (!a || !b) return null;
              const p = layout.project(a.position[0], a.position[2]), q = layout.project(b.position[0], b.position[2]);
              return <line key={link.id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={link.id === stream?.id ? '#df8438' : '#648da1'}
                strokeWidth={link.id === stream?.id ? 3 : 1.5} strokeDasharray="6 5" opacity=".8"/>;
            })}
            {layout.footprints.map(({ asset, rect }) => <g key={asset.id} data-metric-footprint={asset.id}>
              <rect {...rect} fill={asset.id === s.selected ? '#e4a341' : '#829aa5'} fillOpacity=".6"
                stroke={asset.id === s.selected ? '#c46a17' : '#476779'} strokeWidth="1" vectorEffect="non-scaling-stroke"
                onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)}
                onClick={() => choose(asset.id)}><title>{asset.id} · {asset.name[lang]}</title></rect>
              {rect.width > 32 && rect.height > 24 && <g transform={'translate(' + (rect.x + rect.width / 2) + ' ' + (rect.y + rect.height / 2) + ')'} pointerEvents="none">
                <SpatialEquipment asset={asset} width={rect.width * .85} height={rect.height * .85}/></g>}
            </g>)}
            {layout.footprints.filter(f => f.label).map(({ asset, center, label }) => <g key={asset.id} className="ob-metric-label"
              role="button" tabIndex={0} aria-label={asset.id + ' ' + asset.name[lang]} aria-pressed={asset.id === s.selected}
              onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)}
              onFocus={() => s.onHoverAsset(asset.id)} onBlur={() => s.onHoverAsset(null)}
              onClick={() => choose(asset.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(asset.id); } }}>
              <line x1={center.x} y1={center.y} x2={label!.x} y2={label!.y} stroke="#678494" strokeWidth="1" pointerEvents="none"/>
              <rect x={label!.x - Math.max(48, asset.id.length * 9 + 16) / 2} y={label!.y - 12}
                width={Math.max(48, asset.id.length * 9 + 16)} height="24" rx="4"/>
              <text x={label!.x} y={label!.y + 5} textAnchor="middle">{asset.id}</text>
            </g>)}
          </g>
        </svg>
      </div>
      {selected && <p className="ob-note">{selected.id} · {selected.name[lang]} · X {selected.position[0]} m · Z {selected.position[2]} m ·
        {' '}{t('Footprint', 'Huella')} {selected.size[0]} × {selected.size[2]} m</p>}
      {stream && source && target && <div className="ob-note" role="status">{stream.id} · {source.id} {source.name[lang]} → {target.id} {target.name[lang]} ·
        {' '}{streamMaterialLabel(stream.material, lang)} · {formatValue(stream.nominal, lang, 1)} {stream.unit} ·
        {' '}{t('Authored reference rate', 'Tasa de referencia elaborada')}</div>}
      <details className="ob-metric-streams">
        <summary>{t('Process streams and boundaries', 'Corrientes y límites de proceso')} · {model.streams.length}</summary>
        <div className="ob-site-flow-table-scroll" role="region" tabIndex={0} aria-label={t('Reference stream table', 'Tabla de corrientes de referencia')}>
          <table className="ob-site-flow-table"><thead><tr>
            <th>{t('Direction', 'Dirección')}</th><th>{t('From', 'Origen')}</th><th>{t('To', 'Destino')}</th>
            <th>{t('Material', 'Material')}</th><th>{t('Reference rate', 'Tasa de referencia')}</th><th>ID</th>
          </tr></thead><tbody>{model.streams.map(item => <tr key={item.id}>
            <td>{incoming.has(item.id) ? t('In', 'Entrada') : outgoing.has(item.id) ? t('Out', 'Salida') : t('Internal', 'Interna')}</td>
            <td><button type="button" className="ob-site-flow-asset" onClick={() => choose(item.source)}>{item.source} · {assetName(item.source)}</button></td>
            <td><button type="button" className="ob-site-flow-asset" onClick={() => choose(item.target)}>{item.target} · {assetName(item.target)}</button></td>
            <td>{streamMaterialLabel(item.material, lang)}</td><td>{formatValue(item.nominal, lang, 1)} {item.unit}</td>
            <td><button type="button" className="ob-site-flow-select" aria-pressed={streamId === item.id}
              onClick={() => setStreamId(item.id)}>{item.id}</button></td>
          </tr>)}</tbody></table>
        </div>
      </details>
    </div>
  </section>;
}
