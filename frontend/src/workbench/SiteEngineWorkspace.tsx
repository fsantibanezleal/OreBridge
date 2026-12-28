import { useShellLang } from '@fasl-work/caos-app-shell';
import { SITE_MODEL_NAMES, SITE_RESULT_LABELS, siteResultFacts, siteResultState } from '../engine/site-engine-presentation';
import { siteBindingsInScope } from './site-engine-scope';
import { formatValue, liveValue } from './model';
import { SiteEnginePanel } from './SiteEnginePanel';
import type { ViewState } from './views';

/** Operator mappings are scoped to the current area and always retain their site identities. */
export function SiteEngineWorkspace({s}:{s:ViewState}) {
  const lang=useShellLang(), t=(en:string,es:string)=>lang==='es'?es:en;
  const bindings=siteBindingsInScope(s.plant,s.scope,s.siteBindings??[]);
  const selected=bindings.find(b=>b.asset_id===s.selected);
  return <section className="ob-engine-workspace" aria-label={t('Operator engine workspace','Espacio de motores del operador')}>
    <header><h3>{t('Operator engine integrations','Integraciones de motores del operador')}</h3>
      <p>{t('Configured models use explicitly mapped site measurements or historian windows. Model outputs retain their input times and are not plant measurements.',
        'Los modelos configurados usan mediciones o ventanas históricas explícitas del sitio. Los resultados conservan las horas de entrada y no son mediciones de planta.')}</p></header>
    {!bindings.length?<p className="ob-area-empty">{t('No engine bindings are configured for this area.','No hay enlaces de motores configurados para esta área.')}</p>:
      <div className="ob-engine-table-scroll"><table className="ob-engine-table"><thead><tr>
        <th>{t('Site equipment','Equipo del sitio')}</th><th>{t('Engine','Motor')}</th>
        <th>{t('Input channels','Canales de entrada')}</th><th>{t('Last result','Último resultado')}</th>
      </tr></thead><tbody>{bindings.map(b=>{
        const asset=s.plant.assets.find(a=>a.id===b.asset_id);
        const result=s.siteResults?.get(b.asset_id), state=siteResultState(result,s.live,s.plant,s.now);
        const facts=result?siteResultFacts(result):null;
        return <tr key={b.asset_id} data-site-engine={b.model} data-selected={selected===b}>
          <td><button type="button" aria-pressed={selected===b} onClick={()=>s.onSelect(b.asset_id)}>{b.asset_id}</button>
            <small>{asset?.name[lang]}</small></td>
          <td><strong>{SITE_MODEL_NAMES[b.model]}</strong></td>
          <td><ul>{Object.entries(b.tags).map(([role,id])=>{
            const tag=s.plant.tags.find(t=>t.tag_id===id), row=s.live?.find(r=>r.tag_id===id);
            const value=row?liveValue(row,s.now,s.plant):null;
            return <li key={role}><span>{tag?.label[lang]??role} · <code>{id}</code></span>
              <strong>{value===null?t('Unavailable','No disponible'):formatValue(value,lang)+' '+tag?.unit}</strong></li>;
          })}</ul></td>
          <td><small>{SITE_RESULT_LABELS[state][lang]}</small>{facts&&<>
            <time dateTime={facts.time}>{facts.time}</time>
            <ul>{facts.metrics.map(m=><li key={m.label.en}><span>{m.label[lang]}</span>
              <strong>{formatValue(m.value,lang,4)} {m.unit}</strong></li>)}</ul>
          </>}</td>
        </tr>;
      })}</tbody></table></div>}
    {selected&&<article className="ob-engine-source"><header><h4>{selected.asset_id} · {SITE_MODEL_NAMES[selected.model]}</h4></header>
      {s.siteResults?.get(selected.asset_id) && <p className="ob-note">{SITE_RESULT_LABELS[siteResultState(s.siteResults.get(selected.asset_id),s.live,s.plant,s.now)][lang]}
        {' · '}{siteResultFacts(s.siteResults.get(selected.asset_id)!).engine}
        {' · '}{siteResultFacts(s.siteResults.get(selected.asset_id)!).version}
        <small className="ob-path"><code>SHA-256 {siteResultFacts(s.siteResults.get(selected.asset_id)!).sha}</code></small></p>}
      {s.runSiteEngine&&<SiteEnginePanel key={selected.model+selected.asset_id} s={s} binding={selected}/>}
    </article>}
    {!selected&&bindings.length>0&&<p className="ob-note">{t('Select equipment to run and inspect its model.','Seleccione un equipo para ejecutar e inspeccionar su modelo.')}</p>}
  </section>;
}
