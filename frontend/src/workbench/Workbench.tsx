import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CaseWorkbench, useShellLang, type RailSection, type WorkbenchGroup } from '@fasl-work/caos-app-shell';
import { getJSON, loadCase, loadIndex, useArtifact, type CaseData } from '../api/artifacts';
import type { Plant, EngineEvidence, Observation, SiteSample } from '../lib/contract.types';
import { acceptSnapshot, assetState, linked, METHODS, safeStep } from './model';
import { EvidenceView, ModelView, SceneView, TrendsView, type ViewState } from './views';
import { AssetInspector } from './AssetInspector';
import { AssetEvidencePreview } from './AssetEvidencePreview';
import { FocusControls } from './FocusControls';
import { CommissioningCoverage } from './CommissioningCoverage';
import { AreaFocusMetrics, AreaInformation, AreaPreview, AreaProcessGuide, PlantOverviewView, ProcessSchematicView, SitePlanView, WaterBalanceFocusSummary } from './AreaVisuals';
import type { AreaId, PlantScope } from './areas';
import { availablePlantAreas, buildAreaModel, PLANT_AREAS } from './areas';
import { readGatewaySiteGraph } from './site-graph';
import { applySiteLayout, readGatewayLayout, type SiteLayout, GatewayConnectionAttempts, gatewayConnectionLabel, gatewayConnectionTransition, gatewayErrorCode, gatewayErrorLabel, historyWindowFromReceipt, readGatewayAlarms, readGatewayHistory, readGatewaySnapshot, snapshotConnectionEvent, type AlarmSnapshot, type GatewayConnectionState } from './gateway';
import { needsFlotationGatewayAnalysis, scopeView, type PlantView } from './scope-view';
import { ProcessRail, type ProcessControls } from './ProcessView';
import { connectionHealth, recordConnectionSample, type ConnectionSample } from './connection-health';
import { readLiveMinehaul } from '../engine/live-minehaul';
import { readLiveMilldem } from '../engine/live-milldem';
import { readLiveBedblend } from '../engine/live-bedblend';
import { readSiteBindings, readSiteEngine, siteSnapshotSequence, isActiveSiteRequest, type SiteBinding, type SiteExecution } from '../engine/site-engine-bindings';
import './plant.css';
import './visualization.css';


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
const groupForView = (view: PlantView) => view === 'overview' || view === 'site-plan' ? 'plant-layout' : view === 'schematic' ? 'process' : view === '3d' ? 'spatial' : view === 'trends' ? 'trends' : 'engines';
const defaultViewForGroup: Record<string, PlantView> = { 'plant-layout': 'overview', process: 'schematic', spatial: '3d', trends: 'trends', engines: 'engines' };

