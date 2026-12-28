import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { Asset, Plant, Stream } from '../lib/contract.types';
import { aggregateWaterRoutes, availablePlantAreas, plantAreas, AreaId, AreaModel, PLANT_AREAS, PlantScope, areaForAsset, buildAreaModel } from './areas';
import { EquipmentGlyph } from './EquipmentGlyph';
import { fitWaterTransferSitePlan, spatialEnvelope, spatialPositions, sitePlanAssetBox, sitePlanTransferRoute, waterTransferNetwork, withinSitePlanFrame } from './site-plan-spatial';
import { SpatialEquipment } from './SpatialEquipment';
import type { ViewState } from './views';
import { assetReading, assetState, formatValue, liveValue } from './model';
import { fitAreaSitePlan, labelRect, placeDiagramLabel, placeRouteBadge, routeOrthogonalPath, type DiagramPoint, type DiagramRect } from './diagram-layout';
import { flotationInternalRoute, flotationCleanerBoundary, materialStroke, boundaryPortOffsets, leachRecycleRoute, toggleStreamSelection } from './process-schematic-routes';
import { streamMaterialLabel } from './stream-material';
import { AREA_GUIDE } from './area-content';
import { LiveBalances } from './LiveBalances';
import { AlarmPanel } from './AlarmPanel';
import { routeGlobalOverview } from './global-overview-routing';
import { MetricSitePlan } from './MetricSitePlan';
import { StreamObservation } from './StreamObservation';
import { SiteTopologySchematic } from './SiteTopologySchematic';
import { SiteAreaMap } from './SiteAreaMap';

const W = 1480;
const H = 760;
type XY = { x: number; y: number };

function AtlasFrame({ s, title, children }: { s: ViewState; title: { en: string; es: string }; children: ReactNode }) {
  const lang = useShellLang();
  return <section className="ob-view-surface" aria-label={title[lang]} data-source={s.live === null ? 'synthetic' : 'read-only'}>
    <div className="ob-view-content">{children}</div>
  </section>;
}

const DETAIL_LAYOUT: Partial<Record<AreaId, Record<string, XY>>> = {
  'mine-extraction': { PIT:{x:390,y:380}, SHV:{x:650,y:380}, TRK:{x:910,y:380} },
  'crushing-stockpiling': { ROM:{x:300,y:380}, CV1:{x:520,y:380}, CR1:{x:740,y:380}, SC1:{x:990,y:250}, CR2:{x:990,y:510} },
  grinding: { BIN:{x:300,y:300}, SAG:{x:550,y:300}, MOT:{x:550,y:550}, PU1:{x:800,y:300}, CY1:{x:1080,y:300}, BAL:{x:800,y:550} },
  flotation: { FL1:{x:420,y:360}, FL2:{x:820,y:220}, RGM:{x:820,y:500} },
  'leach-sx-ew': { HEP:{x:330,y:230}, LCH:{x:330,y:520}, PLS:{x:560,y:375}, SX1:{x:780,y:280}, SX2:{x:990,y:280}, EW1:{x:1160,y:280}, CAT:{x:1160,y:530}, RAF:{x:780,y:530} },
  'thickening-filtration': { CTH:{x:430,y:380}, FIL:{x:740,y:380}, CON:{x:1050,y:380} },
  'water-balance': {
    MWT:{x:155,y:190}, PWT:{x:389,y:190}, PU2:{x:623,y:190}, PU1:{x:857,y:190}, CY1:{x:1091,y:190}, SAG:{x:1325,y:190},
    BAL:{x:155,y:330}, FL1:{x:389,y:330}, FL2:{x:623,y:330}, RGM:{x:857,y:330}, CTH:{x:1091,y:330}, TTH:{x:1325,y:330},
    HEP:{x:155,y:470}, LCH:{x:389,y:470}, PLS:{x:623,y:470}, SX1:{x:857,y:470}, SX2:{x:1091,y:470}, EW1:{x:1325,y:470},
    RAF:{x:389,y:610}, TSF:{x:623,y:610}, FIL:{x:857,y:610}, CON:{x:1091,y:610},
  },
  tailings: { TTH:{x:430,y:380}, TSF:{x:800,y:380}, MON:{x:1120,y:260} },
  utilities: { MWT:{x:330,y:230}, PWT:{x:660,y:230}, PU2:{x:990,y:230}, ACD:{x:330,y:520}, SUB:{x:660,y:520} },
};

const areaName = (scope: PlantScope, lang: string) => scope === 'global'
  ? lang === 'es' ? 'Planta completa' : 'Whole plant'
  : PLANT_AREAS.find((area) => area.id === scope)?.name[lang === 'es' ? 'es' : 'en'] ?? scope;

function sortedFallback(model: AreaModel, asset: Asset, index: number): XY {
  const core = model.coreAssets;
  const minX = Math.min(...core.map((item) => item.position[0]));
  const maxX = Math.max(...core.map((item) => item.position[0]));
  const minZ = Math.min(...core.map((item) => item.position[2]));
  const maxZ = Math.max(...core.map((item) => item.position[2]));
  const spanX = Math.max(1, maxX - minX), spanZ = Math.max(1, maxZ - minZ);
  if (!model.coreAssets.some((item) => item.id === asset.id)) {
    const incoming = model.incoming.some((edge) => edge.source === asset.id);
    return { x: incoming ? 100 : 1370, y: 175 + (index % 4) * 145 };
  }
  const sameColumn = core.filter((item) => Math.abs(item.position[0] - asset.position[0]) < spanX * .12);
  const offset = sameColumn.findIndex((item) => item.id === asset.id);
  return { x: 210 + ((asset.position[0] - minX) / spanX) * 1050, y: 195 + ((asset.position[2] - minZ) / spanZ) * 365 + offset * 28 };
}

function layoutFor(model: AreaModel): Map<string, XY> {
  const manual = model.scope === 'global' ? undefined : DETAIL_LAYOUT[model.scope];
  const positions = new Map<string, XY>();
  model.coreAssets.forEach((asset, index) => {
    positions.set(asset.id, manual?.[asset.id] ?? sortedFallback(model, asset, index));
  });
  return positions;
}

interface SitePlanBoundaryPort {
  stream: Stream;
  direction: 'in' | 'out';
  externalAssetId: string;
  rect: DiagramRect;
}

interface SitePlanStreamRoute {
  stream: Stream;
  direction: 'in' | 'out' | 'area';
  sourceAssetId: string | null;
  targetAssetId: string | null;
  points: DiagramPoint[];
  badge: DiagramPoint | null;
}

function sitePlanBoundaryPorts(model: AreaModel): SitePlanBoundaryPort[] {
  const place = (streams: Stream[], direction: 'in' | 'out') => {
    const top = 186, bottom = 682;
    return [...streams].sort((a, b) => a.id.localeCompare(b.id)).map((stream, index, all) => {
      const y = top + (index + 1) * (bottom - top) / (all.length + 1);
      const externalAssetId = direction === 'in' ? stream.source : stream.target;
      return {
        stream,
        direction,
        externalAssetId,
        rect: { x: direction === 'in' ? 46 : 1258, y: y - 34, width: 176, height: 68 },
      };
    });
  };
  return [...place(model.incoming, 'in'), ...place(model.outgoing, 'out')];
}

