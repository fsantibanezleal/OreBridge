import { useMemo, useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { EngineEvidence } from '../lib/contract.types';
import './bedblend-terrain.css';

type Record = EngineEvidence['records'][number];
type Terrain = NonNullable<Record['geometry']>;

/** BedBlend stores cell-centre elevations in row-major order, j * nx + i. */
export function bedblendTerrain(record: Record): Terrain | null {
  if (record.id !== 'bedblend' || record.asset_id !== 'ROM' || record.lane !== 'executed_model' ||
      record.version !== '0.7.3' || record.source_url !== 'https://pypi.org/project/bedblend/0.7.3/' ||
      record.result_sha256 !== 'bdd3425fe8f63622cb6852870e578ae8e746cfe1e93d7fce48512780bc349357') return null;
  const g = record.geometry;
  if (!g || g.nx !== 40 || g.ny !== 40 || g.cell_m !== 3 || g.heights_m.length !== g.nx * g.ny ||
      g.heights_m.some(z => !Number.isFinite(z) || z < 0)) return null;
  return g;
}

/** A cell is sampled exactly; no elevation interpolation is used for inspection. */
export function terrainCell(g: Terrain, x: number, y: number) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= g.nx || y >= g.ny) return null;
  return { x: (x + .5) * g.cell_m, y: (y + .5) * g.cell_m, z: g.heights_m[y * g.nx + x] };
}

function shade(z: number, max: number) {
  const t = max > 0 ? Math.max(0, Math.min(1, z / max)) : 0;
  const a = [65, 94, 102], b = [222, 172, 95];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}

/** Orthographic projection of the sampled surface. Larger grids are decimated only for display. */
export function terrainSurface(g: Terrain, max: number) {
  const stride = Math.max(1, Math.ceil(Math.max(g.nx, g.ny) / 40));
  const xs = Array.from({ length: Math.ceil((g.nx - 1) / stride) + 1 }, (_, i) => Math.min(i * stride, g.nx - 1));
  const ys = Array.from({ length: Math.ceil((g.ny - 1) / stride) + 1 }, (_, i) => Math.min(i * stride, g.ny - 1));
  const extent = Math.max(g.nx, g.ny);
  const project = (x: number, y: number) => {
    const z = g.heights_m[y * g.nx + x];
    return [200 + (x - y - (g.nx - g.ny) / 2) * 170 / extent,
      30 + (x + y) * 105 / extent + 30 * (max ? 1 - z / max : 1)];
  };
  const faces: { points: string; fill: string }[] = [];
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const x = xs[i], xx = xs[i + 1], y = ys[j], yy = ys[j + 1];
    const corners = [[x, y], [xx, y], [xx, yy], [x, yy]];
    const z = corners.reduce((sum, [cx, cy]) => sum + g.heights_m[cy * g.nx + cx], 0) / 4;
    faces.push({ points: corners.map(([cx, cy]) => project(cx, cy).join(',')).join(' '), fill: shade(z, max) });
  }
  return { faces, project };
}

