import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SurfacePage, useShellLang, type TabDef } from '@fasl-work/caos-app-shell';
import { getJSON, loadCase, loadIndex, useArtifact, type CaseData } from '../api/artifacts';
import type { Plant, EngineEvidence, Observation, SiteSample } from '../lib/contract.types';
import { acceptSnapshot, linked, METHODS, safeStep } from './model';
import { EvidenceView, ModelView, SceneView, TrendsView, type ViewState } from './views';
import { AssetInspector } from './AssetInspector';
import { PlantOverviewView, ProcessSchematicView, SitePlanView } from './AreaVisuals';
import type { PlantScope } from './areas';
import { buildAreaModel, PLANT_AREAS } from './areas';
import { ProcessRail, type ProcessControls } from './ProcessView';
import './plant.css';
import './visualization.css';

type PlantView = 'overview' | 'site-plan' | 'schematic' | '3d' | 'trends' | 'engines';
const VIEWS: Array<{ id: PlantView; en: string; es: string }> = [
  { id: 'overview', en: 'Global overview', es: 'Vista global' },
  { id: 'site-plan', en: '2D site plan', es: 'Plano 2D' },
  { id: 'schematic', en: 'Process schematic', es: 'Esquema de proceso' },
  { id: '3d', en: '3D plant', es: 'Planta 3D' },
  { id: 'trends', en: 'Trends', es: 'Tendencias' },
  { id: 'engines', en: 'CAOS engines', es: 'Motores CAOS' },
];
const asView = (value: string | null): PlantView => value === 'map' ? 'overview' : value === 'diagram' ? 'schematic' : VIEWS.some((view) => view.id === value) ? value as PlantView : 'overview';
const asScope = (value: string | null): PlantScope => value === 'global' || PLANT_AREAS.some((area) => area.id === value) ? value as PlantScope : 'global';

