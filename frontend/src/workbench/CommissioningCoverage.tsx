import { useEffect, useRef, useState } from 'react';
import { COVERAGE_MODELS, readGatewayCoverage, type Coverage } from './commissioning-coverage';

const names = {
  flotation_rougher: ['Rougher flotation','Flotación rougher'], flotation_cleaner: ['Cleaner flotation','Flotación cleaner'],
  milldem_sag: ['MillDEM · SAG','MillDEM · SAG'], minehaul_trk: ['MineHaul · truck','MineHaul · camión'],
  bedblend_rom: ['BedBlend · ROM','BedBlend · ROM'],
};

export function CommissioningCoverage({url, token, revision, lang}: {
  url: string; token: string; revision: string; lang: 'en'|'es';
}) {
  const t = (en: string, es: string) => lang === 'es' ? es : en;
  const [coverage, setCoverage] = useState<Coverage|null>(null);
  const [state, setState] = useState<'idle'|'loading'|'failed'|'ready'>('idle');
  const request = useRef<AbortController|null>(null);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, [url, token, revision]);
  async function inspect() {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setCoverage(null); setState('loading');
    try {
      const result = await readGatewayCoverage(url, token, revision, controller.signal);
      if (!controller.signal.aborted) { setCoverage(result); setState('ready'); }
    } catch { if (!controller.signal.aborted) setState('failed'); }
  }
  return <section className="ob-side-section" aria-label={t('Engine mapping readiness','Preparación de mapeos de motores')}>
    <h3>{t('Engine mapping readiness','Preparación de mapeos de motores')}</h3>
    <p className="ob-note">{t('Inspect configured inputs and local model settings. This does not read sensors, execute models or establish site acceptance.','Inspeccione las entradas y configuraciones locales. Esto no lee sensores, ejecuta modelos ni acredita aceptación en terreno.')}</p>
    <button type="button" disabled={state==='loading'} onClick={()=>void inspect()}>{t('Inspect mappings','Inspeccionar mapeos')}</button>
    <div aria-live="polite">
      {state==='loading'&&<p>{t('Inspecting…','Inspeccionando…')}</p>}
      {state==='failed'&&<p role="alert">{t('Mapping inspection unavailable or incompatible. Check the gateway version and access.','Inspección no disponible o incompatible. Revise la versión y el acceso al gateway.')}</p>}
      {coverage&&<dl>{COVERAGE_MODELS.map(id=>{
        const row=coverage[id];
        return <div key={id}><dt>{names[id][lang==='es'?1:0]}</dt><dd>
          <strong>{row.declared_inputs_complete?t('Declared inputs complete','Entradas declaradas completas'):t('Mapping incomplete','Mapeo incompleto')}</strong>
          {!!row.missing_tags.length&&<p>{t('Missing','Faltan')}: {row.missing_tags.join(', ')}</p>}
          {!!row.incompatible_basis_tags.length&&<p>{t('Incompatible clock','Reloj incompatible')}: {row.incompatible_basis_tags.join(', ')}</p>}
          {row.mixed_basis&&<p>{t('Mixed freshness clocks','Relojes de frescura mixtos')}</p>}
          {row.configuration!=='not_required'&&<p>{t('Model settings','Configuración del modelo')}: {({configured:t('configured','configurada'),not_configured:t('not configured','sin configurar'),invalid:t('invalid','inválida')})[row.configuration]}</p>}
          <small>{t('Declared tags','Tags declarados')}: {row.required_tags.join(', ')}</small>
        </dd></div>;
      })}</dl>}
    </div>
  </section>;
}