function pathToSvg(points: DiagramPoint[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`).join(' ');
}

function routeArrowPoints(points: DiagramPoint[], size = 11): string | null {
  if (points.length < 2) return null;
  const tip = points.at(-1)!;
  const previous = [...points].reverse().find((point) => point.x !== tip.x || point.y !== tip.y);
  if (!previous) return null;
  const dx = tip.x - previous.x, dy = tip.y - previous.y, length = Math.hypot(dx, dy);
  if (!length) return null;
  const ux = dx / length, uy = dy / length, baseX = tip.x - ux * size, baseY = tip.y - uy * size;
  const px = -uy * size * .52, py = ux * size * .52;
  return `${tip.x},${tip.y} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`;
}

function pathMidpoint(points: DiagramPoint[]): DiagramPoint {
  const lengths = points.slice(1).map((point, index) => Math.abs(point.x - points[index].x) + Math.abs(point.y - points[index].y));
  const halfway = lengths.reduce((sum, length) => sum + length, 0) / 2;
  let traversed = 0;
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index];
    if (traversed + length >= halfway) {
      const start = points[index], end = points[index + 1];
      const fraction = length ? (halfway - traversed) / length : 0;
      return { x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction };
    }
    traversed += length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

function sitePlanMaterialClass(material: string): string {
  if (material === 'ore') return 'ore';
  if (material === 'slurry') return 'slurry';
  if (material === 'concentrate') return 'concentrate';
  if (material === 'tailings') return 'tailings';
  if (material === 'leach_residue') return 'residue';
  if (material === 'water') return 'water';
  if (material === 'solution') return 'solution';
  if (material === 'electrolyte') return 'electrolyte';
  if (material === 'acid') return 'reagent';
  if (material === 'organic') return 'organic';
  if (material === 'copper') return 'product';
  return 'other';
}

function liveCount(s: ViewState, model: AreaModel) {
  if (s.live === null) return null;
  const ids = new Set(model.coreAssets.map((asset) => asset.id));
  const records = s.live.filter((item) => ids.has(item.asset_id));
  const accepted = records.filter((item) => liveValue(item, s.now, s.plant) !== null).length;
  return { accepted, total: records.length };
}

function areaEvidenceCount(s: ViewState, model: AreaModel) {
  const ids = new Set(model.coreAssets.map((asset) => asset.id));
  return s.plant.provenance==='operator_supplied_unverified' ? (s.siteBindings??[]).filter(b=>ids.has(b.asset_id)).length : s.engines.records.filter((record) => ids.has(record.asset_id)).length;
}

function representativeAssets(model: AreaModel, limit: number) {
  if (model.scope !== 'water-balance') return model.coreAssets.slice(0, limit);
  const contribution = new Map<string, number>();
  for (const stream of model.streams) {
    const rate = stream.water_m3_h ?? 0;
    contribution.set(stream.source, (contribution.get(stream.source) ?? 0) + rate);
    contribution.set(stream.target, (contribution.get(stream.target) ?? 0) + rate);
  }
  return [...model.coreAssets]
    .sort((a, b) => (contribution.get(b.id) ?? 0) - (contribution.get(a.id) ?? 0))
    .slice(0, limit);
}

function ReferenceFlows({ model, lang, max = 2 }: { model: AreaModel; lang: string; max?: number }) {
  const flows = [
    ...model.incoming.slice(0, max).map((stream) => ({ stream, direction: 'in' })),
    ...model.outgoing.slice(0, max).map((stream) => ({ stream, direction: 'out' })),
  ];
  if (!flows.length) return <span className="ob-area-empty">{lang === 'es' ? 'Sin corrientes de límite en el contrato' : 'No boundary streams in the contract'}</span>;
  return <div className="ob-area-flows">{flows.map(({ stream, direction }) => <div className="ob-area-flow" key={`${direction}-${stream.id}`}>
    <span className={`ob-flow-dir ${direction}`}>{direction === 'in' ? 'IN' : 'OUT'}</span>
    <span className="ob-flow-label">{model.scope === 'water-balance' ? `${streamMaterialLabel(stream.material, lang)} · ${lang === 'es' ? 'aporte de agua' : 'water contribution'}` : streamMaterialLabel(stream.material, lang)}</span>
    <strong>{formatValue(model.scope === 'water-balance' ? stream.water_m3_h : stream.nominal, lang, 1)} <small>{model.scope === 'water-balance' ? 'm³/h' : stream.unit}</small></strong>
  </div>)}</div>;
}

function AreaHoverInfo({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  const area = model.area;
  if (!area) return null;
  const live = liveCount(s, model);
  return <span className="ob-area-hover" role="tooltip">
    <strong>{area.name[lang]}</strong><span>{area.purpose[lang]}</span>
    <span>{model.coreAssets.length} {lang === 'es' ? 'equipos' : 'assets'} · {areaEvidenceCount(s, model)} {lang === 'es' ? 'vínculos CAOS' : 'CAOS links'}</span>
    {live && <span>{live.accepted}/{live.total} {lang === 'es' ? 'observaciones recientes válidas' : 'fresh accepted observations'}</span>}
    <ReferenceFlows model={model} lang={lang} max={1}/>
  </span>;
}

export function AreaPreview({ s, areaId }: { s: ViewState; areaId: AreaId | null }) {
  const lang = useShellLang();
  if (!areaId) return <div className="ob-area-preview empty">{lang === 'es' ? 'Pase el cursor o enfoque un área para ver su circuito y límites.' : 'Hover or focus an area to inspect its circuit and boundaries.'}</div>;
  const model = buildAreaModel(s.plant, areaId), area = model.area!;
  const live = liveCount(s, model), engineCount = areaEvidenceCount(s, model);
  const guide = AREA_GUIDE[areaId];
  const waterRoutes = areaId === 'water-balance' ? aggregateWaterRoutes(s.plant).slice(0, 2) : [];
  const modelState = model.coreAssets.map((asset) => assetState(asset, s.trace, s.step, s.method, s.live, s.now, s.plant));
  const alerts = modelState.filter((status) => status === 'alarm' || status === 'unavailable').length;
  return <div className="ob-area-preview" role="status" aria-live="polite" data-preview-area={areaId}>
    <header><span>{area.name[lang]}</span><b>{s.live === null ? (lang === 'es' ? 'REPRODUCCIÓN DE REFERENCIA' : 'REFERENCE REPLAY') : (lang === 'es' ? 'FUENTE DE SOLO LECTURA' : 'READ-ONLY SOURCE')}</b></header>
    <p>{s.plant.provenance === 'operator_supplied_unverified' ? (lang === 'es' ? 'Topología declarada por el operador; consulte las conexiones del área.' : 'Operator-declared topology; inspect the area connections for evidence.') : guide.route[lang]}</p>
    <div className="ob-area-preview-facts">
      <span>{lang === 'es' ? 'Equipos' : 'Assets'} <strong>{model.coreAssets.length}</strong></span>
      <span>{lang === 'es' ? 'Estado de referencia' : 'Replay status'} <strong>{alerts ? `${alerts} ${lang === 'es' ? 'alertas' : 'alerts'}` : (lang === 'es' ? 'sin alertas' : 'no alerts')}</strong></span>
      <span>{lang === 'es' ? 'Motores CAOS' : 'CAOS engines'} <strong>{engineCount}</strong></span>
      {live && <span>{lang === 'es' ? 'Observaciones' : 'Observations'} <strong>{live.accepted}/{live.total}</strong></span>}
    </div>
    {areaId === 'water-balance' ? <div className="ob-area-preview-routes">{waterRoutes.map((route) => <span key={route.id}>{route.sourceArea} → {route.targetArea}: <strong>{formatValue(route.water_m3_h, lang, 1)} m³/h</strong></span>)}</div> : <ReferenceFlows model={model} lang={lang} max={1}/>}
    <small>{s.live === null ? (lang === 'es' ? 'Los valores son sintéticos; no son telemetría de planta.' : 'Values are synthetic; this is not plant telemetry.') : (lang === 'es' ? 'Solo observación; verifique calidad y antigüedad al abrir el área.' : 'Read-only observations; inspect quality and age in the area detail.')}</small>
  </div>;
}

function AreaSelector({ s }: { s: ViewState }) {
  const lang = useShellLang();
  return <nav className="ob-area-nav" aria-label={lang === 'es' ? 'Áreas de planta' : 'Plant areas'}>
    <button type="button" className={`ob-area-chip ${s.scope === 'global' ? 'active' : ''}`} aria-pressed={s.scope === 'global'} onClick={() => s.onScopeChange('global')}>
      <span className="ob-chip-kicker">00</span><span>{lang === 'es' ? 'Vista general' : 'Overview'}</span>
    </button>
    {availablePlantAreas(s.plant).map((area, index) => {
      const model = buildAreaModel(s.plant, area.id);
      return <button type="button" key={area.id} className={`ob-area-chip ${s.scope === area.id ? 'active' : ''}`} aria-pressed={s.scope === area.id} onClick={() => s.onScopeChange(area.id)}>
        <span className="ob-chip-kicker">{String(index + 1).padStart(2, '0')}</span><span>{area.name[lang]}</span><AreaHoverInfo s={s} model={model}/>
      </button>;
    })}
  </nav>;
}

function Metric({ label, value, unit, note }: { label: string; value: string | number; unit?: string; note?: string }) {
  return <div className="ob-area-metric"><span>{label}</span><strong>{value}{unit && <small> {unit}</small>}</strong>{note && <em>{note}</em>}</div>;
}

export function AreaInformation({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  const area = model.area;
  if (!area) return <div className="ob-overview-summary">
    <div><span>{lang === 'es' ? 'Áreas de proceso' : 'Process areas'}</span><strong>{availablePlantAreas(s.plant).length}</strong></div>
    <div><span>{lang === 'es' ? 'Equipos conectados' : 'Connected assets'}</span><strong>{s.plant.assets.length}</strong></div>
    <div><span>{lang === 'es' ? 'Corrientes dirigidas' : 'Directed streams'}</span><strong>{s.plant.streams.length}</strong></div>
    <div><span>{lang === 'es' ? 'Fuente actual' : 'Current source'}</span><strong>{s.live === null ? (lang === 'es' ? 'Reproducción sintética' : 'Synthetic replay') : (lang === 'es' ? 'Gateway de solo lectura' : 'Read-only gateway')}</strong></div>
  </div>;
  if (model.scope === 'water-balance') return <>
    <div className="ob-area-summary">
      <Metric label={lang === 'es' ? 'Equipos con aporte de agua' : 'Assets on water routes'} value={model.coreAssets.length}/>
      <Metric label={lang === 'es' ? 'Corrientes con aporte de agua' : 'Water-bearing streams'} value={model.streams.length} note={lang === 'es' ? 'pulpas, soluciones y agua' : 'slurry, solution and water'}/>
      <Metric label={lang === 'es' ? 'Vínculos de motores CAOS' : 'CAOS engine links'} value={areaEvidenceCount(s, model)} note={lang === 'es' ? 'evidencia ligada a equipos' : 'evidence bound to assets'}/>
      <Metric label={lang === 'es' ? 'Cierre de balance' : 'Balance closure'} value={lang === 'es' ? 'No calculado' : 'Not calculated'} note={lang === 'es' ? 'faltan límites completos de sitio' : 'complete site boundaries are absent'}/>
    </div>
    <div className="ob-area-boundaries"><h3>{lang === 'es' ? 'Transferencias de referencia con mayor aporte de agua' : 'Largest authored water-bearing transfers'}</h3><div className="ob-area-flows">{[...model.streams].sort((a, b) => (b.water_m3_h ?? 0) - (a.water_m3_h ?? 0)).slice(0, 5).map((stream) => <div className="ob-area-flow" key={stream.id}><span className="ob-flow-dir">{lang === 'es' ? 'FLUJO' : 'FLOW'}</span><span className="ob-flow-label">{stream.source} → {stream.target} · {streamMaterialLabel(stream.material, lang)}</span><strong>{formatValue(stream.water_m3_h, lang, 1)} <small>m³/h</small></strong></div>)}</div></div>
  </>;
  const live = liveCount(s, model);
  const stat = live ? `${live.accepted}/${live.total}` : `${model.coreAssets.length}`;
  const engineCount = areaEvidenceCount(s, model);
  const tags = s.plant.tags.filter((tag) => model.coreAssets.some((asset) => asset.id === tag.asset_id));
  return <>
    <div className="ob-area-summary">
      <Metric label={lang === 'es' ? 'Equipos del área' : 'Area assets'} value={model.coreAssets.length}/>
      <Metric label={lang === 'es' ? (s.live === null ? 'Canales de referencia' : 'Observaciones vigentes') : (s.live === null ? 'Reference channels' : 'Fresh observations')} value={live ? stat : tags.length} note={s.live === null ? (lang === 'es' ? 'no equivale a telemetría de planta' : 'not plant telemetry') : (lang === 'es' ? 'válidas / recibidas' : 'accepted / received')}/>
      <Metric label={lang === 'es' ? 'Vínculos de motores CAOS' : 'CAOS engine links'} value={engineCount} note={lang === 'es' ? 'evidencia ligada a equipos' : 'evidence bound to assets'}/>
      <Metric label={lang === 'es' ? 'Corrientes de límite' : 'Boundary streams'} value={model.incoming.length + model.outgoing.length} note={s.plant.provenance === 'operator_supplied_unverified' ? (lang === 'es' ? 'topología declarada' : 'declared topology') : (lang === 'es' ? 'tasas nominales de referencia' : 'authored reference rates')}/>
    </div>
    <div className="ob-area-boundaries"><h3>{s.plant.provenance === 'operator_supplied_unverified' ? (lang === 'es' ? 'Límites declarados sin verificar' : 'Declared boundaries · unverified') : (lang === 'es' ? 'Entradas y salidas de referencia' : 'Reference boundary flows')}</h3><ReferenceFlows model={model} lang={lang} max={3}/></div>
  </>;
}

export function AreaFocusMetrics({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  if (!model.area) return <AreaInformation s={s} model={model}/>;
  const live = liveCount(s, model);
  const tags = s.plant.tags.filter((tag) => model.coreAssets.some((asset) => asset.id === tag.asset_id));
  const waterTransfers = model.scope === 'water-balance'
    ? aggregateWaterRoutes(s.plant).filter((route) => route.sourceArea !== route.targetArea).length
    : null;
  return <section className="ob-process-kpis" aria-label={lang === 'es' ? 'Indicadores y cobertura del área' : 'Area KPIs and data coverage'}>
    <Metric label={lang === 'es' ? 'Equipos del área' : 'Area assets'} value={model.coreAssets.length} note={lang === 'es' ? 'identidad del grafo' : 'graph identities'}/>
    <Metric label={lang === 'es' ? (live ? 'Observaciones recientes' : 'Canales de referencia') : (live ? 'Recent observations' : 'Reference channels')} value={live ? `${live.accepted}/${live.total}` : tags.length} note={live ? (lang === 'es' ? 'válidas / recibidas' : 'accepted / received') : (lang === 'es' ? 'no son telemetría' : 'not plant telemetry')}/>
    <Metric label={lang === 'es' ? 'Vínculos de motores CAOS' : 'CAOS engine links'} value={areaEvidenceCount(s, model)} note={lang === 'es' ? 'evidencia ligada a equipos' : 'evidence bound to assets'}/>
    {waterTransfers === null
      ? <Metric label={lang === 'es' ? 'Límites del área' : 'Area boundaries'} value={model.incoming.length + model.outgoing.length} note={lang === 'es' ? 'corrientes de entrada y salida' : 'incoming and outgoing streams'}/>
      : <Metric label={lang === 'es' ? 'Transferencias de agua entre áreas' : 'Inter-area water transfers'} value={waterTransfers} note={lang === 'es' ? 'rutas agregadas; cierre no calculado' : 'aggregated routes; closure not calculated'}/>}
  </section>;
}

function waterReferenceRates(plant: Plant) {
  const makeUp = plant.streams.filter((stream) => stream.source === 'MWT' && (stream.water_m3_h ?? 0) > 0).reduce((sum, stream) => sum + (stream.water_m3_h ?? 0), 0);
  const recovered = plant.streams.filter((stream) => stream.target === 'PWT' && stream.source !== 'MWT' && (stream.water_m3_h ?? 0) > 0).reduce((sum, stream) => sum + (stream.water_m3_h ?? 0), 0);
  return { makeUp, recovered };
}

export function WaterBalanceFocusSummary({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  if (s.plant.provenance === 'operator_supplied_unverified') return <section className="ob-focus-water-summary">
    <h3>{lang === 'es' ? 'Rutas de agua declaradas' : 'Declared water routes'}</h3>
    <p>{lang === 'es' ? 'Topología del operador sin verificar. El cierre requiere mediciones completas.' : 'Unverified operator topology. Closure requires complete measurements.'}</p>
    <WaterRouteDetails s={s}/>
  </section>;
  const { makeUp, recovered } = waterReferenceRates(s.plant);
  const items = [
    { label: lang === 'es' ? 'Reposición fresca de referencia' : 'Reference fresh make-up', value: `${formatValue(makeUp, lang, 1)} m³/h`, detail: `MWT → PWT · ${lang === 'es' ? 'referencia sintética' : 'synthetic reference'}` },
    { label: lang === 'es' ? 'Retorno recuperado de referencia' : 'Reference reclaimed return', value: `${formatValue(recovered, lang, 1)} m³/h`, detail: `PU2 → PWT · ${lang === 'es' ? 'referencia sintética' : 'synthetic reference'}` },
    { label: lang === 'es' ? 'Corrientes con aporte de agua' : 'Water-bearing streams', value: String(model.streams.length), detail: lang === 'es' ? 'incluye pulpa y solución' : 'includes slurry and solution' },
  ];
  return <section className="ob-focus-water-summary" aria-label={lang === 'es' ? 'Referencias del balance de agua' : 'Water balance reference values'}>
    <h3>{lang === 'es' ? 'Referencias del área' : 'Area reference values'}</h3>
    {items.map((item) => <div className="ob-focus-water-value" key={item.label}>
      <span>{item.label}</span><strong>{item.value}</strong><small>{item.detail}</small>
    </div>)}
    <WaterRouteDetails s={s}/>
  </section>;
}

function WaterRouteDetails({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const routes = aggregateWaterRoutes(s.plant);
  const ordered = [...routes.filter(route => route.sourceArea !== route.targetArea),
    ...routes.filter(route => route.sourceArea === route.targetArea)];
  const label = (id: AreaId) => PLANT_AREAS.find(area => area.id === id)!.name[lang];
  return <div className="ob-water-route-details">
    <h3>{lang === 'es' ? 'Corrientes por equipo' : 'Streams by equipment'}</h3>
    <p>{lang === 'es' ? 'Abra una transferencia para inspeccionar sus corrientes y navegar a los equipos.' :
      'Expand a transfer to inspect its water-bearing streams and navigate to their equipment.'}</p>
    {ordered.map((route, index) => <details key={route.id} open={index === 0 || undefined}>
      <summary>{label(route.sourceArea)} → {label(route.targetArea)} <strong>{formatValue(route.water_m3_h, lang, 1)} m³/h</strong>
        <small>{route.streamIds.length} {lang === 'es' ? 'corrientes' : 'streams'}</small></summary>
      <ul>{route.streamIds.map(id => {
        const stream = s.plant.streams.find(item => item.id === id);
        if (!stream) return null;
        const from = s.plant.assets.find(asset => asset.id === stream.source);
        const to = s.plant.assets.find(asset => asset.id === stream.target);
        return <li key={id}><code>{id}</code>
          <button type="button" onClick={() => s.onScopeChange(route.sourceArea, stream.source)}>
            {stream.source} · {from?.name[lang] ?? stream.source}</button><span aria-hidden="true">→</span>
          <button type="button" onClick={() => s.onScopeChange(route.targetArea, stream.target)}>
            {stream.target} · {to?.name[lang] ?? stream.target}</button>
          <strong>{formatValue(stream.water_m3_h, lang, 1)} m³/h</strong>
          <span>{streamMaterialLabel(stream.material, lang)}</span></li>;
      })}</ul>
    </details>)}
  </div>;
}

export function AreaProcessGuide({ areaId }: { areaId: NonNullable<AreaModel['area']>['id'] }) {
  const lang = useShellLang();
  const guide = AREA_GUIDE[areaId];
  return <section className="ob-process-guide" aria-label={lang === 'es' ? 'Guía de lectura del proceso' : 'Process reading guide'}>
    <header><span className="ob-eyebrow">{lang === 'es' ? 'GUÍA DEL CIRCUITO' : 'CIRCUIT GUIDE'}</span><h3>{lang === 'es' ? 'Cómo leer esta área' : 'How to read this area'}</h3><p>{guide.route[lang]}</p></header>
    <div className="ob-process-guide-grid">
      <article><span>{lang === 'es' ? 'LECTURA DEL PROCESO' : 'PROCESS READING'}</span><p>{guide.read[lang]}</p></article>
      <article><span>{lang === 'es' ? 'COMPROBACIONES DE INGENIERÍA' : 'ENGINEERING CHECKS'}</span><ul>{guide.checks[lang].map((item) => <li key={item}>{item}</li>)}</ul></article>
      <article><span>{lang === 'es' ? 'LÍMITE Y EVIDENCIA' : 'BOUNDARY & EVIDENCE'}</span><p>{guide.boundary[lang]}</p></article>
    </div>
    <footer>{lang === 'es' ? 'Este circuito es una referencia ilustrativa. Las tasas sintéticas y los resultados de motores no son telemetría ni desempeño de la planta.' : 'This circuit is an illustrative reference. Synthetic rates and engine outputs are not plant telemetry or plant performance.'}</footer>
  </section>;
}

export function PlantOverviewView({ s, onPreviewArea }: { s: ViewState; onPreviewArea: (id: AreaId | null) => void }) {
  const lang = useShellLang();
  const model = buildAreaModel(s.plant, s.scope);
  const isGlobal = s.scope === 'global';
  return <AtlasFrame s={s} title={{ en: isGlobal ? 'Connected plant overview' : `${model.area!.name.en} · area workspace`, es: isGlobal ? 'Vista general de planta conectada' : `${model.area!.name.es} · área de trabajo` }}>
    <div className="ob-atlas-view" data-scope={s.scope}>
      {!isGlobal && <AreaSelector s={s}/>}
      {!isGlobal && <header className="ob-atlas-heading"><div><span className="ob-eyebrow">{isGlobal ? (lang === 'es' ? 'MINA → PLANTA' : 'MINE → PLANT') : (lang === 'es' ? 'ÁREA DE PROCESO' : 'PROCESS AREA')}</span><h2>{isGlobal ? (lang === 'es' ? 'Operación minera y planta de procesos' : 'Mine and mineral processing plant') : model.area!.name[lang]}</h2><p>{isGlobal ? (lang === 'es' ? 'Seleccione un área para abrir su vista de proceso, información y evidencia.' : 'Select an area to open its process views, information and evidence.') : model.area!.purpose[lang]}</p></div><span className={`ob-source-badge ${s.live === null ? 'synthetic' : 'live'}`}><i/>{s.live === null ? (lang === 'es' ? 'REPRODUCCIÓN SINTÉTICA' : 'SYNTHETIC REPLAY') : (lang === 'es' ? 'GATEWAY SOLO LECTURA' : 'READ-ONLY GATEWAY')}</span></header>}
      {isGlobal ? <><div className="ob-overview-body ob-overview-flowsheet"><div className="ob-overview-card"><GlobalProcessMap s={s} overview onPreview={onPreviewArea}/></div></div><LiveBalances s={s}/></> : s.plant.provenance === 'operator_supplied_unverified' ? <>
        <SiteTopologySchematic key={s.plant.revision + ':' + s.scope} s={s} model={model}/>
        <AreaInformation s={s} model={model}/><LiveBalances s={s} assets={model.coreAssets.map(a => a.id)}/>
      </> : <>
        <AreaInformation s={s} model={model}/>
        <LiveBalances s={s} assets={model.coreAssets.map(a => a.id)}/>
        <section className="ob-area-overview-grid" aria-label={lang === 'es' ? 'Resumen del área' : 'Area overview'}>
        <div className="ob-area-workspace-main"><div className="ob-section-title"><h3>{lang === 'es' ? 'Activos y límites del área' : 'Area assets and boundaries'}</h3><span>{model.coreAssets.length} {lang === 'es' ? 'equipos internos' : 'core assets'}</span></div>
          <div className="ob-area-asset-grid">{model.coreAssets.map((asset) => { const status = assetState(asset, s.trace, s.step, s.method, s.live, s.now, s.plant); const metric = assetReading(s.plant, s.trace, s.step, s.method, asset.id, s.live, s.now); return <button key={asset.id} type="button" className={`ob-asset-card ${status}`} onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)} onFocus={() => s.onHoverAsset(asset.id)} onBlur={() => s.onHoverAsset(null)} onClick={() => s.onSelect(asset.id)} aria-pressed={s.selected === asset.id}>
            <span className="ob-asset-symbol"><EquipmentGlyph asset={asset}/></span><span className="ob-asset-copy"><small>{asset.id} · {asset.kind.replaceAll('_', ' ')}</small><strong>{asset.name[lang]}</strong><span className="ob-asset-status"><i className={`ob-dot ${status}`}/>{status === 'normal' ? (lang === 'es' ? 'Dentro del umbral' : 'Within model threshold') : status === 'alarm' ? (lang === 'es' ? 'Discrepancia' : 'Model discrepancy') : status === 'unavailable' ? (lang === 'es' ? 'Sin dato evaluable' : 'Unavailable') : (lang === 'es' ? 'Contexto' : 'Context')}</span>{metric && <b>{formatValue(metric.value, lang)} <small>{metric.unit}</small></b>}</span>
          </button>; })}</div>
        </div>
        <aside className="ob-area-workspace-side"><div className="ob-section-title"><h3>{lang === 'es' ? 'Límites del proceso' : 'Process boundaries'}</h3></div><div className="ob-boundary-list"><h4>{lang === 'es' ? 'Entradas' : 'Incoming'}</h4><ReferenceFlows model={{...model, outgoing: [], incoming: model.incoming}} lang={lang} max={5}/><h4>{lang === 'es' ? 'Salidas' : 'Outgoing'}</h4><ReferenceFlows model={{...model, incoming: [], outgoing: model.outgoing}} lang={lang} max={5}/></div><div className="ob-engine-summary"><span>{lang === 'es' ? 'Motores CAOS relacionados' : 'Related CAOS engines'}</span><strong>{areaEvidenceCount(s, model)}</strong><button type="button" onClick={() => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((tab) => /Engine integrations|Integraciones de motores/i.test(tab.textContent ?? ''))?.click()}>{lang === 'es' ? 'Abrir evidencia' : 'Open engine evidence'}</button></div></aside>
        </section>
      </>}
      <AlarmPanel s={s} assetIds={isGlobal ? undefined : new Set(model.coreAssets.map(asset => asset.id))}/>
    </div>
  </AtlasFrame>;
}

export function SitePlanView({ s }: { s: ViewState }) {
  return s.siteLayout ? <MetricSitePlan s={s}/> : <ReferenceSitePlanView s={s}/>;
}

function ReferenceSitePlanView({ s }: { s: ViewState }) {
  const lang = useShellLang();
  const [showRoutes, setShowRoutes] = useState(true);
  const [previewArea, setPreviewArea] = useState<AreaId | null>(null);
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [hoveredStreamId, setHoveredStreamId] = useState<string | null>(null);
  const [waterStreamId, setWaterStreamId] = useState<string | null>(null);
  const [waterPlanMode, setWaterPlanMode] = useState<'detail' | 'context'>('context');
  const model = useMemo(() => buildAreaModel(s.plant, s.scope), [s.plant, s.scope]);
  const selectedArea = s.scope === 'global' ? null : model.area;
  const overviewPlan = s.scope === 'global' || s.scope === 'water-balance';
  const positions = useMemo(() => spatialPositions(model.coreAssets, asset => {
    const box = sitePlanAssetBox(asset, { x: 0, y: 0 }, overviewPlan);
    return { width: box.body.width, height: box.body.height };
  }, overviewPlan), [model, overviewPlan]);
  const assetBoxes = useMemo(() => model.coreAssets.map(asset =>
    sitePlanAssetBox(asset, positions.get(asset.id)!, overviewPlan)), [model, positions, overviewPlan]);
  const waterStream = s.scope === 'water-balance' ?
    model.streams.find(stream => stream.id === waterStreamId) ??
      model.streams.find(stream => stream.source === s.selected || stream.target === s.selected) ?? model.streams[0] : null;
  const waterPath = useMemo(() => {
    if (!waterStream) return null;
    return sitePlanTransferRoute(assetBoxes, waterStream.source, waterStream.target);
  }, [assetBoxes, waterStream]);
  const waterNetwork = useMemo(() => {
    if (s.scope !== 'water-balance' || waterPlanMode !== 'context') return [];
    return waterTransferNetwork(assetBoxes, model.streams);
  }, [assetBoxes, model.streams, s.scope, waterPlanMode]);
  const boundaryPorts = useMemo(() => sitePlanBoundaryPorts(model), [model]);
  const geometry = useMemo(() => {
    if (overviewPlan || !showRoutes) return { routes: [], routedIds: new Set<string>() };
    const coreById = new Map(assetBoxes.map((box) => [box.asset.id, box]));
    const portByStream = new Map(boundaryPorts.map((port) => [port.stream.id, port]));
    const routed: SitePlanStreamRoute[] = [];
    const ordered = [...model.streams].sort((a, b) => {
      const aInternal = coreById.has(a.source) && coreById.has(a.target) ? 0 : 1;
      const bInternal = coreById.has(b.source) && coreById.has(b.target) ? 0 : 1;
      return aInternal - bInternal || a.id.localeCompare(b.id);
    });
    const priorPaths: DiagramPoint[][] = [];
    for (const stream of ordered) {
      const source = coreById.get(stream.source);
      const target = coreById.get(stream.target);
      const boundary = portByStream.get(stream.id);
      const from = source?.body ?? (boundary?.direction === 'in' ? boundary.rect : null);
      const to = target?.body ?? (boundary?.direction === 'out' ? boundary.rect : null);
      if (!from || !to) continue;
      const direction = source && target ? 'area' : source ? 'out' : 'in';
      const blocked = [
        ...assetBoxes.filter((box) => box !== source && box !== target).map((box) => box.occupied),
        ...boundaryPorts.filter((port) => port.stream.id !== stream.id).map((port) => port.rect),
        ...[source, target].flatMap(box => box ? [{
          x: box.occupied.x, y: box.body.y + box.body.height, width: box.occupied.width,
          height: box.occupied.y + box.occupied.height - box.body.y - box.body.height,
        }] : []),
      ];
      let route: ReturnType<typeof routeOrthogonalPath> = null;
      for (const clearance of [18, 8, 3]) {
        route = routeOrthogonalPath(from, to, blocked, { x: 36, y: 150, width: 1408, height: 574 }, priorPaths, true, clearance);
        if (route) break;
      }
      if (!route) continue;
      priorPaths.push(route.points);
      routed.push({ stream, direction, sourceAssetId: source?.asset.id ?? null, targetAssetId: target?.asset.id ?? null, points: route.points, badge: null });
    }
    const labelRects: DiagramRect[] = [];
    const obstacles = [...assetBoxes.map(box => box.occupied), ...boundaryPorts.map(port => port.rect)];
    for (const route of routed) {
      if (route.direction !== 'area') continue;
      route.badge = placeRouteBadge(route.points, pathMidpoint(route.points), [...obstacles, ...labelRects],
        routed.filter(other => other !== route).map(other => other.points));
      if (route.badge) labelRects.push(labelRect(route.badge, { width: 56, height: 24 }));
    }
    return { routes: routed, routedIds: new Set(routed.map((route) => route.stream.id)) };
  }, [assetBoxes, boundaryPorts, model, overviewPlan, showRoutes]);
  const sitePlanFrame = useMemo(() => {
    if (s.scope === 'water-balance' && waterPlanMode === 'detail' && waterStream && waterPath)
      return fitWaterTransferSitePlan(assetBoxes, waterStream.source, waterStream.target, waterPath.points);
    if (s.scope === 'water-balance' && waterPlanMode === 'context') {
      const routes = waterNetwork.flatMap(route => route.points.map(point => ({ ...point, width: 0, height: 0 })));
      return fitAreaSitePlan([...assetBoxes.map(box => box.occupied), ...routes], { width: W, height: H }, { x: 38, y: 30 });
    }
    if (s.scope === 'global' || s.scope === 'water-balance') return { x: 0, y: 0, width: W, height: H };
    const equipment = [...assetBoxes.map((box) => box.occupied), ...(showRoutes ? boundaryPorts.map((port) => port.rect) : [])];
    return fitAreaSitePlan(equipment, { width: W, height: H });
  }, [assetBoxes, boundaryPorts, s.scope, showRoutes, waterNetwork, waterPath, waterPlanMode, waterStream]);
  const areaExtent = useMemo(() => {
    const boxes = assetBoxes.map((box) => box.occupied);
    if (!boxes.length) return { x: 220, y: 160, width: 1040, height: 500 };
    const left = Math.min(...boxes.map((box) => box.x)), top = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.x + box.width)), bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const x = Math.max(40, left - 90), y = Math.max(120, top - 80);
    const rightEdge = Math.min(1440, right + 90), bottomEdge = Math.min(740, bottom + 110);
    return { x, y, width: rightEdge - x, height: bottomEdge - y };
  }, [assetBoxes]);
  const activeRouteId = hoveredStreamId ?? activeStreamId;
  return <AtlasFrame s={s} title={{ en: '2D site plan', es: 'Plano 2D de planta' }}>
    <div className="ob-atlas-view" data-scope={s.scope} data-water-plan-mode={s.scope === 'water-balance' ? waterPlanMode : undefined}><div className="ob-view-caption"><div><span className="ob-eyebrow">{lang === 'es' ? 'DISTRIBUCIÓN ESPACIAL' : 'SPATIAL LAYOUT'}</span><h2>{areaName(s.scope, lang)}</h2></div><span>{s.scope === 'global' ? (lang === 'es' ? 'Vista superior de toda la instalación' : 'Top-down site overview') : (lang === 'es' ? 'Área enfocada · seleccione un activo para abrir su detalle' : 'Focused area · select an asset to open its detail')}</span></div>
      {overviewPlan && <nav className="ob-spatial-area-nav" aria-label={lang === 'es' ? 'Áreas de planta' : 'Plant areas'}>
        {availablePlantAreas(s.plant).map(area => <button type="button" key={area.id} className="ob-plan-area" data-area-id={area.id}
          style={{ '--area-color': area.color } as CSSProperties}
          onMouseEnter={() => setPreviewArea(area.id)} onMouseLeave={() => setPreviewArea(null)}
          onFocus={() => setPreviewArea(area.id)} onBlur={() => setPreviewArea(null)}
          onClick={() => s.onScopeChange(area.id)}>{area.name[lang]} <small>{buildAreaModel(s.plant, area.id).coreAssets.length} {lang === 'es' ? 'equipos' : 'assets'}</small></button>)}
      </nav>}
      {selectedArea && s.scope !== 'water-balance' && <div className="ob-spatial-controls">
        <button type="button" aria-pressed={showRoutes} onClick={() => setShowRoutes(!showRoutes)}>
          {lang === 'es' ? 'Corrientes de referencia' : 'Reference streams'}
        </button><span>{lang === 'es' ? 'Distribución espacial de equipos' : 'Spatial equipment layout'}</span>
      </div>}
      {waterStream && <div className="ob-water-spatial-controls">
        <div className="ob-water-plan-modes" role="group" aria-label={lang === 'es' ? 'Escala del plano' : 'Plan scale'}>
          <button type="button" aria-pressed={waterPlanMode === 'detail'} onClick={() => setWaterPlanMode('detail')}>{lang === 'es' ? 'Detalle de transferencia' : 'Transfer detail'}</button>
          <button type="button" aria-pressed={waterPlanMode === 'context'} onClick={() => setWaterPlanMode('context')}>{lang === 'es' ? 'Contexto de planta' : 'Plant context'}</button>
        </div>
        <label>{lang === 'es' ? 'Corriente de agua' : 'Water stream'} <select
          aria-label={lang === 'es' ? 'Corriente de agua' : 'Water stream'} value={waterStream.id}
          onChange={event => {
            const stream = model.streams.find(item => item.id === event.target.value);
            setWaterStreamId(event.target.value);
            if (stream) s.onSelect(stream.source);
          }}>
          {model.streams.map(stream => <option key={stream.id} value={stream.id}>
            {stream.id} · {stream.source} → {stream.target} · {formatValue(stream.water_m3_h, lang, 1)} m³/h
          </option>)}
        </select></label>
        <p>{waterStream.id} · {waterStream.source} ({model.coreAssets.find(a => a.id === waterStream.source)?.name[lang] ?? waterStream.source}) →{' '}
          {waterStream.target} ({model.coreAssets.find(a => a.id === waterStream.target)?.name[lang] ?? waterStream.target}) ·
          {' '}{streamMaterialLabel(waterStream.material, lang)} · {formatValue(waterStream.water_m3_h, lang, 1)} m³/h ·
          {' '}{lang === 'es' ? 'aporte sintético de referencia' : 'authored reference water contribution'}</p>
        {!waterPath && <p role="status">{lang === 'es' ? 'No se puede dibujar una ruta libre de equipos.' : 'A clear route around equipment could not be drawn.'}</p>}
      </div>}
      <span className="ob-diagram-scroll-hint">{lang === 'es' ? 'Deslice para recorrer el plano completo' : 'Scroll horizontally to inspect the full plan'}</span><div className="ob-diagram-scroll" role="region" tabIndex={0} aria-label={lang === 'es' ? 'Plano espacial desplazable' : 'Scrollable spatial plan'}><svg className="ob-site-plan" viewBox={`${sitePlanFrame.x} ${sitePlanFrame.y} ${sitePlanFrame.width} ${sitePlanFrame.height}`} role="img" aria-label={lang === 'es' ? `Plano espacial ${areaName(s.scope, lang)}` : `${areaName(s.scope, lang)} spatial plan`}>
        <defs>
          <pattern id="ob-site-grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="var(--ob-grid)" strokeWidth="1"/></pattern>
          <marker id="ob-site-arrow" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0 0 9 4.5 0 9Z" fill="context-stroke"/></marker>
        </defs>
        <rect width={W} height={H} fill="url(#ob-site-grid)"/>
        <rect className="ob-site-boundary" x="40" y="70" width="1400" height="670" rx="10"/>
        {overviewPlan && (s.scope !== 'water-balance' || waterPlanMode === 'context') && <g className="ob-spatial-envelopes" aria-hidden="true">
          {plantAreas(s.plant).filter(area => area.id !== 'water-balance').map(area => {
            const boxes = assetBoxes.filter(box => area.assetIds.includes(box.asset.id)).map(box => box.occupied);
            return boxes.length > 0 && <polygon key={area.id} points={spatialEnvelope(boxes)}
              style={{ '--area-color': area.color } as CSSProperties} data-area-id={area.id}
              className={previewArea === area.id ? 'ob-spatial-envelope-active' : undefined}/>;
          })}
        </g>}
        {s.scope !== 'global' && s.scope !== 'water-balance' && <g aria-label={lang === 'es' ? 'Huella de referencia del área' : 'Reference area footprint'}>
          <rect className="ob-site-building" x={areaExtent.x} y={areaExtent.y} width={areaExtent.width} height={areaExtent.height} rx="8"/>
          <rect x={areaExtent.x} y={areaExtent.y} width={areaExtent.width} height={areaExtent.height}
            rx="8" fill="url(#ob-site-grid)" opacity=".45" pointerEvents="none"/>
          <text className="ob-site-building-label" x={areaExtent.x + 14} y={areaExtent.y + 20}>{areaName(s.scope, lang).toLocaleUpperCase(lang)} · {lang === 'es' ? 'DISTRIBUCIÓN ESPACIAL · NO ES LEVANTAMIENTO' : 'AUTHORED SPATIAL LAYOUT · NOT SURVEYED'}</text>
        </g>}
        {waterPlanMode === 'context' && waterNetwork.length > 0 && <g className="ob-water-network"
          aria-label={lang === 'es' ? 'Red de transferencias de agua' : 'Water transfer network'}>
          {[...waterNetwork].sort((a, b) => Number(a.stream.id === waterStream?.id) - Number(b.stream.id === waterStream?.id)).map(({stream, points}) => {
            const selected = stream.id === waterStream?.id;
            const choose = () => { setWaterStreamId(stream.id); s.onSelect(stream.source); };
            return <g key={stream.id} className={'ob-area-stream-route ob-water-spatial-route material-water ' + (selected ? 'selected' : 'secondary')}
              data-water-route={stream.id} data-water-stream={selected ? stream.id : undefined}
              role="button" tabIndex={0} aria-pressed={selected}
              aria-label={stream.id + ' · ' + stream.source + ' → ' + stream.target + ' · ' +
                formatValue(stream.water_m3_h, lang, 1) + ' m³/h · ' + (lang === 'es' ? 'referencia' : 'reference')}
              onClick={choose} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } }}>
              <path className="ob-water-route-hit" d={pathToSvg(points)}/>
              <path className="ob-area-stream-casing" d={pathToSvg(points)}/>
              <path className="ob-area-stream-core" d={pathToSvg(points)}/>
              {routeArrowPoints(points) && <polygon className="ob-area-stream-arrow" points={routeArrowPoints(points)!}/>}
              <title>{stream.id} · {stream.source} → {stream.target}</title>
            </g>;
          })}
        </g>}
        {waterPlanMode === 'detail' && waterStream && waterPath && <g className="ob-area-stream-route ob-water-spatial-route material-water"
          data-water-stream={waterStream.id} aria-label={`${waterStream.source} → ${waterStream.target}`}>
          <path className="ob-area-stream-casing" d={pathToSvg(waterPath.points)}/>
          <path className="ob-area-stream-core" d={pathToSvg(waterPath.points)}/>
          {routeArrowPoints(waterPath.points) && <polygon className="ob-area-stream-arrow" points={routeArrowPoints(waterPath.points)!}/>}
        </g>}
        {selectedArea && s.scope !== 'water-balance' && showRoutes && <g className="ob-area-stream-network" aria-label={lang === 'es' ? 'Conexiones de proceso derivadas del grafo' : 'Graph-derived process connections'} data-area-route-count={geometry.routes.length} data-area-unrouted-count={model.streams.length - geometry.routedIds.size}>
          {geometry.routes.map((route) => {
            const endpoint = route.sourceAssetId ?? route.targetAssetId;
            const selected = activeRouteId === route.stream.id;
            const rate = `${formatValue(route.stream.nominal, lang, 1)} ${route.stream.unit}`;
            const description = `${route.stream.id} · ${streamMaterialLabel(route.stream.material, lang)} · ${route.stream.source} → ${route.stream.target} · ${rate} · ${lang === 'es' ? 'tasa de referencia, no telemetría' : 'authored reference rate, not telemetry'}`;
            return <g key={route.stream.id} className={`ob-area-stream-route material-${sitePlanMaterialClass(route.stream.material)} ${selected ? 'selected' : ''}`} data-stream-id={route.stream.id} data-direction={route.direction} data-point-count={route.points.length} data-arrow-head={routeArrowPoints(route.points) ? 'true' : 'false'} data-source-asset={route.sourceAssetId ?? ''} data-target-asset={route.targetAssetId ?? ''} role="button" tabIndex={0} aria-label={description} aria-pressed={selected}
              onMouseEnter={() => { setHoveredStreamId(route.stream.id); if (endpoint) s.onHoverAsset(endpoint); }} onMouseLeave={() => { setHoveredStreamId(null); s.onHoverAsset(null); }} onFocus={() => { setHoveredStreamId(route.stream.id); if (endpoint) s.onHoverAsset(endpoint); }} onBlur={() => { setHoveredStreamId(null); s.onHoverAsset(null); }}
              onClick={() => { setActiveStreamId(route.stream.id); if (endpoint) s.onSelect(endpoint); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActiveStreamId(route.stream.id); if (endpoint) s.onSelect(endpoint); } }}>
              <path className="ob-area-stream-casing" d={pathToSvg(route.points)}/>
              <path className="ob-area-stream-core" d={pathToSvg(route.points)}/>
              {routeArrowPoints(route.points) && <polygon className="ob-area-stream-arrow" points={routeArrowPoints(route.points)!}/>}
              <title>{description}</title>
              {route.badge && <g className="ob-area-stream-id" transform={`translate(${route.badge.x} ${route.badge.y})`} aria-hidden="true"><rect x="-28" y="-12" width="56" height="24" rx="12"/><text y="4" textAnchor="middle">{route.stream.id}</text></g>}
            </g>;
          })}
        </g>}
        {model.coreAssets.filter(asset => s.scope !== 'water-balance' || waterPlanMode !== 'detail' || !waterPath
          || withinSitePlanFrame(assetBoxes.find(box => box.asset.id === asset.id)!.occupied, sitePlanFrame)).map((asset) => {
          const point = positions.get(asset.id) ?? sortedFallback(model, asset, 0); const core = model.coreAssets.some((item) => item.id === asset.id); const status = assetState(asset, s.trace, s.step, s.method, s.live, s.now, s.plant);
          const footprint = sitePlanAssetBox(asset, point, overviewPlan).body;
          const footprintWidth = footprint.width;
          const footprintDepth = footprint.height;
          const assetArea = areaForAsset(s.plant, asset.id);
          return <g key={asset.id} className={`ob-plan-asset-dot ${core ? 'core' : 'boundary'} ${s.selected === asset.id ? 'selected' : ''} ${waterStream && [waterStream.source, waterStream.target].includes(asset.id) ? 'water-endpoint' : ''}`} transform={`translate(${point.x} ${point.y})`} role="button" tabIndex={0} aria-label={`${asset.id} ${asset.name[lang]}`} aria-pressed={s.selected === asset.id} onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)} onFocus={() => s.onHoverAsset(asset.id)} onBlur={() => s.onHoverAsset(null)} onClick={() => s.scope === 'global' && assetArea ? s.onScopeChange(assetArea, asset.id) : s.onSelect(asset.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (s.scope === 'global' && assetArea) s.onScopeChange(assetArea, asset.id); else s.onSelect(asset.id); } }}>
            {core ? <>
              <rect className={`ob-site-footprint state-${status}`} x={-footprintWidth/2} y={-footprintDepth/2} width={footprintWidth} height={footprintDepth} rx="3"/>
              <SpatialEquipment asset={asset} width={footprintWidth - 14} height={footprintDepth - 14}/>
              <text className="ob-site-asset-id" y={footprintDepth/2+17} textAnchor="middle">{asset.id}</text>
              {!overviewPlan && <text className="ob-site-asset-name" y={footprintDepth/2+32} textAnchor="middle">{asset.name[lang]}</text>}
            </> : <>
              <circle className={`state-${status}`} r="19"/><path className="ob-site-boundary-mark" d="M-7 0H7M0-7 7 0 0 7"/>
              <text className="ob-site-asset-id" y="31" textAnchor="middle">{asset.id}</text>
            </>}
            <title>{asset.name[lang]} · {status}</title>
          </g>;
        })}
        {selectedArea && s.scope !== 'water-balance' && showRoutes && <g className="ob-site-boundary-ports" aria-label={lang === 'es' ? 'Límites de entrada y salida' : 'Incoming and outgoing process boundaries'}>
          {boundaryPorts.map((port) => {
            const external = model.assets.find((asset) => asset.id === port.externalAssetId);
            const coreAssetId = port.direction === 'in' ? port.stream.target : port.stream.source;
            const selected = activeRouteId === port.stream.id;
            const label = `${port.direction === 'in' ? (lang === 'es' ? 'ENTRADA' : 'IN') : (lang === 'es' ? 'SALIDA' : 'OUT')} · ${port.stream.id}`;
            const fullDescription = `${label} · ${port.externalAssetId} ${external?.name[lang] ?? ''} · ${streamMaterialLabel(port.stream.material, lang)} · ${formatValue(port.stream.nominal, lang, 1)} ${port.stream.unit} · ${lang === 'es' ? 'tasa de referencia, no telemetría' : 'authored reference rate, not telemetry'}`;
            return <g key={port.stream.id} className={`ob-site-boundary-port ${port.direction} material-${sitePlanMaterialClass(port.stream.material)} ${selected ? 'selected' : ''}`} transform={`translate(${port.rect.x} ${port.rect.y})`} data-stream-id={port.stream.id} role="button" tabIndex={0} aria-label={fullDescription} aria-pressed={selected}
              onMouseEnter={() => { setHoveredStreamId(port.stream.id); s.onHoverAsset(coreAssetId); }} onMouseLeave={() => { setHoveredStreamId(null); s.onHoverAsset(null); }} onFocus={() => { setHoveredStreamId(port.stream.id); s.onHoverAsset(coreAssetId); }} onBlur={() => { setHoveredStreamId(null); s.onHoverAsset(null); }}
              onClick={() => { setActiveStreamId(port.stream.id); s.onSelect(coreAssetId); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActiveStreamId(port.stream.id); s.onSelect(coreAssetId); } }}>
              <rect className="ob-boundary-port-card" width={port.rect.width} height={port.rect.height} rx="6"/>
              <path className="ob-boundary-port-accent" d={`M${port.direction === 'in' ? 0 : port.rect.width} 8V${port.rect.height - 8}`}/>
              <text className="ob-boundary-port-direction" x="12" y="17">{label}</text>
              <text className="ob-boundary-port-material" x="12" y="37">{port.externalAssetId} · {streamMaterialLabel(port.stream.material, lang)}</text>
              <text className="ob-boundary-port-rate" x="12" y="55">{formatValue(port.stream.nominal, lang, 1)} {port.stream.unit}</text>
              <title>{fullDescription}</title>
            </g>;
          })}
        </g>}
      </svg></div>
      <div className="ob-plan-legend">{selectedArea && s.scope !== 'water-balance' ? <>
        <span><i className="ob-route-swatch slurry"/>{lang === 'es' ? 'Pulpa/mineral' : 'Ore/slurry'}</span><span><i className="ob-route-swatch concentrate"/>{lang === 'es' ? 'Concentrado' : 'Concentrate'}</span><span><i className="ob-route-swatch tailings"/>{lang === 'es' ? 'Relaves/residuo' : 'Tailings/residue'}</span><span><i className="ob-route-swatch water"/>{lang === 'es' ? 'Agua' : 'Water'}</span><span><i className="ob-route-swatch solution"/>{lang === 'es' ? 'Solución/electrolito' : 'Solution/electrolyte'}</span><span><i className="ob-route-swatch reagent"/>{lang === 'es' ? 'Reactivo/fase orgánica' : 'Reagent/organic'}</span><span><i className="ob-route-swatch product"/>{lang === 'es' ? 'Cobre' : 'Copper'}</span><span>{showRoutes ? geometry.routes.length : 0} / {model.streams.length} {lang === 'es' ? 'corrientes enrutadas' : 'streams routed'}</span>
      </> : <><span><i className="ob-plan-swatch process"/>{lang === 'es' ? 'Contornos de referencia por área' : 'Reference area envelopes'}</span>{s.scope === 'water-balance' && <span>{model.coreAssets.length} {lang === 'es' ? 'equipos con aporte de agua' : 'water-bearing assets'}</span>}</>}<span>{lang === 'es' ? 'Las posiciones y tasas son de referencia; no son geometría ni telemetría de sitio.' : 'Positions and rates are authored references, not surveyed geometry or site telemetry.'}</span></div>
      {selectedArea && <AreaPlanFlowLedger s={s} model={model} activeStreamId={activeRouteId} onHoverStream={setHoveredStreamId} onSelectStream={setActiveStreamId}/>}
      {overviewPlan && <AreaPreview s={s} areaId={previewArea}/>}
    </div>
  </AtlasFrame>;
}

function AreaPlanFlowLedger({ s, model, activeStreamId, onHoverStream, onSelectStream }: { s: ViewState; model: AreaModel; activeStreamId: string | null; onHoverStream: (id: string | null) => void; onSelectStream: (id: string) => void }) {
  const lang = useShellLang();
  const flows = [
    ...model.incoming.map((stream) => ({ stream, direction: 'in' as const })),
    ...model.internalStreams.map((stream) => ({ stream, direction: 'area' as const })),
    ...model.outgoing.map((stream) => ({ stream, direction: 'out' as const })),
  ];
  const assets = new Map(model.assets.map((asset) => [asset.id, asset]));
  const label = (id: string) => `${id} · ${assets.get(id)?.name[lang] ?? id}`;
  const water = model.scope === 'water-balance';
  const title = water ? (lang === 'es' ? 'Transferencias de agua de referencia' : 'Reference water transfers') : (lang === 'es' ? 'Corrientes de proceso del área' : 'Area process streams');
  if (!flows.length) return <section className="ob-site-flow-ledger" aria-label={title} data-area-flow-ledger={model.scope}>
    <div><span className="ob-eyebrow">{lang === 'es' ? 'CONTEXTO DE PROCESO' : 'PROCESS CONTEXT'}</span><h3>{title}</h3></div>
    <p className="ob-area-empty">{lang === 'es' ? 'El contrato no define corrientes para esta área.' : 'The contract defines no streams for this area.'}</p>
  </section>;
  return <section className="ob-site-flow-ledger" aria-label={title} data-area-flow-ledger={model.scope}>
    <div className="ob-site-flow-heading">
      <div><span className="ob-eyebrow">{lang === 'es' ? 'CONTEXTO DE PROCESO' : 'PROCESS CONTEXT'}</span><h3>{title}</h3></div>
      <span>{model.internalStreams.length} {lang === 'es' ? 'internas' : 'in-area'} · {model.incoming.length} {lang === 'es' ? 'entradas' : 'in'} · {model.outgoing.length} {lang === 'es' ? 'salidas' : 'out'}</span>
    </div>
    <div className="ob-site-flow-table-scroll" role="region" aria-label={lang === 'es' ? 'Tabla desplazable de corrientes' : 'Scrollable process stream table'} tabIndex={0}>
      <table className="ob-site-flow-table">
        <thead><tr>
          <th scope="col">{lang === 'es' ? 'Dirección' : 'Direction'}</th>
          <th scope="col">{lang === 'es' ? 'Material' : 'Material'}</th>
          <th scope="col">{lang === 'es' ? 'Tasa de referencia' : 'Reference rate'}</th>
          {s.live !== null && <th scope="col">{lang === 'es' ? 'Medición vinculada' : 'Bound measurement'}</th>}
          <th scope="col">{lang === 'es' ? 'Origen' : 'From'}</th>
          <th scope="col" aria-label={lang === 'es' ? 'Dirección del flujo' : 'Flow direction'}></th>
          <th scope="col">{lang === 'es' ? 'Destino' : 'To'}</th>
          <th scope="col">{lang === 'es' ? 'Evidencia' : 'Evidence'}</th>
        </tr></thead>
        <tbody>{flows.map(({ stream, direction }) => <tr key={stream.id} data-stream-id={stream.id} data-active={activeStreamId === stream.id} onMouseEnter={() => onHoverStream(stream.id)} onMouseLeave={() => onHoverStream(null)} onFocusCapture={() => onHoverStream(stream.id)} onBlurCapture={() => onHoverStream(null)}>
          <th scope="row"><span className={`ob-site-flow-direction ${direction}`}>{direction === 'area' ? (lang === 'es' ? 'INTERNA' : 'IN-AREA') : direction === 'in' ? (lang === 'es' ? 'ENTRADA' : 'IN') : (lang === 'es' ? 'SALIDA' : 'OUT')}</span></th>
          <td>{streamMaterialLabel(stream.material, lang)}</td>
          <td className="ob-site-flow-rate">{formatValue(water ? stream.water_m3_h : stream.nominal, lang, 1)} <small>{water ? 'm³/h' : stream.unit}</small></td>
          {s.live !== null && <td>{water && stream.unit !== 'm3/h'
            ? <small>{lang === 'es' ? 'Sin medición del componente agua' : 'No water-component measurement'}</small>
            : <StreamObservation stream={stream} plant={s.plant} live={s.live} now={s.now} lang={lang}/>}</td>}
          <td><button className="ob-site-flow-asset" data-asset-id={stream.source} type="button" aria-label={`${lang === 'es' ? 'Seleccionar equipo' : 'Select equipment'} ${label(stream.source)}`} aria-pressed={s.selected === stream.source} onClick={() => s.onSelect(stream.source)}>{label(stream.source)}</button></td>
          <td className="ob-site-flow-arrow" aria-hidden="true">→</td>
          <td><button className="ob-site-flow-asset" data-asset-id={stream.target} type="button" aria-label={`${lang === 'es' ? 'Seleccionar equipo' : 'Select equipment'} ${label(stream.target)}`} aria-pressed={s.selected === stream.target} onClick={() => s.onSelect(stream.target)}>{label(stream.target)}</button></td>
          <td className="ob-site-flow-evidence"><button className="ob-site-flow-select" type="button" aria-label={`${lang === 'es' ? 'Resaltar corriente' : 'Highlight stream'} ${stream.id}`} aria-pressed={activeStreamId === stream.id} onClick={() => onSelectStream(stream.id)}>{stream.id}</button><small>{lang === 'es' ? 'tasa nominal; no es telemetría' : 'authored rate; not plant telemetry'}</small></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

function EquipmentNode({ s, model, asset, position }: { s: ViewState; model: AreaModel; asset: Asset; position: XY }) {
  const lang = useShellLang();
  const core = model.coreAssets.some((item) => item.id === asset.id);
  const status = assetState(asset, s.trace, s.step, s.method, s.live, s.now, s.plant);
  const streamCount = model.streams.filter((stream) => stream.source === asset.id || stream.target === asset.id).length;
  const name = asset.name[lang].split(/\s+/);
  const lines = name.reduce<string[]>((result, word) => { const last = result.at(-1); if (last && `${last} ${word}`.length <= 18) result[result.length - 1] = `${last} ${word}`; else result.push(word); return result; }, []);
  const nameY = 67;
  return <g className={`ob-schematic-node ${core ? 'core' : 'boundary'} ${status} ${s.selected === asset.id ? 'selected' : ''}`} transform={`translate(${position.x} ${position.y})`} role="button" tabIndex={0} aria-label={`${asset.id} ${asset.name[lang]} · ${status}`} aria-pressed={s.selected === asset.id}
    onMouseEnter={() => s.onHoverAsset(asset.id)} onMouseLeave={() => s.onHoverAsset(null)} onFocus={() => s.onHoverAsset(asset.id)} onBlur={() => s.onHoverAsset(null)} onClick={() => s.onSelect(asset.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onSelect(asset.id); } }}>
    <rect className="ob-node-hit-area" x="-86" y="-62" width="172" height="170" rx="8"/>
    <EquipmentGlyph asset={asset} schematic/>
    <line className="ob-node-port" x1="-80" y1="0" x2="-44" y2="0"/>
    <line className="ob-node-port" x1="44" y1="0" x2="80" y2="0"/>
    <circle className="ob-node-port-dot" cx="-44" cy="0" r="3.5"/><circle className="ob-node-port-dot" cx="44" cy="0" r="3.5"/>

    <text className="ob-node-id" y="45" textAnchor="middle">{asset.id}</text>
    <text className="ob-node-name" y={nameY} textAnchor="middle">{lines.map((line, index) => <tspan key={`${asset.id}-name-${index}`} x="0" dy={index === 0 ? 0 : 14}>{line}</tspan>)}</text>
    <text className="ob-node-context" y={91 + Math.max(0, lines.length - 1) * 12} textAnchor="middle">{streamCount} {lang === 'es' ? 'conexiones' : 'connections'}</text>
    <circle className={`ob-status-mark ${status}`} cx="54" cy="-44" r="6"/>
    <title>{asset.name[lang]} · {asset.description[lang]} · {status}</title>
  </g>;
}

function streamColor(stream: Plant['streams'][number]) {
  return materialStroke(stream.material);
}

function streamValue(stream: Plant['streams'][number], lang: string) {
  return `${formatValue(stream.nominal, lang, 1)} ${stream.unit}`;
}

function BoundaryPort({ s, stream, incoming, position, interactive = true }: { s: ViewState; stream: Plant['streams'][number]; incoming: boolean; position: XY; interactive?: boolean }) {
  const lang = useShellLang();
  const externalId = incoming ? stream.source : stream.target;
  const external = s.plant.assets.find((asset) => asset.id === externalId);
  const areaId = external ? plantAreas(s.plant).find((area) => area.assetIds.includes(external.id))?.id : null;
  const area = areaId ? PLANT_AREAS.find((item) => item.id === areaId) : null;
  const x = incoming ? 10 : 1250;
  const flow = (stream.water_m3_h ?? 0) > 0 && !['water', 'solution', 'electrolyte'].includes(stream.material)
    ? `${streamValue(stream, lang)} · ${formatValue(stream.water_m3_h, lang, 1)} m³/h ${lang === 'es' ? 'agua' : 'water'}`
    : streamValue(stream, lang);
  return <g className={`ob-boundary-port ${incoming ? 'incoming' : 'outgoing'}`} transform={`translate(${x} ${position.y - 47})`} role={areaId && interactive ? 'button' : undefined} tabIndex={areaId && interactive ? 0 : undefined}
    aria-label={`${incoming ? (lang === 'es' ? 'Entrada desde' : 'Incoming from') : (lang === 'es' ? 'Salida hacia' : 'Outgoing to')} ${externalId} · ${area?.name[lang] ?? (lang === 'es' ? 'límite del sitio' : 'site boundary')} · ${streamMaterialLabel(stream.material, lang)} · ${flow}`}
    onClick={areaId && interactive ? () => { s.onScopeChange(areaId, externalId); } : undefined}
    onKeyDown={areaId && interactive ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); s.onScopeChange(areaId, externalId); } } : undefined}>
    <path className="ob-boundary-terminal" d={incoming ? 'M210 47H220M220 47V57' : 'M0 47H-10M-10 47V57'}/>
    <text className="ob-boundary-kicker" x="14" y="20">{incoming ? (lang === 'es' ? 'ENTRADA DESDE' : 'INCOMING FROM') : (lang === 'es' ? 'SALIDA HACIA' : 'OUTGOING TO')}</text>
    <text className="ob-boundary-area" x="14" y="43">{area?.name[lang] ?? (lang === 'es' ? 'Límite del sitio' : 'Site boundary')}</text>
    <text className="ob-boundary-route" x="14" y="65">{stream.id} · {stream.source} → {stream.target}</text>
    <text className="ob-boundary-material" x="14" y="87">{streamMaterialLabel(stream.material, lang)}</text>
    <text className="ob-boundary-flow" x="14" y="104">{flow}</text>
    <title>{stream.id}: {stream.source} → {stream.target} · {flow} · {external?.name[lang] ?? ''} · {lang === 'es' ? 'Referencia sintética' : 'Synthetic reference'}</title>
  </g>;
}

export function AreaSchematicDiagram({ s, model, interactiveBoundaries = true }: { s: ViewState; model: AreaModel; interactiveBoundaries?: boolean }) {
  const lang = useShellLang();
  const diagramScroll = useRef<HTMLDivElement>(null);
  const [selectedStreamId, setSelectedStreamId] = useState<string|null>(null);
  const [hoveredStreamId, setHoveredStreamId] = useState<string|null>(null);
  useEffect(() => { setSelectedStreamId(null); setHoveredStreamId(null); }, [s.scope]);
  const activeStreamId = hoveredStreamId ?? selectedStreamId;
  const selectedStream = model.streams.find(stream => stream.id === selectedStreamId);
  const streamInteraction = (stream: Stream) => ({
    role: 'button' as const, tabIndex: 0, 'aria-pressed': selectedStreamId === stream.id,
    'aria-label': `${stream.id} · ${stream.source} → ${stream.target} · ${streamMaterialLabel(stream.material,lang)}`,
    onMouseEnter: () => setHoveredStreamId(stream.id), onMouseLeave: () => setHoveredStreamId(null),
    onFocus: () => setHoveredStreamId(stream.id), onBlur: () => setHoveredStreamId(null),
    onClick: () => setSelectedStreamId(id => toggleStreamSelection(id,stream.id)),
    onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedStreamId(id => toggleStreamSelection(id,stream.id)); }
    },
  });
  const [detailScale, setDetailScale] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    if (!detailScale) return;
    const region = diagramScroll.current;
    const selected = region?.querySelector<SVGGElement>('.ob-schematic-node.selected');
    if (!region || !selected) return;
    const regionBox = region.getBoundingClientRect(), selectedBox = selected.getBoundingClientRect();
    const delta = selectedBox.left + selectedBox.width / 2 - (regionBox.left + regionBox.width / 2);
    if (Math.abs(delta) > 12) region.scrollBy({ left: delta, behavior: 'smooth' });
  }, [s.selected, s.scope, detailScale]);
  const positions = useMemo(() => new Map([...layoutFor(model)].map(([id, point]) => [id, { x: point.x, y: 40 + point.y * .72 }] as const)), [model]);
  if (model.scope === 'water-balance') return <WaterBalanceDiagram s={s} model={model}/>;
  const coreIds = new Set(model.coreAssets.map((asset) => asset.id));
  const boundaries = model.streams.filter((stream) => coreIds.has(stream.source) !== coreIds.has(stream.target));
  const visibleInternalStreams = model.internalStreams.filter((stream) => (stream.nominal ?? 0) > 0 || (stream.water_m3_h ?? 0) > 0 || s.plant.provenance === 'operator_supplied_unverified');
  const incomingStreams = boundaries.filter((stream) => coreIds.has(stream.target));
  const outgoingStreams = boundaries.filter((stream) => coreIds.has(stream.source));
  const portPositions = new Map<string, number>();
  const assignPorts = (streams: typeof boundaries) => {
    const top = 130, bottom = 510;
    streams.forEach((stream, index) => {
      const y = streams.length === 1 ? (top + bottom) / 2 : top + index * (bottom - top) / (streams.length - 1);
      portPositions.set(stream.id, y);
    });
  };
  assignPorts(incomingStreams);
  assignPorts(outgoingStreams);
  const blockedLabels: DiagramRect[] = [
    ...model.coreAssets.map((asset) => { const p = positions.get(asset.id) ?? sortedFallback(model, asset, 0); return { x: p.x - 82, y: p.y - 68, width: 164, height: 206 }; }),
    ...boundaries.map((stream) => { const incoming = coreIds.has(stream.target); return { x: incoming ? 10 : 1250, y: (portPositions.get(stream.id) ?? 390) - 56, width: 220, height: 112 }; }),
  ];
  const boundaryOffsets = model.scope === 'flotation' ? new Map<string,number>() :
    boundaryPortOffsets(boundaries,coreIds,visibleInternalStreams);
  const occupiedLabels: DiagramRect[] = [];
  return <section className="ob-area-inline-schematic" data-diagram-size={detailScale ? 'detail' : 'fit'} aria-label={lang === 'es' ? 'Esquema detallado del área' : 'Detailed area schematic'}>
    <div className="ob-section-title"><h3>{lang === 'es' ? 'Esquema de proceso del área' : 'Area process schematic'}</h3><span>{model.coreAssets.length} {lang === 'es' ? 'equipos internos' : 'in-area assets'} · {visibleInternalStreams.length} {lang === 'es' ? 'corrientes internas activas' : 'active internal streams'} · {boundaries.length} {lang === 'es' ? 'conectores entre áreas' : 'inter-area connectors'}</span></div>
    <div className="ob-process-legend" aria-label={lang === 'es' ? 'Leyenda del esquema' : 'Schematic legend'}><span><i className="ob-solid"/>{lang === 'es' ? 'Mineral y concentrado' : 'Ore and concentrate'}</span><span><i className="water"/>{lang === 'es' ? 'Agua y solución' : 'Water and solution'}</span><span><i className="tailings"/>{lang === 'es' ? 'Relaves' : 'Tailings'}</span><span>{lang === 'es' ? 'Tasas sintéticas de referencia' : 'Synthetic reference rates'}</span></div>
    <div className="ob-diagram-size-control"><button type="button" aria-pressed={detailScale} onClick={() => setDetailScale(value => !value)}>{detailScale ? (lang === 'es' ? 'Ajustar al ancho' : 'Fit to width') : (lang === 'es' ? 'Ampliar detalles' : 'Enlarge details')}</button><span>{detailScale ? (lang === 'es' ? 'Deslice para recorrer el esquema completo' : 'Scroll to inspect the full schematic') : (lang === 'es' ? 'Esquema completo' : 'Complete schematic')}</span></div>
    <div ref={diagramScroll} className="ob-diagram-scroll" role="region" tabIndex={0} aria-label={lang === 'es' ? 'Esquema desplazable' : 'Scrollable process schematic'}><svg className="ob-process-schematic" viewBox="0 0 1480 640" role="group" aria-label={`${areaName(s.scope, lang)} ${lang === 'es' ? 'esquema detallado' : 'detailed process schematic'}`} data-testid={`area-schematic-${s.scope}`}>
      <defs><marker id="ob-area-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="context-stroke"/></marker></defs>
      <rect className="ob-schematic-sheet" x="8" y="8" width="1464" height="624" rx="18"/>

      {visibleInternalStreams.map((stream, index) => {
        const a = positions.get(stream.source), b = positions.get(stream.target); if (!a || !b) return null;
        const dx = b.x - a.x, vertical = Math.abs(dx) <= 30 && b.y > a.y, backflow = dx < -30 || (Math.abs(dx) <= 30 && b.y < a.y);
        const laneY = 580 - (index % 3) * 20;
        let path = backflow
          ? Math.abs(dx) <= 30
            ? `M${a.x} ${a.y + 68} V${laneY} H${a.x + 130} V${b.y + 68} H${b.x}`
            : `M${a.x} ${a.y + 68} V${laneY} H${b.x} V${b.y + 68}`
          : vertical ? `M${a.x} ${a.y + 68} V${b.y - 68}`
            : `M${a.x + 78} ${a.y} C${a.x + Math.max(90, dx * .34)} ${a.y},${b.x - Math.max(90, dx * .34)} ${b.y},${b.x - 78} ${b.y}`;
        let labelX = backflow && Math.abs(dx) <= 30 ? a.x - 130 : vertical ? a.x + 118 : (a.x + b.x) / 2;
        let labelY = backflow ? laneY - 24 : (a.y + b.y) / 2 + (vertical ? 0 : ((index % 3) - 1) * 31);
        const recycle = model.scope === 'flotation' ? flotationInternalRoute(stream, positions) :
          model.scope === 'leach-sx-ew' ? leachRecycleRoute(stream,positions) : null;
        if (recycle) { path = recycle.path; labelX = recycle.label.x; labelY = recycle.label.y; }
        const label = model.scope === 'flotation' && recycle ? recycle.label : placeDiagramLabel({ x: labelX, y: labelY }, blockedLabels, occupiedLabels, { width: 156, height: 40 }, { left: 230, top: 58, right: 1250, bottom: 590 });
        occupiedLabels.push(labelRect(label, { width: 156, height: 40 }));
        const color = streamColor(stream), noFlow = stream.nominal === 0 && stream.water_m3_h === 0;
        return <g key={stream.id} className={`ob-process-stream ${noFlow ? 'no-flow' : ''}`} data-stream-id={stream.id} data-material={stream.material}
          data-muted={!!activeStreamId && activeStreamId !== stream.id} {...streamInteraction(stream)}>
          <path d={path} fill="none" style={{stroke:'transparent',strokeWidth:18,pointerEvents:'stroke'}} aria-hidden="true"/>
          <path data-schematic-line="true" d={path} fill="none" stroke={color} strokeWidth={(stream.water_m3_h ?? 0) > 0 ? 3.5 : 4.2} strokeDasharray={stream.material === 'organic' || noFlow ? '9 7' : undefined} markerEnd="url(#ob-area-arrow)"/>
          <text x={label.x} y={label.y - 3} textAnchor="middle" className="ob-stream-name">{streamMaterialLabel(stream.material, lang)}</text><text x={label.x} y={label.y + 13} textAnchor="middle" className="ob-stream-value">{streamValue(stream, lang)} · {stream.id}</text>
        <title>{stream.id} · {stream.source} → {stream.target} · {streamMaterialLabel(stream.material, lang)} · {streamValue(stream, lang)}{(stream.water_m3_h ?? 0) > 0 ? ` · ${formatValue(stream.water_m3_h, lang, 1)} m³/h ${lang === 'es' ? 'agua' : 'water'}` : ''} · ${stream.delay_s} s</title>
        </g>;
      })}
      {boundaries.map((stream) => {
        const incoming = coreIds.has(stream.target), assetId = incoming ? stream.target : stream.source, node = positions.get(assetId);
        if (!node) return null;
        const port = { x: incoming ? 230 : 1250, y: portPositions.get(stream.id) ?? 390 };
        const nodePort = { x: incoming ? node.x - 44 : node.x + 44, y: node.y + (boundaryOffsets.get(stream.id) ?? 0) };
        const midX = (port.x + nodePort.x) / 2, color = streamColor(stream);
        let path = incoming ? `M${port.x} ${port.y} C${midX} ${port.y},${midX} ${nodePort.y},${nodePort.x} ${nodePort.y}` : `M${nodePort.x} ${nodePort.y} C${midX} ${nodePort.y},${midX} ${port.y},${port.x} ${port.y}`;
        if (model.scope === 'flotation') {
          if (stream.id === 'S22') path = `M${nodePort.x} ${nodePort.y} H600 V600 H1210 V${port.y} H${port.x}`;
          const route = flotationCleanerBoundary(stream, node, port);
          if (route) path = route.path;
        }
        return <g key={`boundary-${stream.id}`} className={`ob-process-stream boundary ${stream.nominal === 0 && stream.water_m3_h === 0 ? 'no-flow' : ''}`} data-stream-id={stream.id} data-material={stream.material}
          data-muted={!!activeStreamId && activeStreamId !== stream.id}>
          <g {...streamInteraction(stream)}>
          <path d={path} fill="none" style={{stroke:'transparent',strokeWidth:18,pointerEvents:'stroke'}} aria-hidden="true"/>
          <path data-schematic-line="true" d={path} fill="none" stroke={color} strokeWidth={(stream.water_m3_h ?? 0) > 0 ? 3.5 : 4.2} strokeDasharray={stream.nominal === 0 && stream.water_m3_h === 0 ? '9 7' : undefined} markerEnd="url(#ob-area-arrow)"/></g><BoundaryPort s={s} stream={stream} incoming={incoming} position={port} interactive={interactiveBoundaries}/></g>;
      })}
      {model.coreAssets.map((asset, index) => <EquipmentNode key={asset.id} s={s} model={model} asset={asset} position={positions.get(asset.id) ?? sortedFallback(model, asset, index)}/>)}
      {boundaries.map(stream => {
        const offset=boundaryOffsets.get(stream.id) ?? 0;
        if (!offset) return null;
        const incoming=coreIds.has(stream.target), node=positions.get(incoming ? stream.target : stream.source);
        return node ? <circle key={`${stream.id}-boundary-port`} cx={node.x+(incoming ? -44 : 44)} cy={node.y+offset}
          r="3.5" fill="var(--color-surface)" stroke={streamColor(stream)} strokeWidth="2"/> : null;
      })}
      {model.scope === 'flotation' && <>
        {visibleInternalStreams.flatMap(stream => {
          const route = flotationInternalRoute(stream, positions);
          return route ? route.ports.map((p, i) => <circle key={`${stream.id}-port-${i}`} cx={p.x} cy={p.y} r="3.5" fill="var(--color-surface)" stroke={streamColor(stream)} strokeWidth="2"/>) : [];
        })}
        {boundaries.filter(stream => coreIds.has(stream.source)).map(stream => {
          const node = positions.get(stream.source), port = {x:1250,y:portPositions.get(stream.id) ?? 390};
          const route = node && flotationCleanerBoundary(stream,node,port);
          return route ? <circle key={`${stream.id}-port`} cx={route.port.x} cy={route.port.y} r="3.5" fill="var(--color-surface)" stroke={streamColor(stream)} strokeWidth="2"/> : null;
        })}
      </>}
    </svg></div>
    {selectedStream && <section className="ob-schematic-stream-detail" aria-label={lang === 'es' ? 'Corriente seleccionada' : 'Selected stream'}>
      <div><strong>{selectedStream.id} · {streamMaterialLabel(selectedStream.material,lang)}</strong>
        <span>{formatValue(selectedStream.nominal,lang,1)} {selectedStream.unit} · {lang === 'es' ? 'aporte de agua' : 'water contribution'} {formatValue(selectedStream.water_m3_h,lang,1)} m³/h · {selectedStream.delay_s} s</span></div>
      <div><button type="button" onClick={() => s.onSelect(selectedStream.source)}>{selectedStream.source}</button>
        <span aria-hidden="true">→</span><button type="button" onClick={() => s.onSelect(selectedStream.target)}>{selectedStream.target}</button>
        <button type="button" onClick={() => setSelectedStreamId(null)}>{lang === 'es' ? 'Limpiar' : 'Clear'}</button></div>
      <small>{lang === 'es' ? 'Tasas de referencia sintéticas' : 'Synthetic reference rates'}</small>
    </section>}
    <AreaPlanFlowLedger s={s} model={model} activeStreamId={activeStreamId} onHoverStream={setHoveredStreamId}
      onSelectStream={id => setSelectedStreamId(previous => toggleStreamSelection(previous,id))}/>
  </section>;
}

function WaterBalanceDiagram({ s, model }: { s: ViewState; model: AreaModel }) {
  const lang = useShellLang();
  const routes = useMemo(() => aggregateWaterRoutes(s.plant), [s.plant]);
  const xy: Partial<Record<AreaId, XY>> = s.plant.provenance === 'operator_supplied_unverified'
    ? Object.fromEntries(PLANT_AREAS.filter(a => a.id !== 'water-balance').map((a, i) => [a.id, { x: 175 + (i % 4) * 375, y: 160 + Math.floor(i / 4) * 320 }])) : {
    utilities: { x: 160, y: 160 }, grinding: { x: 425, y: 150 }, flotation: { x: 700, y: 150 },
    'thickening-filtration': { x: 990, y: 150 }, tailings: { x: 1270, y: 365 }, 'leach-sx-ew': { x: 700, y: 535 },
  };
  const activeAreaIds = new Set(routes.flatMap((route) => [route.sourceArea, route.targetArea]));
  const visibleAreas = PLANT_AREAS.filter((area) => activeAreaIds.has(area.id) && xy[area.id]);
  const internalRoutes = routes.filter((route) => route.sourceArea === route.targetArea);
  const transfers = routes.filter((route) => route.sourceArea !== route.targetArea);
  const waterLabelSize = { width: 180, height: 50 };
  const blockedWaterLabels: DiagramRect[] = visibleAreas.map((area) => { const p = xy[area.id]!; return { x: p.x - 108, y: p.y - 76, width: 216, height: 152 }; });
  const occupiedWaterLabels: DiagramRect[] = [];
  const referenceWater = waterReferenceRates(s.plant);
  const { makeUp, recovered } = s.plant.provenance === 'operator_supplied_unverified' ? { makeUp: null, recovered: null } : referenceWater;
  const sumWater = (rows: typeof routes): number | null => rows.some(r => r.water_m3_h === null) ? null : rows.reduce((sum, r) => sum + (r.water_m3_h ?? 0), 0);
  const routeStats = (areaId: AreaId) => ({
    incoming: sumWater(routes.filter((route) => route.targetArea === areaId)),
    outgoing: sumWater(routes.filter((route) => route.sourceArea === areaId)),
  });
  const label = (areaId: AreaId) => PLANT_AREAS.find((area) => area.id === areaId)!.name[lang];
  return <section className="ob-area-inline-schematic ob-water-balance" aria-label={lang === 'es' ? 'Diagrama de balance de agua' : 'Water balance diagram'}>
    <div className="ob-section-title"><h3>{lang === 'es' ? 'Rutas de agua y solución' : 'Water and solution routes'}</h3><span>{transfers.length} {lang === 'es' ? 'transferencias entre áreas' : 'inter-area transfers'} · {internalRoutes.length} {lang === 'es' ? 'usos internos' : 'in-area uses'} · {lang === 'es' ? 'cierre no calculado' : 'closure not calculated'}</span></div>
    <div className="ob-water-metrics"><Metric label={lang === 'es' ? 'Reposición fresca de referencia' : 'Reference fresh make-up'} value={formatValue(makeUp, lang, 1)} unit="m³/h" note={lang === 'es' ? 'MWT → PWT · aporte sintético' : 'MWT → PWT · authored synthetic flow'}/><Metric label={lang === 'es' ? 'Retorno recuperado de referencia' : 'Reference reclaimed return'} value={formatValue(recovered, lang, 1)} unit="m³/h" note={lang === 'es' ? 'PU2 → PWT · transferencia interna' : 'PU2 → PWT · internal transfer'}/><Metric label={lang === 'es' ? 'Corrientes con aporte de agua' : 'Water-bearing streams'} value={model.streams.length} note={lang === 'es' ? 'incluye pulpas y soluciones' : 'includes slurry and solution'}/></div>
    <span className="ob-diagram-scroll-hint">{lang === 'es' ? 'Deslice dentro del diagrama para recorrerlo en vertical y horizontal' : 'Scroll inside the diagram vertically or horizontally to inspect every area'}</span><div className="ob-diagram-scroll" role="region" tabIndex={0} aria-label={lang === 'es' ? 'Balance de agua desplazable' : 'Scrollable water balance'}><svg className="ob-water-schematic" viewBox="0 0 1480 660" role="img" aria-label={lang === 'es' ? 'Corrientes agregadas de agua entre áreas de proceso' : 'Aggregated water transfers between process areas'}>
      <defs><marker id="ob-water-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="#3e9fba"/></marker></defs>
      <rect className="ob-schematic-sheet" x="25" y="25" width={W - 50} height="610" rx="22"/>
      {transfers.map((route, index) => {
        const a = xy[route.sourceArea], b = xy[route.targetArea]; if (!a || !b) return null;
        const dx = b.x - a.x, dy = b.y - a.y;
        const portOffset = ((index % 5) - 2) * 14;
        const edgePoint = (origin: XY, x: number, y: number, offset: number) => Math.abs(x) >= Math.abs(y)
          ? { x: origin.x + Math.sign(x || 1) * 108, y: origin.y + offset }
          : { x: origin.x + offset, y: origin.y + Math.sign(y || 1) * 76 };
        const start = edgePoint(a, dx, dy, portOffset), end = edgePoint(b, -dx, -dy, -portOffset);
        const middleX = (start.x + end.x) / 2, middleY = (start.y + end.y) / 2 + ((index % 3) - 1) * 42;
        let path = `M${start.x} ${start.y} Q${middleX} ${middleY} ${end.x} ${end.y}`;
        let labelAnchor = { x: middleX, y: middleY };
        const routeKey = `${route.sourceArea}->${route.targetArea}`;
        if (routeKey === 'utilities->grinding') { path = 'M268 160 H317'; labelAnchor = { x: 292, y: 270 }; }
        if (routeKey === 'grinding->flotation') { path = 'M533 150 H592'; labelAnchor = { x: 562, y: 270 }; }
        if (routeKey === 'flotation->thickening-filtration') { path = 'M808 150 H882'; labelAnchor = { x: 845, y: 270 }; }
        if (routeKey === 'utilities->flotation') { path = 'M160 236 V292 H700 V226'; labelAnchor = { x: 430, y: 324 }; }
        if (routeKey === 'flotation->tailings') { path = 'M808 160 V252 H1162 V365'; labelAnchor = { x: 985, y: 324 }; }
        if (routeKey === 'thickening-filtration->utilities') { path = 'M990 74 V54 H160 V84'; labelAnchor = { x: 575, y: 74 }; }
        if (routeKey === 'tailings->utilities') { path = 'M1270 441 V620 H70 V236 H160'; labelAnchor = { x: 1015, y: 586 }; }
        const labelPoint = placeDiagramLabel(labelAnchor, blockedWaterLabels, occupiedWaterLabels, waterLabelSize, { left: 90, top: 65, right: 1390, bottom: 630 });
        occupiedWaterLabels.push(labelRect(labelPoint, waterLabelSize));
        const areaCode: Record<AreaId,string> = { 'mine-extraction':'MINE', 'crushing-stockpiling':'CRUSH', grinding:'GRIND', flotation:'FLOT', 'leach-sx-ew':'LEACH', 'thickening-filtration':'THICK', 'water-balance':'WATER', tailings:'TAIL', utilities:'UTIL' };
        return <g key={route.id} className="ob-water-route"><path d={path} markerEnd="url(#ob-water-arrow)"/><text x={labelPoint.x} y={labelPoint.y - 16} textAnchor="middle">{formatValue(route.water_m3_h, lang, 1)} m³/h</text><text x={labelPoint.x} y={labelPoint.y + 4} textAnchor="middle" className="ob-water-route-count">{route.streamIds.length} {lang === 'es' ? 'corrientes' : 'streams'}</text><text x={labelPoint.x} y={labelPoint.y + 21} textAnchor="middle" className="ob-water-route-name">{areaCode[route.sourceArea]} → {areaCode[route.targetArea]}</text><title>{label(route.sourceArea)} → {label(route.targetArea)} · {route.streamIds.join(', ')}</title></g>;
      })}
      {visibleAreas.map((area) => {
        const p = xy[area.id]!, stats = routeStats(area.id), inArea = sumWater(internalRoutes.filter((route) => route.sourceArea === area.id));
        return <g key={area.id} className="ob-water-area" role="button" tabIndex={0} aria-label={`${area.name[lang]} · ${lang === 'es' ? 'abrir detalle del área' : 'open area detail'}`} onClick={() => s.onScopeChange(area.id)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); s.onScopeChange(area.id); } }}>
          <path className="ob-water-area-rule" d={`M${p.x-108} ${p.y-76}H${p.x+108}M${p.x-108} ${p.y-76}V${p.y-58}`} style={{ '--area-color': area.color } as CSSProperties}/>
          <text x={p.x - 88} y={p.y - 34} className="ob-water-area-kicker">{String(PLANT_AREAS.findIndex(a => a.id === area.id) + 1).padStart(2, '0')} · {lang === 'es' ? 'ÁREA DE PROCESO' : 'PROCESS AREA'}</text>
          <text x={p.x - 88} y={p.y - 8} className="ob-water-area-name">{area.name[lang]}</text>
          <text x={p.x - 88} y={p.y + 18} className="ob-water-area-value">{lang === 'es' ? 'Bruto entra' : 'Gross in'} {formatValue(stats.incoming, lang, 1)} m³/h</text>
          <text x={p.x - 88} y={p.y + 39} className="ob-water-area-value">{lang === 'es' ? 'Bruto sale' : 'Gross out'} {formatValue(stats.outgoing, lang, 1)} m³/h</text>
          {(inArea ?? 0) > 0 && <text x={p.x - 88} y={p.y + 60} className="ob-water-area-value">{lang === 'es' ? 'Uso interno' : 'In-area use'} {formatValue(inArea, lang, 1)} m³/h</text>}
        </g>;
      })}
    </svg></div>
    <p className="ob-water-note">{lang === 'es' ? 'Transferencias brutas agregadas desde el aporte water_m3_h. No representan cierre de balance ni telemetría de sitio.' : 'Gross transfers aggregated from water_m3_h. They do not establish balance closure or represent site telemetry.'}</p>
    <WaterRouteDetails s={s}/>
  </section>;
}

const GLOBAL_PROCESS_POS: Record<AreaId, XY> = {
  'mine-extraction': { x: 250, y: 110 },
  'crushing-stockpiling': { x: 750, y: 110 },
  grinding: { x: 1250, y: 110 },
  flotation: { x: 1250, y: 490 },
  'thickening-filtration': { x: 750, y: 490 },
  'leach-sx-ew': { x: 250, y: 490 },
  'water-balance': { x: 250, y: 920 },
  tailings: { x: 750, y: 920 },
  utilities: { x: 1250, y: 920 },
};

const GLOBAL_OVERVIEW_POS: Record<AreaId, XY> = {
  'mine-extraction': { x: 250, y: 110 },
  'crushing-stockpiling': { x: 750, y: 110 },
  grinding: { x: 1250, y: 110 },
  flotation: { x: 1250, y: 465 },
  'thickening-filtration': { x: 750, y: 465 },
  'leach-sx-ew': { x: 250, y: 465 },
  'water-balance': { x: 250, y: 820 },
  tailings: { x: 750, y: 820 },
  utilities: { x: 1250, y: 820 },
};

type GlobalMapProps = { s: ViewState; overview?: boolean; onPreview?: (id: AreaId | null) => void; linkedSelection?: string | null; onLinkedSelect?: (id: string) => void };
export function GlobalProcessMap(props: GlobalMapProps) {
  return props.s.plant.provenance === 'operator_supplied_unverified'
    ? <SiteAreaMap s={props.s} onPreview={props.onPreview}/>
    : <ReferenceGlobalProcessMap {...props}/>;
}

function ReferenceGlobalProcessMap({ s, overview = false, onPreview, linkedSelection, onLinkedSelect }: GlobalMapProps) {
  const lang = useShellLang();
  const positions = overview ? GLOBAL_OVERVIEW_POS : GLOBAL_PROCESS_POS;
  const areaOf = (assetId: string) => plantAreas(s.plant).find((area) => area.assetIds.includes(assetId));
  const routeGroups = new Map<string, { source: AreaId; target: AreaId; streams: Plant['streams']; nominal: number | null; water: number | null; material: string; unit: string }>();
  for (const stream of s.plant.streams) {
    const source = areaOf(stream.source)?.id, target = areaOf(stream.target)?.id;
    if (!source || !target || source === target) continue;
    const water = stream.water_m3_h ?? 0;
    const material = water > 0 && ['solution', 'electrolyte'].includes(stream.material) ? 'solution' : stream.material;
    const key = `${source}|${target}|${material}|${stream.unit}`;
    const route = routeGroups.get(key) ?? { source, target, streams: [], nominal: 0, water: 0, material, unit: stream.unit };
    route.streams.push(stream); route.nominal = route.nominal === null || stream.nominal === null ? null : route.nominal + stream.nominal; route.water = route.water === null || stream.water_m3_h === null ? null : route.water + water; routeGroups.set(key, route);
  }
  const routes = [...routeGroups.values()];
  const overviewRoutes = useMemo(() => overview ? routeGlobalOverview(GLOBAL_OVERVIEW_POS, routes) : [],
    // Route geometry depends on the graph and mode, not selection or hover state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.plant, overview]);
  return <section className={`ob-global-flowsheet ${overview ? 'overview' : 'schematic'}`} aria-label={lang === 'es' ? 'Flujograma global mina a producto' : 'Global mine-to-product flowsheet'}>
    {!overview && <span className="ob-diagram-scroll-hint">{lang === 'es' ? 'Seleccione un área para abrir su circuito detallado.' : 'Select an area to inspect its detailed process circuit.'}</span>}
    <div className="ob-diagram-scroll" role="region" tabIndex={0} aria-label={lang === 'es' ? 'Flujograma global por área' : 'Global area process flowsheet'}><svg className="ob-global-flowsheet-svg" viewBox={overview ? '0 0 1500 950' : '0 0 1500 1020'} role="img" aria-description={lang === 'es' ? 'Elija una de las nueve áreas para abrir su flujograma detallado. Los caudales son tasas de referencia sintéticas; el balance no está calculado.' : 'Select any of the nine areas to open its detailed flowsheet. Rates are synthetic references; no balance is calculated.'} aria-label={lang === 'es' ? 'Circuito global mina a producto con rutas de proceso y servicio' : 'Global mine-to-product process and service flowsheet'}>
      <defs><marker id="ob-global-flow-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="context-stroke"/></marker>
        <marker id="ob-overview-flow-arrow" markerUnits="userSpaceOnUse" markerWidth="13" markerHeight="13" refX="11" refY="6.5" orient="auto"><path d="M0 0 13 6.5 0 13z" fill="context-stroke"/></marker></defs>
      {!overview && <>
      <text className="ob-flowsheet-lane-title" x="140" y={overview ? 32 : 18}>{lang === 'es' ? '01 · EXTRACCIÓN Y CONCENTRACIÓN' : '01 · EXTRACTION AND CONCENTRATION'}</text>
      <text className="ob-flowsheet-lane-title" x="140" y={overview ? 295 : 300}>{lang === 'es' ? '02 · FLOTACIÓN, LIXIVIACIÓN Y ESPESAMIENTO' : '02 · FLOTATION, LEACHING AND THICKENING'}</text>
      <text className="ob-flowsheet-lane-title water" x="140" y={overview ? 650 : 690}>{lang === 'es' ? '03 · AGUA, RELAVES Y SERVICIOS' : '03 · WATER, TAILINGS AND UTILITIES'}</text>
      </>}
      {routes.map((route, index) => {
        if (overview) {
          const geometry=overviewRoutes[index];
          const water=route.material === 'water' || route.material === 'solution';
          const color=water ? '#39a8c8' : streamColor(route.streams[0]);
          const d=geometry.points.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join(' ');
          const value=`${formatValue(route.nominal,lang,1)} ${route.unit}`;
          return <g key={`${route.source}-${route.target}-${route.material}-${route.unit}`} className={`ob-global-route ${water?'water':'material'}`}>
            <path d={d} fill="none" stroke={color} strokeWidth={3} strokeDasharray={water?'8 6':undefined} markerEnd="url(#ob-overview-flow-arrow)"/>
            <text x={geometry.label.x} y={geometry.label.y-4} textAnchor="middle" className="ob-global-route-label overview">{streamMaterialLabel(route.streams[0].material,lang)}</text>
            <text x={geometry.label.x} y={geometry.label.y+14} textAnchor="middle" className="ob-global-route-value overview">{value}</text>
            <title>{route.source} → {route.target} · {route.streams.map(stream=>stream.id).join(', ')} · {value}</title>
          </g>;
        }
        const a = positions[route.source], b = positions[route.target];
        const dx = b.x - a.x, dy = b.y - a.y;
        const horizontal = Math.abs(dx) >= Math.abs(dy);
        const rowSpan = Math.abs(dy) > 400;
        const trackX = a.x <= b.x ? 72 : 1428;
        const start = horizontal
          ? { x: a.x + Math.sign(dx || 1) * 114, y: a.y + 50 + ((index % 3) - 1) * 7 }
          : { x: rowSpan ? trackX : a.x, y: a.y + Math.sign(dy) * 78 };
        const end = horizontal
          ? { x: b.x - Math.sign(dx || 1) * 114, y: b.y + 50 - ((index % 3) - 1) * 7 }
          : { x: rowSpan ? trackX : b.x, y: b.y - Math.sign(dy) * 78 };
        const color = route.material === 'water' || route.material === 'solution' ? '#39a8c8' : streamColor(route.streams[0]);
        const isWater = route.material === 'water' || route.material === 'solution';
        const lane = horizontal ? (start.x + end.x) / 2 : (start.y + end.y) / 2;
        const d = horizontal
          ? `M${start.x} ${start.y} H${lane} V${end.y} H${end.x}`
          : rowSpan
            ? `M${a.x} ${a.y + Math.sign(dy) * 78} H${trackX} V${end.y} H${b.x}`
            : `M${start.x} ${start.y} V${lane} H${end.x} V${end.y}`;
        // Parallel solids and water return routes share the same elbow between rows.
        // Give each branch its own label lane so IDs and rates never stack on one another.
        const labelShift = route.target === 'tailings' ? -86
          : route.source === 'thickening-filtration' && route.target === 'utilities' ? 86
          : route.source === 'utilities' && route.target === 'grinding' ? 82 : 0;
        const mid = horizontal
          ? { x: lane + labelShift, y: (start.y + end.y) / 2 - 10 - (index % 3) * 8 }
          : { x: (start.x + end.x) / 2 + labelShift, y: lane - 8 };
        // S32 connects the concentrator to the oxide route and its natural mid-lane label
        // collides with the oxide lane heading. Keep the rate label with its stream below it.
        const value = `${formatValue(route.nominal, lang, 1)} ${route.unit}`;
        return <g key={`${route.source}-${route.target}-${route.material}-${route.unit}`} className={`ob-global-route ${isWater ? 'water' : 'material'}`}>
          <path d={d} fill="none" stroke={color} strokeWidth={isWater ? 3 : 4} strokeDasharray={isWater ? '10 7' : undefined} markerEnd="url(#ob-global-flow-arrow)"/>
          <text x={mid.x} y={mid.y} textAnchor="middle" className={`ob-global-route-label ${overview ? 'overview' : ''}`}>{overview ? route.material : route.streams.map((stream) => stream.id).join(', ')}</text>
          <text x={mid.x} y={mid.y + 14} textAnchor="middle" className={`ob-global-route-value ${overview ? 'overview' : ''}`}>{value}</text>
          <title>{route.source} → {route.target} · {route.streams.map((stream) => stream.id).join(', ')} · {value} · {lang === 'es' ? 'tasas de referencia sintéticas' : 'synthetic reference rates'}</title>
        </g>;
      })}
      {availablePlantAreas(s.plant).map((area) => {
        const point = positions[area.id];
        const model = buildAreaModel(s.plant, area.id);
        const reps = representativeAssets(model, 3);
        const selectArea = () => onLinkedSelect ? onLinkedSelect(area.id) : s.onScopeChange(area.id);
        return <g key={area.id} className="ob-global-process-area" data-area-id={area.id} data-linked-id={area.id} data-linked-view="scene" data-linked-selected={linkedSelection === area.id ? 'true' : 'false'} aria-pressed={linkedSelection === area.id} role="button" tabIndex={0} onMouseEnter={() => onPreview?.(area.id)} onMouseLeave={() => onPreview?.(null)} onFocus={() => onPreview?.(area.id)} onBlur={() => onPreview?.(null)} aria-label={`${area.name[lang]} · ${lang === 'es' ? 'abrir circuito' : 'open circuit'}`} onClick={selectArea} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectArea(); } }}>
          <rect className="ob-global-area-hit" x={point.x-114} y={point.y-78} width="228" height="164" fill="transparent" pointerEvents="all"/>
          <path className="ob-global-area-boundary" d={`M${point.x - 114} ${point.y - 78}V${point.y + 86}H${point.x + 114}V${point.y - 78}`} style={{ '--area-color': area.color } as CSSProperties}/>
          <path className="ob-global-area-accent" d={`M${point.x - 114} ${point.y - 76}H${point.x + 114}`} style={{ '--area-color': area.color } as CSSProperties}/>
          <text className="ob-global-area-kicker" x={point.x - 100} y={point.y - 49}>{`AREA ${String(PLANT_AREAS.findIndex(a => a.id === area.id) + 1).padStart(2, '0')}`} · {model.coreAssets.length} {lang === 'es' ? 'equipos' : 'assets'}</text>
          <text className="ob-global-area-name" x={point.x - 100} y={point.y - 23}>{area.name[lang]}</text>
          <g className="ob-global-area-assets">{reps.map((asset, assetIndex) => <g key={asset.id} transform={`translate(${point.x - 82 + assetIndex * 61} ${point.y + 9})`}><EquipmentGlyph asset={asset} compact/><text x="28" y="54" textAnchor="middle">{asset.id}</text></g>)}</g>
          <title>{area.name[lang]} · {area.purpose[lang]} · {model.coreAssets.length} assets · {areaEvidenceCount(s, model)} CAOS links · {lang === 'es' ? 'Seleccione para abrir el flujograma detallado.' : 'Select to open the detailed flowsheet.'}</title>
        </g>;
      })}
    </svg></div>
    {!overview&&<div className="ob-plan-legend"><span><i className="ob-plan-swatch"/>{lang === 'es' ? 'Mineral / sólidos' : 'Ore / solids'}</span><span><i className="ob-plan-swatch water"/>{lang === 'es' ? 'Agua / soluciones' : 'Water / solutions'}</span><span>{lang === 'es' ? 'Tasas de referencia sintéticas · balance no calculado' : 'Synthetic reference rates · balance not calculated'}</span></div>}
  </section>;
}

export function ProcessSchematicView({ s }: { s: ViewState }) {
  const model = useMemo(() => buildAreaModel(s.plant, s.scope), [s.plant, s.scope]);
  return <AtlasFrame s={s} title={{ en: 'Process schematic', es: 'Esquema de proceso' }}>
    <div className="ob-atlas-view" data-scope={s.scope} data-view="schematic">{s.scope !== 'global' && <AreaFocusMetrics s={s} model={model}/>}
      {s.scope === 'global' && s.plant.provenance !== 'operator_supplied_unverified' ? <GlobalProcessMap s={s}/> : s.plant.provenance === 'operator_supplied_unverified'
        ? <SiteTopologySchematic key={s.plant.revision + ':' + s.scope} s={s} model={model}/>
        : <><AreaSchematicDiagram s={s} model={model}/><AreaProcessGuide areaId={model.area!.id}/></>}
    </div>
  </AtlasFrame>;
}