export function Workbench() {
 const lang=useShellLang(), t=(en:string,es:string)=>lang==='es'?es:en;
 const [search,setSearch]=useSearchParams();
 const index=useArtifact(s=>loadIndex(s),[]),baseGraph=useArtifact(s=>getJSON<Plant>('plant.json',s),[]),engines=useArtifact(s=>getJSON<EngineEvidence>('engine-evidence.json',s),[]);
 const [siteLayout,setSiteLayout]=useState<SiteLayout|null>(null);
 const [siteGraph,setSiteGraph]=useState<Plant|null>(null);
 const [siteBindings,setSiteBindings]=useState<SiteBinding[]>([]);
 const [siteResults,setSiteResults]=useState<Map<string,SiteExecution>>(()=>new Map());
 const siteSession=useRef(0);
 const graph=useMemo(()=>baseGraph.state==='ready'&&siteLayout?{state:'ready' as const,data:applySiteLayout(siteGraph??baseGraph.data,siteLayout)}:baseGraph,[baseGraph,siteGraph,siteLayout]);
 const [caseId,setCaseId]=useState(()=>search.get('case')??'');
 const selectedCase=caseId||(index.state==='ready'?index.data.default_case:'');
 const loaded=useArtifact(s=>selectedCase?loadCase(selectedCase,s):new Promise<CaseData>(()=>undefined),[selectedCase]);
 const areas=graph.state==='ready'?availablePlantAreas(graph.data):PLANT_AREAS;
 const requestedScope=asScope(search.get('area'));
 const scope=requestedScope==='global'||areas.some(a=>a.id===requestedScope)?requestedScope:'global';
 const view=asView(search.get('view'));
 const [showingContext,setShowingContext]=useState(false);
 const [overviewPreviewArea,setOverviewPreviewArea]=useState<AreaId|null>(null);
 const requestedAsset=search.get('asset')||'SAG';
 const selected=useMemo(()=>{
   if(graph.state!=='ready')return requestedAsset;
   if(scope==='global')return graph.data.assets.some(a=>a.id===requestedAsset)?requestedAsset:graph.data.assets[0]?.id??requestedAsset;
   const areaModel=buildAreaModel(graph.data,scope);
   const core=graph.data.provenance==='operator_supplied_unverified'?areaModel.assets:areaModel.coreAssets;
   return core.some(asset=>asset.id===requestedAsset)?requestedAsset:core[0]?.id??requestedAsset;
 },[graph,scope,requestedAsset]);
 const [hoveredAsset,setHoveredAsset]=useState<string|null>(null);
 const [step,setStepState]=useState(()=>safeStep(Number(search.get('step')??80),160));
 const [playing,setPlaying]=useState(false),[method,setMethodState]=useState(search.get('method')||'threshold');
 const [analysisMode,setAnalysisMode]=useState<'engines'|'models'>('engines');
 const [overlay,setOverlay]=useState<'observations'|'engines'>('observations');
 const [sceneFiles,setSceneFiles]=useState<Map<string,File>>(()=>new Map());
 const onSceneImport=(ids:Iterable<string>,file:File)=>setSceneFiles(previous=>{const next=new Map(previous);for(const id of ids)next.set(id,file);return next;});
 const onSceneReset=()=>setSceneFiles(new Map());
 const [processControls,setProcessControls]=useState<ProcessControls>({tau:6,current:400,acid:700});
 const [url,setUrl]=useState(''),[token,setToken]=useState(''),[live,setLive]=useState<Observation[]|null>(null),[gatewayAnalysis,setGatewayAnalysis]=useState<unknown>(null),[history,setHistory]=useState<SiteSample[]>([]),[connected,setConnected]=useState(false),[sourceState,setSourceState]=useState<GatewayConnectionState>('disconnected'),[sourceError,setSourceError]=useState(''),[now,setNow]=useState(Date.now());
 const connectionAttempts=useRef(new GatewayConnectionAttempts());
 useEffect(()=>()=>connectionAttempts.current.cancel(),[]);
 const connectSource=async()=>{
   if(baseGraph.state!=='ready')return;
   const attempts=connectionAttempts.current, signal=attempts.begin();
   setPlaying(false);setLive([]);setGatewayAnalysis(null);setGatewayHuber(null);setCleanerAnalysis(null);setCleanerHuber(null);setHistory([]);setSourceError('');
   setSourceState(current=>gatewayConnectionTransition(current,'connect'));
   try {
     const site=await readGatewaySiteGraph({url,token,signal},baseGraph.data);
     const layout=await readGatewayLayout({url,token,signal},site??baseGraph.data);
     const bindings=site?await readSiteBindings(url,token,site,signal):[];
     if(!attempts.isCurrent(signal))return;
     siteSession.current++;setSiteResults(new Map());setSiteBindings(bindings);setSiteGraph(site);
     setSiteLayout(layout??(site?{schema:'orebridge.site-layout/v1',graph_id:site.id,graph_revision:site.revision,
       site_label:site.id,provenance:'operator_supplied_unverified',
       assets:site.assets.map(({id,position,size})=>({id,position,size}))}:null));setConnected(true);
   } catch(error){
     if(!attempts.isCurrent(signal))return;
     setSourceError(gatewayErrorCode(error));setSourceState(current=>gatewayConnectionTransition(current,'request-failed'));
   } finally {attempts.finish(signal);}
 };
 const disconnectSource=()=>{
   connectionAttempts.current.cancel();
   previousObservations.current=new Map<string,Observation>();
   siteSession.current++;setSiteResults(new Map());setSiteBindings([]);setSiteGraph(null);setSiteLayout(null);setConnected(false);setSourceState(current=>gatewayConnectionTransition(current,'disconnect'));
   setLive(null);setGatewayAnalysis(null);setGatewayHuber(null);setCleanerAnalysis(null);setCleanerHuber(null);
   setHistory([]);setConnectionSamples([]);setToken('');setSourceError('');
 };
 const [huberSigma,setHuberSigma]=useState(['10','2','10']),[gatewayHuber,setGatewayHuber]=useState<unknown>(null);
 const [cleanerSigma,setCleanerSigma]=useState(['10','2','10']),[cleanerAnalysis,setCleanerAnalysis]=useState<unknown>(null),[cleanerHuber,setCleanerHuber]=useState<unknown>(null);
 const [alarms,setAlarms]=useState<AlarmSnapshot|null>(null);
 const [pollMs,setPollMs]=useState(2000);
 const [connectionSamples,setConnectionSamples]=useState<ConnectionSample[]>([]);
 const health=connectionHealth(connectionSamples,now,live??[]);
 const previousObservations=useRef(new Map<string,Observation>());
 const historyLimit=Math.min(1800,360000/pollMs);
 const requestAnalysis=useMemo(()=>needsFlotationGatewayAnalysis(view,selected,scope,graph.state==='ready'?buildAreaModel(graph.data,scope).coreAssets.map(a=>a.id):[]),[view,selected,scope,graph]);
 useEffect(()=>{if(!connected)return;const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[connected]);
 useEffect(()=>{
   if(!connected||graph.state!=='ready'){setAlarms(null);return;}
   const abort=new AbortController();const plant=graph.data;let busy=false;
   async function pollAlarms(){if(busy)return;busy=true;try{
     const data=await readGatewayAlarms({url,token,graphRevision:plant.revision,assetIds:new Set(plant.assets.map(a=>a.id)),signal:abort.signal});
     if(!abort.signal.aborted)setAlarms(data);
   }catch{if(!abort.signal.aborted)setAlarms(null);}finally{busy=false;}}
   void pollAlarms();const timer=setInterval(()=>void pollAlarms(),5000);
   return()=>{abort.abort();clearInterval(timer);};
 },[connected,url,token,graph]);
 useEffect(()=>{if(!playing)return;const id=setInterval(()=>setStepState(s=>{if(s>=159){setPlaying(false);return 159;}return s+1;}),250);return()=>clearInterval(id);},[playing]);
 useEffect(()=>{
   if(!connected||graph.state!=='ready')return;const abort=new AbortController();let busy=false;const previous=previousObservations.current;const plant=graph.data;
   async function poll(){if(busy)return;busy=true;const started=performance.now();try{
     const sigma=huberSigma.map(v=>v.trim()===''?NaN:Number(v));
     const huberParameters=sigma.every(v=>Number.isFinite(v)&&v>=1e-6&&v<=1e6)?sigma:undefined;
     const cleanerValues=cleanerSigma.map(v=>v.trim()===''?NaN:Number(v));
     const cleanerParameters=cleanerValues.every(v=>Number.isFinite(v)&&v>=1e-6&&v<=1e6)?cleanerValues:undefined;
     const incoming=await readGatewaySnapshot({url,token,graphRevision:plant.revision,signal:abort.signal,includeAnalysis:requestAnalysis,huberSigma:requestAnalysis?huberParameters:undefined,cleanerSigma:requestAnalysis?cleanerParameters:undefined});
     if(abort.signal.aborted)return;
     const records=acceptSnapshot(plant,incoming.records,previous,Date.now());
     if(!abort.signal.aborted){const event=snapshotConnectionEvent(records);const completedAt=Date.now(),durationMs=performance.now()-started;setConnectionSamples(samples=>recordConnectionSample(samples,{completedAt,durationMs,usable:records.filter(r=>r.quality==='good'&&r.value!==null).length,total:records.length}));setLive(records);setGatewayAnalysis(incoming.analysis??null);setGatewayHuber(huberParameters?incoming.huber??null:null);setCleanerAnalysis(incoming.cleaner_analysis??null);setCleanerHuber(cleanerParameters?incoming.cleaner_huber??null:null);setSourceState(current=>gatewayConnectionTransition(current,event));setNow(Date.now());setHistory(h=>[...h,{receivedAt:Date.now(),records}].slice(-historyLimit));setSourceError(event==='accepted-snapshot'?'':'no-usable-observations');}
   }catch(e){if(!abort.signal.aborted){const completedAt=Date.now(),durationMs=performance.now()-started;setConnectionSamples(samples=>recordConnectionSample(samples,{completedAt,durationMs,usable:0,total:0}));setSourceState(current=>gatewayConnectionTransition(current,'request-failed'));setSourceError(gatewayErrorCode(e));setLive([]);setGatewayAnalysis(null);setGatewayHuber(null);setCleanerAnalysis(null);setCleanerHuber(null);setHistory(h=>[...h,{receivedAt:Date.now(),records:[]}].slice(-historyLimit));}}finally{busy=false;}}
   void poll();const timer=setInterval(()=>void poll(),pollMs);return()=>{abort.abort();clearInterval(timer);};
 },[connected,url,token,graph.state,huberSigma,cleanerSigma,pollMs,historyLimit,requestAnalysis]);
 const data=loaded.state==='ready'&&loaded.data.manifest.case_id===selectedCase?loaded.data:null;
 const highlight=useMemo(()=>graph.state==='ready'&&selected&&view?linked(graph.data,selected,'downstream'):new Set<string>(),[graph,selected,view]);
 const updateQuery=(values:Record<string,string|null>,replace=true)=>setSearch(previous=>{const next=new URLSearchParams(previous);for(const [key,value] of Object.entries(values))value===null?next.delete(key):next.set(key,value);return next;},{replace});
 useEffect(()=>{
   setStepState(safeStep(Number(search.get('step')??80),160));
   setMethodState(search.get('method')||'threshold');
   setCaseId(search.get('case')??'');
 },[search]);
 useEffect(()=>{if(selected!==requestedAsset)updateQuery({asset:selected});},[selected,requestedAsset]);
 const chooseView=(next:PlantView)=>{setShowingContext(false);updateQuery({view:next},false);};
 const chooseScope=(next:PlantScope,preferredAsset?:string)=>{
   setShowingContext(false);
   setHoveredAsset(null);
   setOverviewPreviewArea(null);
   let nextAsset=preferredAsset??selected;
   if(next!=='global'&&graph.state==='ready'){
     const core=buildAreaModel(graph.data,next).coreAssets;
     if(!core.some(asset=>asset.id===nextAsset)&&core[0])nextAsset=core[0].id;
   }
   // Preserve the active visualization when switching areas.
   const nextView=scopeView(view,scope,next);
   updateQuery({area:next==='global'?null:next,asset:nextAsset,view:nextView,tag:nextAsset===selected?search.get('tag'):null},false);
 };
 const chooseAsset=(id:string)=>{setHoveredAsset(null);updateQuery({asset:id,tag:id===selected?search.get('tag'):null});};
 const setStep=(next:number)=>{const safe=safeStep(next,160);setStepState(safe);updateQuery({step:String(safe)});};
 const setMethod=(next:string)=>{setMethodState(next);updateQuery({method:next});};
 const chooseCase=(id:string)=>{setCaseId(id);setPlaying(false);setStep(80);updateQuery({case:id});};
 const runSiteEngine=async(binding:SiteBinding,signal:AbortSignal):Promise<SiteExecution>=>{
   if(!connected||graph.state!=='ready'||!siteBindings.includes(binding))throw new Error('Site binding unavailable');
   const session=siteSession.current;
   const sequence=siteSnapshotSequence(binding,live,graph.data,Date.now());
   const result=await readSiteEngine(url,token,graph.data,binding,signal,sequence);
   if(!isActiveSiteRequest(session,siteSession.current,signal))throw new Error('Site session ended');
   setSiteResults(previous=>new Map(previous).set(binding.asset_id,result));
   return result;
 };
 const s:ViewState|null=graph.state==='ready'&&engines.state==='ready'&&data?{sceneFiles,onSceneImport,onSceneReset,siteLayout,siteBindings,siteResults,runSiteEngine:connected?runSiteEngine:undefined,siteEngineInWorkspace:view==='engines'&&analysisMode==='engines',plant:graph.data,trace:data.trace,engines:engines.data,selected,hoveredAsset,onHoverAsset:setHoveredAsset,step,method,highlight,playing,live,alarms,gatewayAnalysis,gatewayHuber,cleanerAnalysis,cleanerHuber,cleanerSigma,onCleanerSigma:values=>{setCleanerHuber(null);setCleanerSigma(values);},huberSigma,onHuberSigma:values=>{setGatewayHuber(null);setHuberSigma(values);},now,onSelect:chooseAsset,history,loadMinehaul:connected?(signal)=>readLiveMinehaul(url,token,graph.data,signal):undefined,loadMilldem:connected?(signal)=>readLiveMilldem(url,token,graph.data,signal):undefined,loadBedblend:connected?(signal)=>readLiveBedblend(url,token,graph.data,signal):undefined,loadHistory:connected?async(tagId,signal)=>{const tag=graph.data.tags.find(t=>t.tag_id===tagId&&t.asset_id===selected);if(!tag)throw new Error('Unknown tag');const record=live?.find(r=>r.tag_id===tagId&&r.asset_id===selected);if(!record)throw new Error('Gateway receipt unavailable');const {start,end}=historyWindowFromReceipt(record.receipt_time,Date.now());return readGatewayHistory({url,token,graphRevision:graph.data.revision,tagId,assetId:tag.asset_id,unit:tag.unit,minimum:tag.minimum,maximum:tag.maximum,freshnessBasis:record.freshness_basis,start,end,signal});}:undefined,processControls,overlay,onOverlay:setOverlay,scope,onScopeChange:chooseScope}:null;
 const pending=<p data-state={loaded.state==='error'?'unavailable':'loading'} className="caos-pending" role="status">{loaded.state==='error'?loaded.error:t('Loading plant and verified replay artifacts…','Cargando planta y artefactos verificados…')}</p>;
 const scopeName=scope==='global'?t('Whole plant','Planta completa'):PLANT_AREAS.find(area=>area.id===scope)?.name[lang]??scope;
 const renderView=(active:PlantView):React.ReactNode=>{
   if(!s)return pending;
   if(active==='overview')return <PlantOverviewView s={s} onPreviewArea={setOverviewPreviewArea}/>;
   if(active==='site-plan')return <SitePlanView s={s}/>;
   if(active==='schematic')return <ProcessSchematicView s={s}/>;
   if(active==='3d')return <SceneView s={s}/>;
   if(active==='trends')return <TrendsView s={s}/>;
   return <div className="ob-analysis-view"><div className="ob-area-nav" role="tablist" aria-label={t('Engine views','Vistas de motores')}><button type="button" role="tab" aria-selected={analysisMode==='engines'} className={`ob-area-chip ${analysisMode==='engines'?'active':''}`} onClick={()=>setAnalysisMode('engines')}>{t('CAOS engine evidence','Evidencia de motores CAOS')}</button><button type="button" role="tab" aria-selected={analysisMode==='models'} className={`ob-area-chip ${analysisMode==='models'?'active':''}`} onClick={()=>setAnalysisMode('models')}>{t('Method comparison','Comparar métodos')}</button></div>{analysisMode==='engines'?<EvidenceView s={s}/>:<ModelView s={s}/>}</div>;
 };
 const liveState=<span className={`ob-live-state ${sourceState==='connected'?'live':sourceState}`} data-source-state={sourceState} role="status" aria-live="polite"><i/>{gatewayConnectionLabel(sourceState,lang)}</span>;
 const areaControl=<label className="ob-area-control"><span>{t('Area','Área')}</span><select aria-label={t('Plant area','Área de planta')} value={scope} onChange={event=>chooseScope(event.target.value as PlantScope)}><option value="global">{t('Whole plant','Planta completa')}</option>{areas.map(area=><option key={area.id} value={area.id}>{area.name[lang]}</option>)}</select></label>;
 const replayCaseControl=index.state==='ready'&&live===null?<label className="ob-control">{t('Reference replay case','Caso de reproducción')}<select data-control="case" aria-label={t('Replay case','Caso de reproducción')} value={selectedCase} onChange={event=>chooseCase(event.target.value)}>{index.data.cases.map(item=><option key={item.case_id} value={item.case_id}>{item.case_id} · {item.title[lang]}</option>)}</select></label>:null;
 const plantModeSelector = (className = '') => <div className={`ob-plant-mode-selector ${className}`} role="group" aria-label={t('Plant layout mode','Modo de plano de planta')}>
    {(['overview','site-plan'] as const).map(mode => <button key={mode} type="button" aria-pressed={view===mode} onClick={()=>chooseView(mode)}>{mode==='overview'?t('Global overview','Vista global'):t('2D site plan','Plano 2D')}</button>)}
  </div>;
 const focused=search.get('focus')==='1';
 const pageTitle=scope==='global'?t('Mine and mineral processing plant','Mina y planta de procesamiento mineral'):scopeName;
 const focusAssetId=hoveredAsset??selected;
 const focusAsset=graph.state==='ready'?graph.data.assets.find(asset=>asset.id===focusAssetId):undefined;
 const focusStatus=focusAsset&&s?assetState(focusAsset,s.trace,s.step,s.method,s.live,s.now,s.plant):'unavailable';
 const focusStatusText=focusStatus==='normal'?(live!==null?t('Valid observation','Observación válida'):t('Within replay threshold','Dentro del umbral de reproducción')):focusStatus==='alarm'?t('Replay discrepancy','Discrepancia de reproducción'):focusStatus==='context'?t('Reference context','Contexto de referencia'):t('Unavailable','No disponible');
  const equipmentOptions = graph.state === 'ready'
    ? (scope === 'global' ? graph.data.assets : buildAreaModel(graph.data, scope).coreAssets)
    : [];
  const selectedScope = PLANT_AREAS.find(area => area.id === scope);
  const rail: RailSection[] = [
    {
      id: 'area-assets',
      label: { en: 'Areas', es: 'Áreas' },
      content: <div className="ob-case-rail-section">
        {s&&scope==='global'&&hoveredAsset&&<AssetEvidencePreview s={s} assetId={hoveredAsset}/>}
        <section className="ob-side-section"><span className="ob-eyebrow">{t('CURRENT AREA','ÁREA ACTUAL')}</span><h2>{scopeName}</h2><p>{selectedScope?.purpose[lang] ?? t('Open an area to inspect its dedicated process diagrams, assets, boundaries and connected evidence.','Abra un área para inspeccionar sus diagramas, equipos, límites y evidencia asociada.')}</p></section>
        <div className="ob-rail-layout-modes">{plantModeSelector('rail')}</div>
        {areaControl}
        {replayCaseControl}
        {s&&scope==='global'&&<section className="ob-overview-rail-context" aria-label={t('Whole-plant reference context','Contexto de referencia de toda la planta')}><AreaInformation s={s} model={buildAreaModel(s.plant,'global')}/><div className="ob-plant-route-legend"><span><i className="ob-plan-swatch"/>{t('Ore and solids','Mineral y sólidos')}</span><span><i className="ob-plan-swatch water"/>{t('Water and solutions','Agua y soluciones')}</span><small>{s.plant.provenance==='operator_supplied_unverified'?t('Operator topology · unverified · closure not calculated','Topología del operador · sin verificar · cierre no calculado'):t('Authored reference rates · no balance closure claimed','Tasas de referencia · sin cierre de balance declarado')}</small></div>{view==='overview'&&<div className="ob-overview-rail-preview"><h3>{t('Area under pointer','Área bajo el cursor')}</h3><AreaPreview s={s} areaId={overviewPreviewArea}/></div>}</section>}
        <label className="ob-control">{t('Equipment','Equipo')}<select aria-label={t('Equipment','Equipo')} value={selected} onChange={event=>chooseAsset(event.target.value)}>{equipmentOptions.map(asset=><option key={asset.id} value={asset.id}>{asset.id} · {asset.name[lang]}</option>)}</select></label>
        {s&&scope==='global'&&<details className="ob-selected-asset-disclosure"><summary>{t('Selected equipment','Equipo seleccionado')} · {hoveredAsset??selected}</summary><AssetInspector s={s} assetId={hoveredAsset??selected}/></details>}
        {s&&scope!=='global'&&<AssetInspector s={s} assetId={hoveredAsset??selected}/>}
      </div>,
    },
    {
      id: 'replay-methods',
      label: { en: 'Controls', es: 'Control' },
      content: <div className="ob-case-rail-section">
        <label className="ob-control">{t('Replay time','Tiempo de reproducción')} · {step} s<input type="range" aria-label={t('Replay time','Tiempo de reproducción')} min="0" max="159" step="1" value={step} disabled={live!==null} onChange={event=>{setStep(+event.target.value);setPlaying(false);}}/></label>
        <div className="ob-toolbar"><button disabled={live!==null} onClick={()=>setPlaying(!playing)} aria-pressed={playing}>{playing?t('Pause','Pausar'):t('Play replay','Reproducir')}</button><button disabled={live!==null} onClick={()=>{setStep(0);setPlaying(false);}}>{t('Reset','Reiniciar')}</button></div>
        <label className="ob-control">{t('Discrepancy method','Método de discrepancia')}<select aria-label={t('Discrepancy method','Método de discrepancia')} value={method} disabled={live!==null} onChange={event=>setMethod(event.target.value)}>{METHODS.map(item=><option key={item}>{item}</option>)}</select></label>
        <details><summary>{t('Process model controls','Controles del modelo de proceso')}</summary><ProcessRail value={processControls} onChange={setProcessControls}/></details>
      </div>,
    },
    {
      id: 'plant-source',
      label: { en: 'Source', es: 'Fuente' },
      content: <div className="ob-case-rail-section">
        {liveState}
        <p className="ob-note">{siteLayout?t('Operator-supplied geometry (unverified): ','Geometría aportada por el operador (sin verificar): ')+siteLayout.site_label:t('Geometry: authored reference layout.','Geometría: plano de referencia elaborado.')}</p>
        <p className="ob-note">{t('Credentials stay in memory. Observations are read through the HTTPS gateway and never run synthetic replay models.','Las credenciales permanecen en memoria. Las observaciones se leen mediante el gateway HTTPS y nunca ejecutan modelos de reproducción sintética.')}</p>
        <label className="ob-control">{t('Gateway URL','URL del gateway')}<input type="url" value={url} disabled={connected||sourceState==='connecting'} onChange={event=>setUrl(event.target.value)} placeholder="https://gateway.example"/></label>
        <label className="ob-control">{t('Access token','Token de acceso')}<input type="password" autoComplete="off" value={token} disabled={connected||sourceState==='connecting'} onChange={event=>setToken(event.target.value)}/></label>
        <label className="ob-control">{t('Gateway polling interval','Intervalo de consulta del gateway')}<select aria-label={t('Gateway polling interval','Intervalo de consulta del gateway')} value={pollMs} disabled={connected} onChange={event=>setPollMs(Number(event.target.value))}>
          {[2000,1000,500,100].map(ms=><option key={ms} value={ms}>{ms} ms · {1000/ms} Hz</option>)}
        </select></label>
        <p className="ob-note">{t('One request at a time. Slow responses reduce the effective rate. Higher rates increase gateway load.','Una solicitud a la vez. Las respuestas lentas reducen la frecuencia efectiva. Una frecuencia mayor aumenta la carga del gateway.')}</p>
        {connected&&graph.state==='ready'&&<CommissioningCoverage url={url} token={token} revision={graph.data.revision} lang={lang}/>}
        {connected&&<section className="ob-side-section" aria-label={t('Connection measurements','Mediciones de conexión')}>
          <h3>{t('Connection measurements','Mediciones de conexión')}</h3>
          <dl>
            <dt>{t('Accepted snapshots per second · last 30 s','Instantáneas aceptadas por segundo · últimos 30 s')}</dt><dd>{health.acceptedPerSecond===null?'N/A':health.acceptedPerSecond.toLocaleString(lang,{maximumFractionDigits:2})}</dd>
            <dt>{t('Last request duration','Duración de última solicitud')}</dt><dd>{health.lastDurationMs===null?'N/A':Math.round(health.lastDurationMs)+' ms'}</dd>
            <dt>{t('Unusable requests · last 30 s','Solicitudes sin datos útiles · últimos 30 s')}</dt><dd>{health.failed} / {health.requests}</dd>
            <dt>{t('Usable tags in latest response','Tags utilizables en última respuesta')}</dt><dd>{health.usable} / {health.total}</dd>
            <dt>{t('Oldest usable source age','Edad máxima de origen utilizable')}</dt><dd>{health.oldestAgeMs===null?'N/A':(health.oldestAgeMs/1000).toLocaleString(lang,{maximumFractionDigits:1})+' s'}</dd>
            <dt>{t('Last accepted snapshot','Última instantánea aceptada')}</dt><dd>{health.lastAcceptedAt===null?'N/A':new Date(health.lastAcceptedAt).toLocaleTimeString(lang)}</dd>
          </dl>
          <p className="ob-note">{t('Measured in this browser. Snapshot cadence does not establish sensor sampling frequency.','Medido en este navegador. La frecuencia de instantáneas no determina la frecuencia de muestreo del sensor.')}</p>
        </section>}
        <button type="button" disabled={!connected&&sourceState!=='connecting'&&(!url||!token||baseGraph.state!=='ready')} onClick={()=>{if(connected||sourceState==='connecting')disconnectSource();else void connectSource();}}>{connected?t('Disconnect','Desconectar'):sourceState==='connecting'?t('Cancel connection','Cancelar conexión'):t('Connect read-only','Conectar solo lectura')}</button>
        {sourceError&&sourceState==='unavailable'&&<p role="alert">{sourceError==='no-usable-observations'?t('The gateway responded without fresh, valid observations. Check the source quality, timestamps and tag mapping.','El gateway respondió sin observaciones recientes y válidas. Revise la calidad, las marcas de tiempo y el mapa de tags.'):gatewayErrorLabel(sourceError,lang)}</p>}
      </div>,
    },
  ];
  const focusSelection = <aside className="ob-focus-inspector" aria-label={t('Selected equipment and readings','Equipo seleccionado y lecturas')}>
    <header><span className="ob-eyebrow">{t('SELECTION','SELECCIÓN')}</span><h2>{focusAsset?.id??selected} · {focusStatusText}</h2><p>{focusAsset?.name[lang]??t('Select an asset in the drawing','Seleccione un equipo en el diagrama')}</p></header>
    {s&&scope==='global'&&view==='overview'&&<><AreaInformation s={s} model={buildAreaModel(s.plant,'global')}/><div className="ob-plant-route-legend"><span><i className="ob-plan-swatch"/>{t('Ore and solids','Mineral y sólidos')}</span><span><i className="ob-plan-swatch water"/>{t('Water and solutions','Agua y soluciones')}</span><small>{s.plant.provenance==='operator_supplied_unverified'?t('Operator topology · unverified · closure not calculated','Topología del operador · sin verificar · cierre no calculado'):t('Authored reference rates · no balance closure claimed','Tasas de referencia · sin cierre de balance declarado')}</small></div></>}
    {s&&<AssetInspector s={s} assetId={hoveredAsset??selected} focus/>}
    {s&&scope!=='global'&&view==='schematic'&&<AreaFocusMetrics s={s} model={buildAreaModel(s.plant,scope)}/>}
    {s&&scope==='water-balance'&&view==='schematic'&&<WaterBalanceFocusSummary s={s} model={buildAreaModel(s.plant,'water-balance')}/>}
    {s&&view==='schematic'&&scope!=='global'&&s.plant.provenance!=='operator_supplied_unverified'&&<AreaProcessGuide areaId={scope as AreaId}/>}
    <p className="ob-note">{live===null?`${t('Synthetic replay','Reproducción sintética')} · ${step} s`:t('Read-only plant observations','Observaciones de planta de solo lectura')}</p>
  </aside>;
  const focusStage = <section className="ob-focus-workspace" aria-label={t('Focused plant visualization and selected data','Visualización enfocada y datos seleccionados')}>
    <div className="ob-focus-drawing">
      <FocusControls lang={lang} area={scope} asset={selected} view={view}
        areas={[{id:'global',label:t('Whole plant','Planta completa')},...areas.map(a=>({id:a.id,label:a.name[lang]}))]}
        assets={[...equipmentOptions,...(graph.state==='ready'&&!equipmentOptions.some(a=>a.id===selected)?graph.data.assets.filter(a=>a.id===selected):[])].map(a=>({id:a.id,label:a.id+' · '+a.name[lang]}))}
        views={VIEWS.map(v=>({id:v.id,label:v[lang]}))}
        onArea={chooseScope} onAsset={chooseAsset} onView={chooseView}>
        <label className="ob-control">{t('Replay time','Tiempo de reproducción')} · {step} s
          <input type="range" aria-label={t('Focus replay time','Tiempo de reproducción enfocado')} min="0" max="159" step="1" value={step}
            disabled={live!==null} onChange={event=>{setStep(+event.target.value);setPlaying(false);}}/>
        </label>
        <div className="ob-toolbar"><button type="button" disabled={live!==null} onClick={()=>setPlaying(!playing)} aria-pressed={playing}>{playing?t('Pause','Pausar'):t('Play replay','Reproducir')}</button>
          <button type="button" disabled={live!==null} onClick={()=>{setStep(0);setPlaying(false);}}>{t('Reset','Reiniciar')}</button></div>
        <label className="ob-control">{t('Discrepancy method','Método de discrepancia')}
          <select aria-label={t('Focus discrepancy method','Método de discrepancia enfocado')} value={method} disabled={live!==null}
            onChange={event=>setMethod(event.target.value)}>{METHODS.map(item=><option key={item}>{item}</option>)}</select>
        </label>
        {view==='engines'&&<ProcessRail value={processControls} onChange={setProcessControls}/>}
      </FocusControls>
      {renderView(view)}
    </div>
    {focusSelection}
  </section>;
  const groups: WorkbenchGroup[] = [
    { id: 'plant-layout', label: { en: 'Plant layout', es: 'Plano de planta' }, content: focused ? <div className="ob-case-focused-placeholder" aria-hidden="true"/> : <div className="ob-case-stage" aria-label={`${scopeName} · ${t('Plant layout','Plano de planta')}`}>{view==='site-plan'&&plantModeSelector('compact')}{renderView(view==='site-plan'?'site-plan':'overview')}</div> },
    { id: 'process', label: { en: 'Process circuit', es: 'Circuito de proceso' }, content: focused ? <div className="ob-case-focused-placeholder" aria-hidden="true"/> : <div className="ob-case-stage" aria-label={`${scopeName} · ${t('Process circuit','Circuito de proceso')}`}>{renderView('schematic')}</div> },
    { id: 'spatial', label: { en: '3D scene', es: 'Escena 3D' }, content: focused ? <div className="ob-case-focused-placeholder" aria-hidden="true"/> : <div className="ob-case-stage" aria-label={`${scopeName} · 3D`}>{renderView('3d')}</div> },
    { id: 'trends', label: { en: 'Trends', es: 'Tendencias' }, content: focused ? <div className="ob-case-focused-placeholder" aria-hidden="true"/> : <div className="ob-case-stage" aria-label={`${scopeName} · ${t('Trends','Tendencias')}`}>{renderView('trends')}</div> },
    { id: 'engines', label: { en: 'CAOS engines', es: 'Motores CAOS' }, content: focused ? <div className="ob-case-focused-placeholder" aria-hidden="true"/> : <div className="ob-case-stage" aria-label={`${scopeName} · ${t('CAOS engines','Motores CAOS')}`}>{renderView('engines')}</div> },
  ];
 const storyReturn=`/app?${new URLSearchParams({case:selectedCase,asset:selected,area:scope,view,step:String(step),method}).toString()}`;
 const storyHref=`/story/context?${new URLSearchParams({case:selectedCase,from:storyReturn}).toString()}`;
  if (!selectedCase) return pending;
  return <CaseWorkbench
    caseId={selectedCase}
    source="synthetic"
    controls={{ area: scope, asset: selected, step, method, live: live !== null, playing, analysisMode, view }}
    replayOnly
    rail={rail}
    railWidth={260}
    railLabel={{ en: 'Plant area, asset and source controls', es: 'Controles de área, equipo y fuente' }}
    tabDensity="compact"
    groups={groups}
    context={{
      label: { en: 'Plant and data context', es: 'Contexto de planta y datos' },
      content: <section className="ob-case-context">
        <h2>{scopeName}</h2>
        {siteLayout&&<p>{t('Operator-supplied geometry (unverified): ','Geometría aportada por el operador (sin verificar): ')}{siteLayout.site_label}. {siteGraph?t('Operator topology and declared rates remain unverified.','La topología y las tasas declaradas siguen sin verificar.'):t('Process topology and reference rates remain synthetic.','La topología y tasas de referencia siguen siendo sintéticas.')}</p>}
        <p>{selectedScope?.purpose[lang] ?? t('A connected mine-to-plant reference model with area-specific plans, process circuits, spatial scenes, trends and engine evidence.','Un modelo de referencia conectado mina-planta con planos por área, circuitos de proceso, escenas espaciales, tendencias y evidencia de motores.')}</p>
        <p>{t('The published plant model and replay are synthetic reference data. Configured source values remain read-only and retain their source, time, unit and quality. No control or setpoint writes are available.','El modelo de planta y la reproducción publicados son datos sintéticos de referencia. Los valores de una fuente configurada son de solo lectura y conservan origen, hora, unidad y calidad. No se permiten escrituras de control ni consignas.')}</p>
        <dl><div><dt>{t('Selected replay','Reproducción seleccionada')}</dt><dd>{selectedCase}</dd></div><div><dt>{t('Selected area','Área seleccionada')}</dt><dd>{scopeName}</dd></div><div><dt>{t('Replay time','Tiempo de reproducción')}</dt><dd>{step} s</dd></div><div><dt>{t('Data source','Fuente de datos')}</dt><dd>{live===null?t('Synthetic reference','Referencia sintética'):t('Read-only gateway','Gateway de solo lectura')}</dd></div></dl>
        <Link className="ob-story-launch" to={storyHref}>{t('Guided walkthrough','Recorrido guiado')}</Link>
      </section>,
    }}
     group={showingContext?'context':groupForView(view)}
     onGroupChange={id=>{if(id==='context'){setShowingContext(true);return;}chooseView(defaultViewForGroup[id]??'overview');}}
    deepLinkView={false}
    ariaLabel={{ en: 'Plant visualization modes', es: 'Modos de visualización de planta' }}
    focus={{ railLayout: 'disclosure', title: { en: VIEWS.find(item=>item.id===view)?.en??'Plant view', es: VIEWS.find(item=>item.id===view)?.es??'Vista de planta' }, description: { en: `${pageTitle} · ${scopeName}`, es: `${pageTitle} · ${scopeName}` }, stage: focusStage }}
  />;
}