export function BedblendTerrain({ record }: { record: Record }) {
  const lang = useShellLang();
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const g = useMemo(() => bedblendTerrain(record), [record]);
  const [mode, setMode] = useState<'plan' | 'surface'>('plan');
  const [cell, setCell] = useState({ x: 0, y: 0 });
  const max = g ? Math.max(...g.heights_m) : 0;
  const surface = useMemo(() => g && mode === 'surface' ? terrainSurface(g, max) : null, [g, mode, max]);
  const tiles = useMemo(() => g ? g.heights_m.map((z, i) => <rect key={i}
    x={i % g.nx * 360 / g.nx} y={Math.floor(i / g.nx) * 360 / g.nx}
    width={360 / g.nx + .1} height={360 / g.nx + .1} fill={shade(z, max)} />) : [], [g, max]);
  if (!g) return <p role="status">{t('Terrain geometry is unavailable or invalid.', 'La geometría del terreno no está disponible o es inválida.')}</p>;
  const x = Math.min(cell.x, g.nx - 1), y = Math.min(cell.y, g.ny - 1);
  const sample = terrainCell(g, x, y)!;
  const num = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 3 });
  const width = 360, height = width * g.ny / g.nx;
  const selected = surface?.project(x, y);
  return <section className="ob-terrain" aria-label={t('BedBlend terrain evidence', 'Evidencia del terreno BedBlend')}>
    <h4>{t('Stockpile terrain · BedBlend', 'Terreno de acopio · BedBlend')}</h4>
    <p>{t('Seeded synthetic pad. Elevations are model output at cell centres, not surveyed site elevations.',
      'Plataforma sintética con semilla fija. Las cotas son resultados del modelo en centros de celda, no un levantamiento del sitio.')}</p>
    <div className="ob-terrain-modes" role="group" aria-label={t('Terrain view', 'Vista del terreno')}>
      <button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>{t('Plan', 'Planta')}</button>
      <button type="button" aria-pressed={mode === 'surface'} onClick={() => setMode('surface')}>{t('Surface', 'Superficie')}</button>
    </div>
    {mode === 'plan' ? <svg viewBox={`0 0 ${width} ${height}`} className="ob-terrain-plan" role="img"
      aria-label={t('Elevation plan. Use the cell controls to inspect any cell.', 'Plano de cotas. Use los controles para inspeccionar cualquier celda.')}
      onPointerMove={e => {
        if (e.pointerType === 'touch') return;
        const box = e.currentTarget.getBoundingClientRect();
        const cx = Math.floor((e.clientX - box.left) / box.width * g.nx);
        const cy = Math.floor((e.clientY - box.top) / box.height * g.ny);
        if ((cx !== x || cy !== y) && terrainCell(g, cx, cy)) setCell({ x: cx, y: cy });
      }}
      onPointerDown={e => {
        const box = e.currentTarget.getBoundingClientRect();
        const cx = Math.floor((e.clientX - box.left) / box.width * g.nx);
        const cy = Math.floor((e.clientY - box.top) / box.height * g.ny);
        if (terrainCell(g, cx, cy)) setCell({ x: cx, y: cy });
      }}>
      {tiles}
      <rect x={x * width / g.nx} y={y * height / g.ny} width={width / g.nx} height={height / g.ny}
        fill="none" stroke="white" strokeWidth="2" />
    </svg> : <svg viewBox="0 0 400 270" role="img" aria-label={t('Projected terrain surface', 'Superficie proyectada')}>
      {surface?.faces.map((face, i) => <polygon key={i} points={face.points} fill={face.fill}
        stroke={face.fill} strokeWidth=".5" />)}
      {selected && <circle cx={selected[0]} cy={selected[1]} r="4" fill="white" stroke="#253b43" strokeWidth="1.5" />}
    </svg>}
    <div className="ob-terrain-scale"><i />0 – {num(max)} m · {g.nx} × {g.ny} · {num(g.cell_m)} m {t('cells', 'celdas')}</div>
    <div className="ob-terrain-controls">
      <label>{t('Column', 'Columna')} {x + 1}
        <input type="range" min="0" max={g.nx - 1} value={x} onChange={e => setCell({ x: +e.target.value, y })} /></label>
      <label>{t('Row', 'Fila')} {y + 1}
        <input type="range" min="0" max={g.ny - 1} value={y} onChange={e => setCell({ x, y: +e.target.value })} /></label>
    </div>
    <output>{t('Cell centre', 'Centro de celda')} · x {num(sample.x)} m · y {num(sample.y)} m · z {num(sample.z)} m</output>
    <p>{t('Surface uses a fixed orthographic view with vertical exaggeration. The selected value is the original grid sample.',
      'La superficie usa una vista ortográfica fija con exageración vertical. El valor seleccionado corresponde a la muestra original.')}</p>
  </section>;
}
