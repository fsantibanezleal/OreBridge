import { useState } from 'react';
import { useShellLang } from '@fasl-work/caos-app-shell';
import type { EngineEvidence, Plant } from '../lib/contract.types';
import { formatValue } from './model';
import { BedblendTerrain } from './BedblendTerrain';
import { MillChargeAngles } from './MillChargeAngles';

type Record = EngineEvidence['records'][number];

/** Published outputs stay in their original units and retain their source binding. */
export function EngineEvidenceWorkspace({ records, plant, selected, scope, onSelect }: {
  records: Record[]; plant: Plant; selected: string; scope: string; onSelect: (id: string) => void;
}) {
  const lang = useShellLang();
  const [choice, setChoice] = useState<{ id: string; asset: string; scope: string } | null>(null);
  const current = records.find(r => r.id === choice?.id && choice.asset === selected && choice.scope === scope)
    ?? records.find(r => r.asset_id === selected);
  const name = (id: string) => plant.assets.find(a => a.id === id)?.name[lang] ?? id;
  const lane = (r: Record) => r.lane === 'executed_model'
    ? (lang === 'es' ? 'Modelo ejecutado' : 'Executed model')
    : (lang === 'es' ? 'Resultado publicado' : 'Published result');
  return <section className="ob-engine-workspace" aria-label={lang === 'es' ? 'Evidencia de motores' : 'Engine evidence'}>
    <header>
      <h3>{lang === 'es' ? 'Resultados vinculados al área' : 'Results bound to this area'}</h3>
      <p>{lang === 'es'
        ? 'Resultados de referencia externos. Los valores conservan las unidades y el alcance de su fuente. No son mediciones de planta.'
        : 'External reference results. Values retain their source units and scope. They are not plant measurements.'}</p>
    </header>
    {records.length === 0 ? <p className="ob-area-empty">{lang === 'es'
      ? 'No hay resultados de motores vinculados a los equipos de esta área.'
      : 'No engine results are bound to equipment in this area.'}</p> : <>
      <div className="ob-engine-table-scroll">
        <table className="ob-engine-table">
          <thead><tr>
            <th>{lang === 'es' ? 'Equipo' : 'Equipment'}</th>
            <th>{lang === 'es' ? 'Motor y origen' : 'Engine and origin'}</th>
            <th>{lang === 'es' ? 'Resultados' : 'Outputs'}</th>
          </tr></thead>
          <tbody>{records.map(r => <tr key={r.id} data-engine-record={r.id} data-selected={current?.id === r.id}>
            <td><strong>{r.asset_id}</strong><small>{name(r.asset_id)}</small></td>
            <td><button type="button" aria-pressed={current?.id === r.id} onClick={() => {
              setChoice({ id: r.id, asset: r.asset_id, scope });
              onSelect(r.asset_id);
            }}>{r.id}</button><small>{lane(r)} · {r.version}</small></td>
            <td><ul>{r.metrics.map((m, i) => <li key={i}>
              <span>{lang === 'es' && m.label_es ? m.label_es : m.label}</span>
              <strong>{formatValue(m.value, lang, 4)} {m.unit}</strong>
            </li>)}</ul></td>
          </tr>)}</tbody>
        </table>
      </div>
      {current ? <article className="ob-engine-source" aria-label={lang === 'es' ? 'Fuente seleccionada' : 'Selected source'}>
        <header>
          <h4>{current.asset_id} · {current.id}</h4>
          <a href={current.source_url} target="_blank" rel="noreferrer">
            {lang === 'es' ? 'Abrir fuente exacta' : 'Open exact source'} 
          </a>
        </header>
        <p>{lang === 'es' && current.provenance_es ? current.provenance_es : current.provenance}</p>
        {current.id === 'bedblend' && <BedblendTerrain key={current.id} record={current} />}
        {current.id === 'milldem' && <MillChargeAngles key={current.id} record={current} />}
        <dl>
          <div><dt>{lang === 'es' ? 'Versión' : 'Version'}</dt><dd>{current.version}</dd></div>
          <div><dt>{lang === 'es' ? 'Licencia' : 'License'}</dt><dd>{current.license}</dd></div>
        </dl>
        <ul>{current.metrics.map((m, i) => <li key={i}>
          {lang === 'es' && m.label_es ? m.label_es : m.label} <code>{m.path ?? 'Unavailable'}</code>
        </li>)}</ul>
      </article> : <p className="ob-note">{lang === 'es'
        ? 'Seleccione un motor para inspeccionar su fuente.'
        : 'Select an engine to inspect its source.'}</p>}
    </>}
  </section>;
}
