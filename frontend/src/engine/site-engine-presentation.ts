import type { LiveHuber, LiveReconciliation, Observation, Plant } from '../lib/contract.types';
import type { LiveMilldem } from './live-milldem';
import type { LiveMinehaul } from './live-minehaul';
import type { LiveBedblend } from './live-bedblend';
import type { SiteExecution, SiteModel } from './site-engine-bindings';
import { modelSnapshotState } from './model-snapshot';

export type SiteResultState = 'configured'|'current'|'earlier'|'unavailable'|'window';
export interface SiteFact { label:{en:string;es:string}; value:number; unit:string }
export interface SiteFacts {
  engine:string; version:string; sha:string; time:string; metrics:SiteFact[];
}

export function siteResultState(result:SiteExecution|undefined, live:Observation[]|null, plant:Plant, now:number):SiteResultState {
  if (!result) return 'configured';
  if (result.model === 'bedblend') return 'window';
  return modelSnapshotState(result.evidence as Observation[],live,plant,now);
}

const fact = (en:string, es:string, value:number, unit:string):SiteFact => ({label:{en,es},value,unit});

/** Summaries retain the model's units and source identity. Full outputs stay in the selected panel. */
export function siteResultFacts(execution:SiteExecution):SiteFacts {
  if (execution.model === 'flotation_rougher' || execution.model === 'flotation_cleaner') {
    const {analysis,huber}=execution.result as {analysis:LiveReconciliation;huber:LiveHuber};
    return {engine:'WLS / Huber',version:analysis.engine.version+' / '+huber.engine.version,
      sha:analysis.engine.source_sha256+' / '+huber.engine.source_sha256,time:analysis.times[0],
      metrics:[fact('WLS concentrate','Concentrado WLS',analysis.estimates[1],'t/h'),
        fact('Huber concentrate','Concentrado Huber',huber.estimates[1],'t/h'),
        fact('WLS tailings','Relaves WLS',analysis.estimates[2],'t/h')]};
  }
  if (execution.model === 'milldem') {
    const r=execution.result as LiveMilldem;
    return {engine:r.engine.id,version:r.engine.version,sha:r.engine.source_sha256,time:r.evaluated_at,
      metrics:[fact('Model power','Potencia del modelo',r.metrics.net_power_kw,'kW'),
        fact('Toe angle','Ángulo de pie',r.metrics.toe_deg,'°'),
        fact('Shoulder angle','Ángulo de hombro',r.metrics.shoulder_deg,'°')]};
  }
  if (execution.model === 'minehaul') {
    const r=execution.result as LiveMinehaul;
    return {engine:r.engine.id,version:r.engine.version,sha:r.engine.source_sha256,time:r.evaluated_at,
      metrics:[fact('Observed cycle equivalent','Equivalente del ciclo observado',r.metrics.observed_equivalent_tph,'t/h'),
        fact('Scenario tonnes','Toneladas del escenario',r.metrics.tonnes,'t'),
        fact('Scenario cycles','Ciclos del escenario',r.metrics.cycles,'cycles')]};
  }
  const r=execution.result as LiveBedblend;
  return {engine:r.engine.id,version:r.engine.version,sha:r.engine.source_sha256,time:r.evaluated_at,
    metrics:[fact('Stack mean','Media apilada',r.stats[0].mean_percent,'%'),
      fact('Reclaim mean','Media recuperada',r.stats[1].mean_percent,'%'),
      fact('Variance ratio','Razón de varianzas',r.variance_ratio,'1')]};
}

export const SITE_MODEL_NAMES:Record<SiteModel,string> = {
  flotation_rougher:'Rougher WLS / Huber',flotation_cleaner:'Cleaner WLS / Huber',
  milldem:'MillDEM',minehaul:'MineHaul',bedblend:'BedBlend',
};
export const SITE_RESULT_LABELS:Record<SiteResultState,{en:string;es:string}> = {
  configured:{en:'Configured, not run',es:'Configurado, sin ejecutar'},
  current:{en:'Matches current snapshot',es:'Coincide con la muestra actual'},
  earlier:{en:'Earlier snapshot',es:'Muestra anterior'},
  unavailable:{en:'Current inputs unavailable',es:'Entradas actuales no disponibles'},
  window:{en:'Historical window comparison',es:'Comparación de ventana histórica'},
};
