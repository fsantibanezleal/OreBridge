import { useMemo, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import { availablePlantAreas, type AreaId } from './areas';
import type { ViewState } from './views';
import { formatValue } from './model';
import { StreamObservation } from './StreamObservation';
import { streamMaterialLabel } from './stream-material';
import { EquipmentGlyph } from './EquipmentGlyph';
import { materialStroke } from './process-schematic-routes';

/** Area-level view of the configured graph, with exact streams available for inspection. */
export function SiteAreaMap({ s, onPreview }: { s: ViewState; onPreview?: (id: AreaId | null) => void }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [selected, setSelected] = useState('');
  const graph = useMemo(() => {
    const areas = availablePlantAreas(s.plant).filter(a => a.id !== 'water-balance');
    const owner = new Map(areas.flatMap(a => a.assetIds.map(id => [id, a.id] as const)));
    const groups = new Map<string, { source: AreaId; target: AreaId; streams: typeof s.plant.streams }>();
    for (const stream of s.plant.streams) {
      const source = owner.get(stream.source), target = owner.get(stream.target);
      if (!source || !target || source === target) continue;
      const key = source + '->' + target;
      const group = groups.get(key) ?? { source, target, streams: [] };
      group.streams.push(stream); groups.set(key, group);
    }
    const positions = new Map(areas.map((a, i) => {
      const slot = areas.length === 4 && i === 3 ? 4 : i;
      return [a.id, {x:24 + slot % 3 * 360, y:28 + Math.floor(slot / 3) * 254}] as const;
    }));
    return { areas, groups:[...groups.entries()], positions };
  }, [s.plant]);
  const stream = s.plant.streams.find(item => item.id === selected);
  const water = availablePlantAreas(s.plant).find(a => a.id === 'water-balance');
  const rows = Math.max(1, Math.ceil(graph.areas.length / 3));
  return <section className="ob-site-topology" aria-label={t('Operator plant area map', 'Mapa de áreas del operador')}>
    <div className="ob-section-title"><h3>{t('Plant area connections', 'Conexiones entre áreas')}</h3>
      <span>{graph.areas.length} {t('process areas', 'áreas de proceso')} · {graph.groups.length} {t('directed transfers', 'transferencias dirigidas')}</span></div>
    <p>{t('Operator topology · unverified. Open an area for equipment detail or inspect an individual transfer.',
      'Topología del operador · sin verificar. Abra un área para ver equipos o inspeccione una transferencia.')}</p>
    <div className="ob-site-topology-scroll" tabIndex={0} role="region" aria-label={t('Scrollable area map', 'Mapa de áreas desplazable')}>
      <svg className="ob-site-map-svg" viewBox={`0 0 1100 ${rows * 254 + 28}`} width="1100" height={rows * 254 + 28} role="group" aria-label={t('Directed plant areas', 'Áreas de planta dirigidas')}>
        <defs><marker id="ob-site-area-arrow" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="9" refX="8" refY="4" orient="auto"><path d="M0 0 8 4 0 8z" fill="context-stroke"/></marker></defs>
        {graph.groups.map(([key, group], i) => {
          const a = graph.positions.get(group.source)!, b = graph.positions.get(group.target)!;
          const adjacent = a.y === b.y && Math.abs(a.x - b.x) < 400;
          const forward = b.x > a.x, offset = (i % 3 - 1) * 15;
          const ax = a.x + 110 + offset, bx = b.x + 150 + offset;
          const lane = 163 + i % 5 * 13, gutter = 1070 - i % 5 * 9;
          const vertical = a.x === b.x && Math.abs(a.y - b.y) < 300;
          const d = vertical
            ? `M ${a.x+130+offset} ${a.y+(b.y>a.y?144:0)} V ${b.y+(b.y>a.y?0:144)}`
            : adjacent
            ? `M ${a.x+(forward?260:0)} ${a.y+78+offset} H ${(a.x+b.x+260)/2+offset} V ${b.y+78+offset} H ${b.x+(forward?0:260)}`
            : `M ${ax} ${a.y+144} V ${a.y+lane} H ${gutter} V ${b.y+lane} H ${bx} V ${b.y+144}`;
          const color = group.streams.every(s => materialStroke(s.material) === materialStroke(group.streams[0].material))
            ? materialStroke(group.streams[0].material) : '#788795';
          return <g key={key} className={group.streams.some(item => item.id === selected) ? 'active' : ''}>
            <path d={d} className="ob-site-topology-route" style={{stroke:color}} markerEnd="url(#ob-site-area-arrow)"/>
            <path d={d} className="ob-site-topology-hit" onClick={() => setSelected(group.streams[0].id)}>
              <title>{key} · {group.streams.length} {t('streams','corrientes')}</title></path></g>;
        })}
        {graph.areas.map(area => {
          const p = graph.positions.get(area.id)!;
          return <g key={area.id} transform={`translate(${p.x} ${p.y})`} className="ob-site-topology-node"
            role="button" tabIndex={0} aria-label={area.name[lang]}
            onMouseEnter={() => onPreview?.(area.id)} onMouseLeave={() => onPreview?.(null)}
            onFocus={() => onPreview?.(area.id)} onBlur={() => onPreview?.(null)}
            onClick={() => s.onScopeChange(area.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onScopeChange(area.id); } }}>
            <rect width="260" height="144" rx="4"/><path d="M0 2 H260" stroke={area.color} strokeWidth="4" fill="none"/>
            <text x="13" y="28" className="ob-site-topology-name">{area.name[lang]}</text>
            <text x="13" y="47">{area.assetIds.length} {t('assets', 'equipos')} · {t('open area', 'abrir área')} →</text>
            {area.assetIds.slice(0,3).map((id,i) => {
              const asset=s.plant.assets.find(a=>a.id===id)!;
              return <g key={id} transform={`translate(${14+i*76} 58)`}><EquipmentGlyph asset={asset} compact/>
                <text x="29" y="62" textAnchor="middle" className="ob-site-topology-id">{id}</text></g>;
            })}</g>;
        })}
      </svg>
    </div>
    <div className="ob-site-topology-controls">
      {water && <button type="button" onClick={() => s.onScopeChange(water.id)}>{water.name[lang]}</button>}
      <label>{t('Inspect stream', 'Inspeccionar corriente')} <select value={selected} onChange={e => setSelected(e.target.value)}>
        <option value="">{t('Select a stream', 'Seleccione una corriente')}</option>
        {s.plant.streams.map(item => <option key={item.id} value={item.id}>{item.id} · {item.source} → {item.target}</option>)}
      </select></label>
    </div>
    {stream && <div className="ob-schematic-stream-detail"><div><strong>{stream.id} · {streamMaterialLabel(stream.material, lang)}</strong>
      <span>{stream.source} → {stream.target} · {formatValue(stream.nominal,lang)} {stream.unit}</span>
      <small>{t('Declared rate · unverified', 'Tasa declarada · sin verificar')}</small></div>
      {s.live !== null && <StreamObservation stream={stream} plant={s.plant} live={s.live} now={s.now} lang={lang}/>}
      {[stream.source,stream.target].map((id,i) => <button key={i} type="button" onClick={() => {
        const area = graph.areas.find(a => a.assetIds.includes(id)); if (area) s.onScopeChange(area.id,id);
      }}>{id}</button>)}</div>}
  </section>;
}
