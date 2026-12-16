import { useId } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { Plant } from '../lib/contract.types';
import { copperRoute } from '../engine/process';
import { CopperEquipmentSection } from './CopperEquipmentSection';
import { formatValue } from './model';

export function CopperRouteDiagram({ plant, selected, onSelect, result }: {
  plant: Plant; selected: string; onSelect: (id: string) => void; result: ReturnType<typeof copperRoute>;
}) {
  const lang = useShellLang();
  const marker = 'copper-arrow-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const rate = (v: number) => `${formatValue(v, lang, 2)} kg/h`;
  const stations = [
    { id: 'LCH', x: 220, label: t('Leach', 'Lixiviación'), output: result.dissolved, active: selected === 'LCH' },
    { id: 'SX1', x: 520, label: t('Two-stage SX', 'SX de dos etapas'), output: result.transferred, active: selected === 'SX1' || selected === 'SX2' },
    { id: 'EW1', x: 820, label: t('Electrowinning', 'Electroobtención'), output: result.cathode, active: selected === 'EW1' },
  ];
  return <div className="ob-copper-route">
    <header>
      <h3>{t('Copper material balance', 'Balance de material de cobre')}</h3>
      <p>{t('Synthetic steady-state reference · select equipment to inspect the route.',
        'Referencia sintética estacionaria · seleccione equipo para inspeccionar la ruta.')}</p>
    </header>
    <div className="ob-copper-scroll" tabIndex={0} aria-label={t('Scrollable copper balance diagram', 'Diagrama desplazable del balance de cobre')}>
      <svg viewBox="0 0 1040 360" role="group" aria-label={t('Directed copper flows', 'Flujos dirigidos de cobre')}>
        <defs>
          <marker id={marker} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
            <path d="M0 0L7 3.5L0 7z" fill="var(--color-accent)" />
          </marker>
        </defs>
        <g className="ob-copper-pipes" markerEnd={`url(#${marker})`}>
          <path d="M12 152H139" />
          <path d="M300 152H439" />
          <path d="M600 152H739" />
          <path d="M900 152H1025" />
          <path d="M220 226V278" />
          <path d="M520 226V278" />
          <path d="M820 226V278" />
        </g>
        <g className="ob-copper-stream-label">
          <text x="75" y="115">{t('Feed Cu', 'Cu de alimentación')}</text>
          <text x="75" y="136">{rate(result.feed)}</text>
          <text x="370" y="115">{t('Dissolved Cu', 'Cu disuelto')}</text>
          <text x="370" y="136">{rate(result.dissolved)}</text>
          <text x="670" y="115">{t('Transferred Cu', 'Cu transferido')}</text>
          <text x="670" y="136">{rate(result.transferred)}</text>
          <text x="965" y="115">{t('Cathode Cu', 'Cu catódico')}</text>
          <text x="965" y="136">{rate(result.cathode)}</text>
        </g>
        {stations.map(station => {
          if (!plant.assets.some(a => a.id === station.id)) return null;
          return <g key={station.id} className="ob-copper-station" data-copper-unit={station.id} data-selected={station.active}
            role="button" tabIndex={0} aria-pressed={station.active}
            aria-label={`${station.id} · ${station.label}`}
            onClick={() => onSelect(station.id)} onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(station.id); }
            }}>
            <title>{station.label} · {rate(station.output)}</title>
            <rect className="ob-copper-hit" x={station.x - 80} y="22" width="160" height="202" rx="6" />
            <text x={station.x} y="45" className="ob-copper-station-title">{station.id}</text>
            {station.active && <path className="ob-copper-selected-line" d={`M${station.x-20} 51h40`} />}
            <text x={station.x} y="67">{station.label}</text>
            <CopperEquipmentSection unit={station.id as 'LCH' | 'SX1' | 'EW1'} x={station.x - 72} y={88}/>
            <text x={station.x} y="216" className="ob-copper-station-value">
              {station.id === 'LCH' ? `${formatValue(result.acidUsed, lang)} kg/h ${t('acid', 'ácido')}`
                : station.id === 'SX1' ? `${formatValue(result.raffinate, lang)} g/L ${t('raffinate', 'refino')}`
                : `${formatValue(result.power, lang)} kW`}
            </text>
          </g>;
        })}
        <g className="ob-copper-branch-label">
          <text x="220" y="301">{t('Residue Cu', 'Cu en residuo')}</text>
          <text x="220" y="324">{rate(result.residue)}</text>
          <g className="ob-copper-station" role="button" tabIndex={0} aria-label="RAF"
            aria-pressed={selected === 'RAF'} data-selected={selected === 'RAF'}
            onClick={() => onSelect('RAF')} onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect('RAF'); }
            }}>
            <rect className="ob-copper-hit" x="445" y="283" width="150" height="52" rx="4" />
            <text x="520" y="301">{t('Raffinate Cu', 'Cu en refino')}</text>
            <text x="520" y="324">{rate(result.dissolved - result.transferred)}</text>
          </g>
          <text x="820" y="301">{t('Cu remaining in solution', 'Cu restante en solución')}</text>
          <text x="820" y="324">{rate(result.transferred - result.cathode)}</text>
        </g>
      </svg>
    </div>
    <p className="ob-note">{t('Selected context', 'Contexto seleccionado')}: {selected} · {
      plant.assets.find(a => a.id === selected)?.name[lang] ?? selected
    }</p>
    <p className="ob-note">{result.solutionLimited
      ? t('Solution copper limits production. Additional current increases power without increasing cathode output.',
        'El cobre en solución limita la producción. Más corriente aumenta la potencia sin aumentar el cobre catódico.')
      : t('Current limits cathode production at these inputs.', 'La corriente limita la producción catódica con estas entradas.')}
      {' '}{t('Specific energy', 'Energía específica')}: {formatValue(result.specificEnergy, lang)} kWh/kg.
    </p>
  </div>;
}