export function Workbench() {
 const lang=useShellLang(), t=(en:string,es:string)=>lang==='es'?es:en;
 const [search,setSearch]=useSearchParams();
 const index=useArtifact(s=>loadIndex(s),[]),graph=useArtifact(s=>getJSON<Plant>('plant.json',s),[]),engines=useArtifact(s=>getJSON<EngineEvidence>('engine-evidence.json',s),[]);
 const [caseId,setCaseId]=useState(()=>search.get('case')??'');
 const selectedCase=caseId||(index.state==='ready'?index.data.default_case:'');
 const loaded=useArtifact(s=>selectedCase?loadCase(selectedCase,s):new Promise<CaseData>(()=>undefined),[selectedCase]);
 const [scope,setScopeState]=useState<PlantScope>(()=>asScope(search.get('area')));
 const [view,setViewState]=useState<PlantView>(()=>asView(search.get('view')));
 const [selected,setSelectedState]=useState(()=>search.get('asset')||'SAG'),[hoveredAsset,setHoveredAsset]=useState<string|null>(null);
 const [step,setStepState]=useState(()=>safeStep(Number(search.get('step')??80),160));
 const [playing,setPlaying]=useState(false),[method,setMethodState]=useState(search.get('method')||'threshold');
 const [analysisMode,setAnalysisMode]=useState<'engines'|'models'>('engines');
 const [overlay,setOverlay]=useState<'observations'|'engines'>('observations');
 const [processControls,setProcessControls]=useState<ProcessControls>({tau:6,current:400,acid:700});
 const [url,setUrl]=useState(''),[token,setToken]=useState(''),[live,setLive]=useState<Observation[]|null>(null),[history,setHistory]=useState<SiteSample[]>([]),[connected,setConnected]=useState(false),[sourceError,setSourceError]=useState(''),[now,setNow]=useState(Date.now());
 useEffect(()=>{if(!connected)return;const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[connected]);
 useEffect(()=>{if(!playing)return;const id=setInterval(()=>setStepState(s=>{if(s>=159){setPlaying(false);return 159;}return s+1;}),250);return()=>clearInterval(id);},[playing]);
 useEffect(()=>{
   if(!connected||graph.state!=='ready')return;const abort=new AbortController();let busy=false;const previous=new Map<string,Observation>();
   async function poll(){if(busy)return;busy=true;try{const u=new URL(url);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('HTTPS gateway or local test endpoint required');
     const r=await fetch(`${url.replace(/\/$/,'')}/api/observations`,{headers:{Authorization:`Bearer ${token}`},signal:abort.signal,cache:'no-store'});if(!r.ok)throw Error(`Gateway HTTP ${r.status}`);const data=await r.json();if(data.schema!=='orebridge.observations/v1'||(graph.state==='ready'&&data.graph_revision!==graph.data.revision)||!Array.isArray(data.records))throw Error('Observation contract mismatch');
     const records=acceptSnapshot(graph.state==='ready'?graph.data: (()=>{throw Error('Graph unavailable');})(),data.records,previous,Date.now());
     if(!abort.signal.aborted){setLive(records);setNow(Date.now());setHistory(h=>[...h,{receivedAt:Date.now(),records}].slice(-180));setSourceError('');}
   }catch(e){if(!abort.signal.aborted){setSourceError(String(e));setLive([]);setHistory(h=>[...h,{receivedAt:Date.now(),records:[]}].slice(-180));}}finally{busy=false;}}
   void poll();const timer=setInterval(()=>void poll(),2000);return()=>{abort.abort();clearInterval(timer);};
 },[connected,url,token,graph.state]);
 const data=loaded.state==='ready'&&loaded.data.manifest.case_id===selectedCase?loaded.data:null;
 const highlight=useMemo(()=>graph.state==='ready'&&selected&&view?linked(graph.data,selected,'downstream'):new Set<string>(),[graph,selected,view]);
 const updateQuery=(values:Record<string,string|null>)=>setSearch(previous=>{const next=new URLSearchParams(previous);for(const [key,value] of Object.entries(values))value===null?next.delete(key):next.set(key,value);return next;},{replace:true});
 useEffect(()=>{
   const nextScope=asScope(search.get('area'));
   const requestedView=asView(search.get('view'));
 const nextView=requestedView;
   setScopeState(nextScope);
   setViewState(nextView);
   setSelectedState(search.get('asset')||'SAG');
   setStepState(safeStep(Number(search.get('step')??80),160));
   setMethodState(search.get('method')||'threshold');
   setCaseId(search.get('case')??'');
 },[search]);
 useEffect(()=>{if(graph.state!=='ready'||scope==='global')return;const core=buildAreaModel(graph.data,scope).coreAssets;if(core.some(asset=>asset.id===selected)||!core[0])return;setSelectedState(core[0].id);updateQuery({asset:core[0].id});},[graph,scope,selected]);
 const chooseView=(next:PlantView)=>{setViewState(next);updateQuery({view:next});};
 const chooseScope=(next:PlantScope)=>{
   setScopeState(next);
   let nextAsset=selected;
   if(next!=='global'&&graph.state==='ready'){
     const core=buildAreaModel(graph.data,next).coreAssets;
     if(!core.some(asset=>asset.id===selected)&&core[0])nextAsset=core[0].id;
   }
   if(nextAsset!==selected)setSelectedState(nextAsset);
   // Overview selection opens the area's detailed process page. When a user
   // drills down from a spatial or 3D view, keep that representation active.
   const nextView:PlantView=next==='global'?'overview':view==='overview'?'schematic':view;
   setViewState(nextView);
   updateQuery({area:next==='global'?null:next,asset:nextAsset,view:nextView});
 };
 const chooseAsset=(id:string)=>{setSelectedState(id);updateQuery({asset:id});};
 const setStep=(next:number)=>{const safe=safeStep(next,160);setStepState(safe);updateQuery({step:String(safe)});};
 const setMethod=(next:string)=>{setMethodState(next);updateQuery({method:next});};
 const chooseCase=(id:string)=>{setCaseId(id);setPlaying(false);setStep(80);updateQuery({case:id});};
 const s:ViewState|null=graph.state==='ready'&&engines.state==='ready'&&data?{plant:graph.data,trace:data.trace,engines:engines.data,selected,hoveredAsset,onHoverAsset:setHoveredAsset,step,method,highlight,playing,live,now,onSelect:chooseAsset,history,processControls,overlay,onOverlay:setOverlay,scope,onScopeChange:chooseScope}:null;
 const pending=<p data-state={loaded.state==='error'?'unavailable':'loading'} className="caos-pending" role="status">{loaded.state==='error'?loaded.error:t('Loading plant and verified replay artifacts…','Cargando planta y artefactos verificados…')}</p>;
 const scopeName=scope==='global'?t('Whole plant','Planta completa'):PLANT_AREAS.find(area=>area.id===scope)?.name[lang]??scope;
 const availableCases=index.state==='ready'?index.data.cases:[];
 const renderView=(active:PlantView):React.ReactNode=>{
   if(!s)return pending;
   if(active==='overview')return <PlantOverviewView s={s}/>;
   if(active==='site-plan')return <SitePlanView s={s}/>;
   if(active==='schematic')return <ProcessSchematicView s={s}/>;
   if(active==='3d')return <SceneView s={s}/>;
   if(active==='trends')return <TrendsView s={s}/>;
   return <div className="ob-analysis-view"><div className="ob-area-nav" role="tablist" aria-label={t('Engine views','Vistas de motores')}><button type="button" role="tab" aria-selected={analysisMode==='engines'} className={`ob-area-chip ${analysisMode==='engines'?'active':''}`} onClick={()=>setAnalysisMode('engines')}>{t('CAOS engine evidence','Evidencia de motores CAOS')}</button><button type="button" role="tab" aria-selected={analysisMode==='models'} className={`ob-area-chip ${analysisMode==='models'?'active':''}`} onClick={()=>setAnalysisMode('models')}>{t('Method comparison','Comparar métodos')}</button></div>{analysisMode==='engines'?<EvidenceView s={s}/>:<ModelView s={s}/>}</div>;
 };
 const controls=<aside className="ob-explorer-side" aria-label={t('Plant inspection and replay controls','Inspección de planta y reproducción')}>
   <section className="ob-side-section"><span className="ob-eyebrow">{t('CURRENT AREA','ÁREA ACTUAL')}</span><h2>{scopeName}</h2><p>{scope==='global'?t('Open an area to inspect its dedicated process diagram, assets, boundaries and connected engine evidence.','Abra un área para inspeccionar su diagrama de proceso, equipos, límites y evidencia de motores.'):PLANT_AREAS.find(area=>area.id===scope)?.purpose[lang]}</p></section>
   <label className="ob-control">{t('Equipment','Equipo')}<select aria-label={t('Equipment','Equipo')} value={selected} onChange={event=>chooseAsset(event.target.value)}>{graph.state==='ready'&&(scope==='global'?graph.data.assets:buildAreaModel(graph.data,scope).coreAssets).map(asset=><option key={asset.id} value={asset.id}>{asset.id} · {asset.name[lang]}</option>)}</select></label>
   {s&&<AssetInspector s={s} assetId={hoveredAsset??selected}/>}
   <details className="ob-side-section" open><summary>{t('Replay and methods','Reproducción y métodos')}</summary>
     <label className="ob-control">{t('Replay case','Caso de reproducción')}<select aria-label={t('Replay case','Caso de reproducción')} value={selectedCase} onChange={event=>chooseCase(event.target.value)}>{availableCases.map(item=><option key={item.case_id} value={item.case_id}>{item.case_id} · {item.title[lang]}</option>)}</select></label>
     <label className="ob-control">{t('Replay time','Tiempo de reproducción')} · {step} s<input type="range" aria-label={t('Replay time','Tiempo de reproducción')} min="0" max="159" step="1" value={step} disabled={live!==null} onChange={event=>{setStep(+event.target.value);setPlaying(false);}}/></label>
     <div className="ob-toolbar"><button disabled={live!==null} onClick={()=>setPlaying(!playing)} aria-pressed={playing}>{playing?t('Pause','Pausar'):t('Play replay','Reproducir')}</button><button disabled={live!==null} onClick={()=>{setStep(0);setPlaying(false);}}>{t('Reset','Reiniciar')}</button></div>
     <label className="ob-control">{t('Discrepancy method','Método de discrepancia')}<select aria-label={t('Discrepancy method','Método de discrepancia')} value={method} disabled={live!==null} onChange={event=>setMethod(event.target.value)}>{METHODS.map(item=><option key={item}>{item}</option>)}</select></label>
   </details>
   <details className="ob-side-section"><summary>{t('Process model controls','Controles del modelo de proceso')}</summary><ProcessRail value={processControls} onChange={setProcessControls}/></details>
   <details className="ob-side-section"><summary>{t('Connect read-only plant source','Conectar fuente de planta de solo lectura')}</summary><p className="ob-note">{t('Credentials stay in memory. Plant observations are never used to run synthetic replay models.','Las credenciales permanecen en memoria. Las observaciones de planta nunca se usan para ejecutar modelos de reproducción sintética.')}</p><label className="ob-control">{t('Gateway URL','URL del gateway')}<input type="url" value={url} disabled={connected} onChange={event=>setUrl(event.target.value)} placeholder="https://gateway.example"/></label><label className="ob-control">{t('Access token','Token de acceso')}<input type="password" autoComplete="off" value={token} disabled={connected} onChange={event=>setToken(event.target.value)}/></label><button disabled={!connected&&(!url||!token)} onClick={()=>{if(connected){setConnected(false);setLive(null);setHistory([]);setToken('');setSourceError('');}else{setPlaying(false);setLive([]);setHistory([]);setConnected(true);}}}>{connected?t('Disconnect','Desconectar'):t('Connect read-only','Conectar solo lectura')}</button>{sourceError&&<p role="alert">{sourceError}</p>}</details>
 </aside>;
 const liveState=<span className={`ob-live-state ${live===null?'synthetic':sourceError?'unavailable':'live'}`}><i/>{live===null?t('Synthetic reference','Referencia sintética'):sourceError?t('Source unavailable','Fuente no disponible'):t('Read-only plant source','Fuente de planta de solo lectura')}</span>;
 const areaControl=<label className="ob-area-control"><span>{t('Area','Área')}</span><select aria-label={t('Plant area','Área de planta')} value={scope} onChange={event=>chooseScope(event.target.value as PlantScope)}><option value="global">{t('Whole plant','Planta completa')}</option>{PLANT_AREAS.map(area=><option key={area.id} value={area.id}>{area.name[lang]}</option>)}</select></label>;
 const focused=search.get('focus')==='1';
 const focusConfig=<div className="ob-stage-config" aria-label={t('View configuration','Configuración de vista')}>
   <label>{t('Replay case','Caso de reproducción')}<select aria-label={t('Focus replay case','Caso de reproducción en enfoque')} value={selectedCase} onChange={event=>chooseCase(event.target.value)}>{availableCases.map(item=><option key={item.case_id} value={item.case_id}>{item.case_id} · {item.title[lang]}</option>)}</select></label>
   <label>{t('Replay time','Tiempo de reproducción')} · {step} s<input type="range" aria-label={t('Focus replay time','Tiempo de reproducción en enfoque')} min="0" max="159" step="1" value={step} disabled={live!==null} onChange={event=>{setStep(+event.target.value);setPlaying(false);}}/></label>
   <div className="ob-stage-config-actions"><button disabled={live!==null} onClick={()=>setPlaying(!playing)} aria-pressed={playing}>{playing?t('Pause','Pausar'):t('Play replay','Reproducir')}</button><button disabled={live!==null} onClick={()=>{setStep(0);setPlaying(false);}}>{t('Reset','Reiniciar')}</button></div>
   <label>{t('Discrepancy method','Método de discrepancia')}<select aria-label={t('Focus discrepancy method','Método de discrepancia en enfoque')} value={method} disabled={live!==null} onChange={event=>setMethod(event.target.value)}>{METHODS.map(item=><option key={item}>{item}</option>)}</select></label>
   <details className="ob-stage-config-model"><summary>{t('Process model','Modelo de proceso')}</summary><ProcessRail value={processControls} onChange={setProcessControls}/></details>
   <details className="ob-stage-config-source"><summary>{live!==null?t('Read-only source','Fuente de solo lectura'):t('Connect read-only source','Conectar fuente de solo lectura')}</summary><div><label>{t('Gateway URL','URL del gateway')}<input type="url" value={url} disabled={connected} onChange={event=>setUrl(event.target.value)} placeholder="https://gateway.example"/></label><label>{t('Access token','Token de acceso')}<input type="password" autoComplete="off" value={token} disabled={connected} onChange={event=>setToken(event.target.value)}/></label><button disabled={!connected&&(!url||!token)} onClick={()=>{if(connected){setConnected(false);setLive(null);setHistory([]);setToken('');setSourceError('');}else{setPlaying(false);setLive([]);setHistory([]);setConnected(true);}}}>{connected?t('Disconnect','Desconectar'):t('Connect read-only','Conectar solo lectura')}</button>{sourceError&&<p role="alert">{sourceError}</p>}</div></details>
 </div>;
 const tabs:TabDef[]=VIEWS.map(item=>{const label=item.id==='overview'&&scope!=='global'?t('Area overview','Vista del área'):item[lang];return {id:item.id,label,content:<div className="ob-view-layout" aria-label={`${scopeName} · ${label}`}>{!focused&&!(view==='overview'&&scope==='global')&&controls}<div className="ob-explorer-stage"><div className="ob-plot-layout"><div className="ob-focus-layout">{focused&&focusConfig}{renderView(item.id)}{s&&<div className="ob-stage-inspector"><AssetInspector s={s} assetId={hoveredAsset??selected} focus/></div>}</div></div></div></div>,focus:{title:label,description:scopeName}};});

 const pageTitle=scope==='global'?t('Mine and mineral processing plant','Mina y planta de procesamiento mineral'):scopeName;
 return <SurfacePage title={{en:pageTitle,es:pageTitle}} lede={scope==='global'?t('Mine to plant · global and area views','Mina a planta · vistas globales y por área'):PLANT_AREAS.find(area=>area.id===scope)?.purpose[lang]} actions={<div className="ob-surface-actions">{areaControl}{liveState}</div>} tabs={tabs} value={view} onChange={id=>chooseView(id as PlantView)} deepLinkView="view" ariaLabel={{en:'Plant views',es:'Vistas de planta'}} instrument focus />;
}
