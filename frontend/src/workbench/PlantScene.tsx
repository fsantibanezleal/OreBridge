import { useEffect, useMemo, useRef, useState } from 'react';
import { Scene3DFrame, usePausedViz, useShellLang } from '@fasl-work/caos-app-shell';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Plant, Trace, Observation, EngineEvidence } from '../lib/contract.types';
import { buildPlant, validateGLTF } from './scene';
import { areaForAsset, buildAreaModel, PLANT_AREAS } from './areas';
import { formatValue } from './model';
import type { PlantScope } from './areas';
import { areaViewDirection, fitEquipmentDistance } from './camera-fit';
import { createStreamBatches } from './stream-batches';
import { createFlowInstances } from './flow-instances';
import { flowPoint, flowSpeeds } from './flow-motion';
import { prepareSceneAssets, replaceSceneAssets, sceneStreamAnchor } from './scene-import';
import { createSceneInstances } from './scene-instances';
import type { SiteBinding, SiteExecution } from '../engine/site-engine-bindings';
import { SITE_MODEL_NAMES, SITE_RESULT_LABELS, siteResultState, type SiteResultState } from '../engine/site-engine-presentation';
import { collectSceneEmphasis, updateSceneEmphasis, type SceneEmphasis } from './scene-emphasis';

async function readSceneFile(file:File, plant:Plant, active:T.Object3D) {
  if(file.size>10_000_000)throw Error('10 MB scene budget');
  const bytes=await file.arrayBuffer(); if(bytes.byteLength<4)throw Error('Invalid glTF');
  let json:unknown; const dv=new DataView(bytes);
  if(dv.getUint32(0,true)===0x46546c67) {
    if(bytes.byteLength<20 || dv.getUint32(4,true)!==2 || dv.getUint32(8,true)!==bytes.byteLength
      || dv.getUint32(16,true)!==0x4e4f534a)throw Error('Invalid GLB');
    const n=dv.getUint32(12,true); if(20+n>bytes.byteLength)throw Error('Invalid GLB');
    json=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+n)));
  } else json=JSON.parse(new TextDecoder().decode(bytes));
  const expected=validateGLTF(json,plant);
  const loaded=await new GLTFLoader().parseAsync(bytes,'');
  return prepareSceneAssets(active,loaded.scene,expected);
}

const SITE_STATE_COLORS:Record<SiteResultState,number>={configured:0x60a5fa,current:0x2dd4bf,earlier:0xfbbf24,unavailable:0x94a3b8,window:0xc084fc};

export function PlantScene({siteBindings,siteResults,plant,trace,step,method,selected,onSelect,onHoverAsset,highlight,playing,live,now,engines,overlay,onOverlay,scope,onScopeChange,sceneFiles,onSceneImport,onSceneReset}:{siteBindings?:SiteBinding[];siteResults?:ReadonlyMap<string,SiteExecution>;sceneFiles?:ReadonlyMap<string,File>;onSceneImport?:(ids:Iterable<string>,file:File)=>void;onSceneReset?:()=>void;engines:EngineEvidence;overlay:'observations'|'engines';onOverlay:(v:'observations'|'engines')=>void;plant:Plant;trace:Trace|null;step:number;method:string;selected:string;onSelect:(id:string)=>void;onHoverAsset:(id:string|null)=>void;highlight:Set<string>;playing:boolean;live:Observation[]|null;now:number;scope:PlantScope;onScopeChange:(scope:PlantScope)=>void}) {
  const lang=useShellLang();
  const syncSiteLayer=useRef<()=>void>(()=>{});
  const [liveMotion,setLiveMotion]=useState(false);
  const [reducedMotion,setReducedMotion]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=window.matchMedia('(prefers-reduced-motion: reduce)');const change=()=>{setReducedMotion(media.matches);if(media.matches)setLiveMotion(false);};media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
  useEffect(()=>{if(live===null)setLiveMotion(false);},[live]);
  const motionActive=!reducedMotion&&(live===null?playing:liveMotion);
  const speeds=useMemo(()=>flowSpeeds(plant,trace,step,method,live,now),[plant,trace,step,method,live,now]);
  const areaModel=useMemo(()=>buildAreaModel(plant,scope),[plant,scope]);
  const visibleFlowCount=useMemo(()=>{const ids=new Set(areaModel.internalStreams.map(s=>s.id));return plant.streams.filter((s,i)=>ids.has(s.id)&&speeds[i]>0).length;},[areaModel,plant,speeds]);
  const host=useRef<HTMLDivElement>(null), root=useRef<T.Group|null>(null), assetObjects=useRef(new Map<string,T.Object3D>()), cameraRef=useRef<{camera:T.PerspectiveCamera;controls:OrbitControls}|null>(null), groundRef=useRef<T.Mesh|null>(null), gridRef=useRef<T.GridHelper|null>(null), fitCamera=useRef<()=>void>(()=>{});
  const sunRef=useRef<T.DirectionalLight|null>(null);
  const invalidate=useRef<()=>void>(()=>{}),syncAnchors=useRef<()=>void>(()=>{});
  const frameView=useRef<(top:boolean)=>void>(()=>{});
  const releaseInstances=useRef<()=>void>(()=>{});
  const emphasis=useRef<SceneEmphasis>(new Map()),syncAppearance=useRef<()=>void>(()=>{}),syncInstances=useRef<()=>void>(()=>{});
  const [hovered,setHovered]=useState<string|null>(null);
  const hoveredRef=useRef<string|null>(null);
  const state=useRef({siteBindings,siteResults,selected,onSelect,onHoverAsset,onScopeChange,highlight,playing,trace,step,method,live,now,engines,overlay,lang,scope,hovered,areaAssetIds:new Set(areaModel.coreAssets.map(a=>a.id)),areaStreamIds:new Set(areaModel.internalStreams.map(e=>e.id))});state.current={siteBindings,siteResults,selected,onSelect,onHoverAsset,onScopeChange,highlight,playing,trace,step,method,live,now,engines,overlay,lang,scope,hovered,areaAssetIds:new Set(areaModel.coreAssets.map(a=>a.id)),areaStreamIds:new Set(areaModel.internalStreams.map(e=>e.id))};
  const motion=useRef({active:motionActive,speeds});motion.current={active:motionActive,speeds};
  const draw=useRef<(elapsed:number)=>void>(()=>{});
  const {play:requestDraw,pause:pauseDraw}=usePausedViz((_dt,elapsed)=>{draw.current(elapsed);return motion.current.active;});
  const [error,setError]=useState(''); const [imported,setImported]=useState(0),[sceneRevision,setSceneRevision]=useState(0);
  const [restoring,setRestoring]=useState(false);
  const importedIds=useRef(new Set<string>()), importAttempt=useRef(0);
  const savedFiles=useRef(sceneFiles);savedFiles.current=sceneFiles;
  useEffect(()=>{importedIds.current.clear();setImported(0);return()=>{importAttempt.current++;};},[plant]);
  useEffect(()=>{
    if(!host.current)return;const element=host.current;let renderer:T.WebGLRenderer;
    try{renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}catch{setError('WebGL unavailable; use the process diagram and asset selector. / WebGL no disponible; use el diagrama y selector.');return;}
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.domElement.setAttribute('aria-label','Connected plant 3D / Planta conectada 3D');element.appendChild(renderer.domElement);
    const scene=new T.Scene();const camera=new T.PerspectiveCamera(38,1,.1,2400);camera.position.set(175,150,195);
    const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(8,0,0);controls.enableDamping=false;controls.minDistance=15;controls.maxDistance=2200;controls.maxPolarAngle=Math.PI*.4999;cameraRef.current={camera,controls};
    scene.add(new T.HemisphereLight(0xe8f0ee,0x53635f,1.6));const sun=new T.DirectionalLight(0xfff0d5,3.2);sunRef.current=sun;sun.position.set(-115,190,115);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-190;sun.shadow.camera.right=190;sun.shadow.camera.top=140;sun.shadow.camera.bottom=-140;sun.shadow.bias=-.00015;scene.add(sun,sun.target);
    const fill=new T.DirectionalLight(0xb9d5e7,1.05);fill.position.set(100,75,-110);scene.add(fill);
    const ground=new T.Mesh(new T.PlaneGeometry(420,260),new T.MeshStandardMaterial({color:0x394a4a,roughness:.92}));ground.rotation.x=-Math.PI/2;ground.position.y=-.4;ground.receiveShadow=true;groundRef.current=ground;scene.add(ground);
    const grid=new T.GridHelper(280,56,0x73847d,0x53635f);grid.position.y=-.34;gridRef.current=grid;for(const gridMaterial of Array.isArray(grid.material)?grid.material:[grid.material]){gridMaterial.transparent=true;gridMaterial.opacity=.035;}scene.add(grid);
    const objects=buildPlant(plant);root.current=objects;scene.add(objects);assetObjects.current=new Map(objects.children.map(o=>[String(o.userData.assetId),o]));
    // Rings identify the actual mapped site equipment. Their colour describes evidence state only.
    const siteLayer=new T.Group(); scene.add(siteLayer);
    const siteRings=new Map<string,T.Mesh<T.RingGeometry,T.MeshBasicMaterial>>();
    if(plant.provenance==='operator_supplied_unverified')for(const b of state.current.siteBindings??[]){
      const a=plant.assets.find(asset=>asset.id===b.asset_id);if(!a)continue;
      const ring=new T.Mesh(new T.RingGeometry(.96,1,64),new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;ring.position.set(a.position[0],a.position[1]+.12,a.position[2]);
      ring.scale.set(Math.max(1,a.size[0]*.65),Math.max(1,a.size[2]*.65),1);
      siteLayer.add(ring);siteRings.set(a.id,ring);
    }
    syncSiteLayer.current=()=>{
      const s=state.current;siteLayer.visible=s.overlay==='engines'&&plant.provenance==='operator_supplied_unverified';
      for(const [id,ring] of siteRings){
        const status=siteResultState(s.siteResults?.get(id),s.live,plant,s.now);
        ring.visible=s.areaAssetIds.has(id);
        ring.material.color.setHex(SITE_STATE_COLORS[status]);
      }
      invalidate.current();
    };
    syncSiteLayer.current();
    let instances=plant.assets.length>100?createSceneInstances(objects):null;
    if(instances)scene.add(instances.group);
    syncInstances.current=()=>instances?.refresh();
    releaseInstances.current=()=>{if(instances){scene.remove(instances.group);instances.dispose();instances=null;}syncInstances.current=()=>{};releaseInstances.current=()=>{};};
    emphasis.current=collectSceneEmphasis(assetObjects.current);
    const edges:T.Mesh[]=[];const particles:T.Object3D[]=[];
    const streamBatches=plant.streams.length>100?createStreamBatches():null;
    if(streamBatches)scene.add(streamBatches.group);
    const flow=plant.streams.length>100?createFlowInstances(plant.streams.length):null;
    if(flow)scene.add(flow.group);
    const byId=new Map(plant.assets.map(a=>[a.id,a]));
    const streamMaterials=streamBatches?[new T.MeshStandardMaterial({color:0x9b7751}),new T.MeshStandardMaterial({color:0x288cba})]:null;
    for(const e of plant.streams){const a=byId.get(e.source)!,b=byId.get(e.target)!;const site=plant.provenance==='operator_supplied_unverified';const p=new T.Vector3(a.position[0],site?a.position[1]+a.size[1]*.5:2,a.position[2]),q=new T.Vector3(b.position[0],site?b.position[1]+b.size[1]*.5:2,b.position[2]);const mid=p.clone().lerp(q,.5);if(!site)mid.y=e.material.includes('water')?1:5;
      const isWater=e.material==='water'||((e.water_m3_h??0)>0&&['solution','electrolyte'].includes(e.material));
      const curve=new T.QuadraticBezierCurve3(p,mid,q);const pipe=new T.Mesh(streamBatches?new T.BufferGeometry():new T.TubeGeometry(curve,18,isWater?.08:.12,7,false),streamMaterials?streamMaterials[isWater?1:0]:new T.MeshStandardMaterial({color:isWater?0x288cba:0x9b7751,transparent:true,opacity:.78}));pipe.userData.stream=e;pipe.userData.water=isWater;if(!streamBatches)scene.add(pipe);edges.push(pipe);
      const dot=flow?new T.Object3D():new T.Mesh(new T.SphereGeometry(.14,8,6),new T.MeshBasicMaterial({color:isWater?0x8ddafa:0xffdf9c}));dot.userData.curve=curve;dot.userData.water=isWater;if(!flow)scene.add(dot);particles.push(dot);
    }
    syncAppearance.current=()=>{
      const s=state.current;
      updateSceneEmphasis(emphasis.current,s.selected,s.highlight);
      instances?.emphasis(s.selected,s.highlight);
      if(streamBatches)streamBatches.select(s.selected);
      else edges.forEach(edge=>{
        const stream=edge.userData.stream;
        (edge.material as T.MeshStandardMaterial).opacity=stream.source===s.selected||stream.target===s.selected?.95:.35;
      });
    };
    syncAppearance.current();
    syncAnchors.current=()=>{
      objects.updateWorldMatrix(true,true);
      edges.forEach((edge,i)=>{const e=edge.userData.stream;const a=assetObjects.current.get(e.source),b=assetObjects.current.get(e.target);const aVisible=!!a&&a.visible,bVisible=!!b&&b.visible;const inScope=state.current.areaStreamIds.has(e.id);edge.visible=inScope&&aVisible&&bVisible;particles[i].userData.available=edge.visible;if(!inScope||!a||!b||(!aVisible&&!bVisible))return;let p=sceneStreamAnchor(a),q=sceneStreamAnchor(b);if(aVisible!==bVisible){const visible=aVisible?p:q,hidden=aVisible?q:p;const direction=visible.clone().sub(hidden).setY(0).normalize();if(aVisible){p=visible;q=visible.clone().add(direction.multiplyScalar(12));}else{p=visible.clone().sub(direction.multiplyScalar(12));q=visible;}}const mid=p.clone().lerp(q,.5);mid.y+=e.material.includes('water')?1:5;const key=[...p.toArray(),...q.toArray()].join(',');if(edge.userData.anchorKey!==key){const curve=new T.QuadraticBezierCurve3(p,mid,q);edge.geometry.dispose();edge.geometry=new T.TubeGeometry(curve,18,e.material.includes('water')?.4:.65,5,false);edge.userData.anchorKey=key;particles[i].userData.curve=curve;}});
      streamBatches?.rebuild(edges);
      invalidate.current();
    };syncAnchors.current();
    const resize=new ResizeObserver(()=>{const w=element.clientWidth,h=element.clientHeight;if(w>0&&h>0){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();fitCamera.current();invalidate.current();}});resize.observe(element);
    const recolor=()=>{const light=document.documentElement.dataset.theme==='light'||document.documentElement.getAttribute('data-color-scheme')==='light';scene.background=new T.Color(light?0xdce4e2:0x1b292c);(ground.material as T.MeshStandardMaterial).color.setHex(light?0xb8c2bd:0x394a4a);invalidate.current();};recolor();const theme=new MutationObserver(recolor);theme.observe(document.documentElement,{attributes:true});
    let downX=0,downY=0;const down=(e:PointerEvent)=>{downX=e.clientX;downY=e.clientY;};const ray=new T.Raycaster();
    const hitAsset=(e:PointerEvent)=>{const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);for(const hit of ray.intersectObjects([...assetObjects.current.values()].filter(object=>object.visible).concat(instances?[instances.group]:[]),true)){const instanceId=instances?.assetAt(hit.object,hit.instanceId);if(instanceId)return instanceId;let o:T.Object3D|null=hit.object;while(o&&!o.userData.assetId)o=o.parent;if(o?.userData.assetId)return String(o.userData.assetId);}return null;};
    const click=(e:PointerEvent)=>{if(Math.hypot(e.clientX-downX,e.clientY-downY)>6)return;const id=hitAsset(e);if(id){state.current.onSelect(id);const area=areaForAsset(plant,id);if(area)state.current.onScopeChange(area);}};
    const hover=(e:PointerEvent)=>{const id=hitAsset(e);renderer.domElement.style.cursor=id?'pointer':'grab';if(hoveredRef.current!==id){hoveredRef.current=id;setHovered(id);state.current.onHoverAsset(id);}};
    const leave=()=>{renderer.domElement.style.cursor='grab';if(hoveredRef.current!==null){hoveredRef.current=null;setHovered(null);state.current.onHoverAsset(null);}};
    renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',click);renderer.domElement.addEventListener('pointermove',hover);renderer.domElement.addEventListener('pointerleave',leave);
    const point=new T.Vector3();
    const animate=(t:number)=>{const m=motion.current;
      particles.forEach((dot,i)=>{dot.userData.speed=m.speeds[i]??0;});
      if(flow)flow.update(particles,t,m.active);
      else particles.forEach((dot,i)=>{
        dot.visible=flowPoint(dot,i,t,m.active,point);
        if(dot.visible)dot.position.copy(point);
      });
      renderer.render(scene,camera);
    };draw.current=animate;invalidate.current=requestDraw;controls.addEventListener('change',requestDraw);requestDraw();
    return()=>{releaseInstances.current();if(flow){scene.remove(flow.group);flow.dispose();}if(streamBatches){scene.remove(streamBatches.group);streamBatches.dispose();for(const edge of edges)edge.geometry.dispose();streamMaterials?.forEach(material=>material.dispose());}pauseDraw();draw.current=()=>{};resize.disconnect();theme.disconnect();controls.dispose();renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',click);renderer.domElement.removeEventListener('pointermove',hover);renderer.domElement.removeEventListener('pointerleave',leave);scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});renderer.dispose();renderer.domElement.remove();root.current=null;groundRef.current=null;gridRef.current=null;invalidate.current=()=>{};syncAnchors.current=()=>{};syncAppearance.current=()=>{};syncSiteLayer.current=()=>{};emphasis.current.clear();fitCamera.current=()=>{};};
  },[plant,siteBindings,requestDraw,pauseDraw]);
  useEffect(()=>{
    const files=savedFiles.current, active=root.current;
    if(!files?.size || !active)return;
    const attempt=++importAttempt.current;
    const groups=new Map<File,Set<string>>();
    for(const [id,file] of files){const ids=groups.get(file)??new Set<string>();ids.add(id);groups.set(file,ids);}
    setRestoring(true);
    void (async()=>{
      try {
        const replacements=new Map<string,T.Object3D>();
        for(const [file,ids] of groups){
          const parsed=await readSceneFile(file,plant,active);
          for(const id of ids){const object=parsed.get(id);if(!object)throw Error('Saved asset identity missing');replacements.set(id,object);}
        }
        if(attempt!==importAttempt.current || root.current!==active)return;
        applyAssets(replacements);importedIds.current=new Set(replacements.keys());setImported(importedIds.current.size);setError('');
      } catch(e){if(attempt===importAttempt.current)setError(String(e));}
      finally {if(attempt===importAttempt.current)setRestoring(false);}
    })();
  },[plant,siteBindings,requestDraw,pauseDraw]);
  useEffect(()=>{
    state.current.areaAssetIds=new Set(areaModel.coreAssets.map(a=>a.id));
    state.current.areaStreamIds=new Set(areaModel.streams.map(e=>e.id));
    for(const [id,object] of assetObjects.current)object.visible=state.current.areaAssetIds.has(id);
    syncInstances.current();
    syncAnchors.current();
    const focus=areaModel.coreAssets.length?areaModel.coreAssets:plant.assets;
    const bounds=new T.Box3();
    const equipmentBounds:T.Box3[]=[];
    for(const asset of focus){const object=assetObjects.current.get(asset.id);if(object){const box=new T.Box3().setFromObject(object);if(!box.isEmpty()){equipmentBounds.push(box);bounds.union(box);}}}
    const minX=bounds.isEmpty()?Math.min(...focus.map(a=>a.position[0]-a.size[0]/2)):bounds.min.x;
    const maxX=bounds.isEmpty()?Math.max(...focus.map(a=>a.position[0]+a.size[0]/2)):bounds.max.x;
    const minY=bounds.isEmpty()?0:bounds.min.y,maxY=bounds.isEmpty()?Math.max(...focus.map(a=>a.size[1])):bounds.max.y;
    const minZ=bounds.isEmpty()?Math.min(...focus.map(a=>a.position[2]-a.size[2]/2)):bounds.min.z;
    const maxZ=bounds.isEmpty()?Math.max(...focus.map(a=>a.position[2]+a.size[2]/2)):bounds.max.z;
    const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2,centerZ=(minZ+maxZ)/2;
    const width=Math.max(1,maxX-minX),depth=Math.max(1,maxZ-minZ);
    const camera=cameraRef.current;
    const framingBounds=bounds.isEmpty()?new T.Box3(new T.Vector3(minX,minY,minZ),new T.Vector3(maxX,maxY,maxZ)):bounds;
    const center=new T.Vector3(centerX,centerY,centerZ);
    const defaultDirection=areaViewDirection(framingBounds);
    const frame=(direction: T.Vector3)=>{
      if(!camera)return;
      const distance=fitEquipmentDistance(equipmentBounds.length?equipmentBounds:[framingBounds],camera.camera,direction,1.12);
      camera.camera.far=Math.max(2400,distance*5);
      camera.camera.near=Math.max(.1,distance/10000);
      camera.camera.updateProjectionMatrix();
      camera.controls.maxDistance=Math.max(2200,distance*4);
      camera.controls.target.copy(center);
      camera.camera.position.copy(center).addScaledVector(direction.clone().normalize(),distance);
      camera.camera.lookAt(center);
      camera.controls.update();
    };
    frameView.current=(top)=>frame(top?new T.Vector3(0,1,.001):defaultDirection);
    fitCamera.current=()=>{
      if(!camera)return;
      const direction=camera.camera.position.clone().sub(camera.controls.target);
      frame(direction.lengthSq()>0?direction.normalize():defaultDirection);
    };
    const siteWidth=Math.max(28,width*1.32),siteDepth=Math.max(24,depth*1.32);
    if(sunRef.current){
      const sun=sunRef.current, span=Math.max(190,siteWidth,siteDepth,maxY-minY);
      sun.target.position.copy(center);
      sun.position.copy(center).add(new T.Vector3(-.6,1,.6).multiplyScalar(span));
      Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:span*5});
      sun.shadow.camera.updateProjectionMatrix();
    }
    if(groundRef.current){groundRef.current.scale.set(siteWidth/420,siteDepth/260,1);groundRef.current.position.set(centerX,-.4,centerZ);}
    if(gridRef.current){gridRef.current.scale.set(siteWidth/280,1,siteDepth/280);gridRef.current.position.set(centerX,-.34,centerZ);}
    frame(defaultDirection);
    invalidate.current();
  },[areaModel,plant,scope,sceneRevision]);
  useEffect(()=>{syncAppearance.current();invalidate.current();},[selected,highlight]);
  useEffect(()=>{syncSiteLayer.current();},[siteBindings,siteResults,live,now,overlay,scope]);
  useEffect(()=>{invalidate.current();},[hovered,playing,motionActive,speeds,trace,step,method,live,now,engines,overlay,lang,scope]);
  const go=(top=false)=>{frameView.current(top);invalidate.current();};
  async function exportScene(){if(!root.current)return;const result=await new GLTFExporter().parseAsync(root.current,{binary:true});const blob=new Blob([result as ArrayBuffer],{type:'model/gltf-binary'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='orebridge-reference.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function applyAssets(replacements:Map<string,T.Object3D>) {
    const active=root.current; if(!active)return;
    releaseInstances.current();
    assetObjects.current=replaceSceneAssets(active,replacements);
    for(const [id,object] of assetObjects.current)object.visible=state.current.areaAssetIds.has(id);
    emphasis.current=collectSceneEmphasis(assetObjects.current);
    syncAppearance.current(); syncAnchors.current();
    setSceneRevision(n=>n+1);
  }
  async function importScene(file:File) {
    const attempt=++importAttempt.current, active=root.current;
    try {
      if(!active)return;
      const replacements=await readSceneFile(file,plant,active);
      if(attempt!==importAttempt.current || root.current!==active)return;
      applyAssets(replacements);
      for(const id of replacements.keys())importedIds.current.add(id);
      onSceneImport?.([...replacements.keys()],file);
      setImported(importedIds.current.size); setError('');
    } catch(e) {if(attempt===importAttempt.current)setError(String(e));}
  }
  function restoreScene() {
    ++importAttempt.current;
    const reference=buildPlant(plant);
    const replacements=new Map(reference.children.map(object=>[String(object.userData.assetId),object]));
    applyAssets(replacements); importedIds.current.clear(); onSceneReset?.(); setImported(0); setError('');
  }
  const boundaries=[...areaModel.incoming.map(stream=>({stream,direction:lang==='es'?'Entrada':'Incoming',neighbor:stream.source})),...areaModel.outgoing.map(stream=>({stream,direction:lang==='es'?'Salida':'Outgoing',neighbor:stream.target}))];
  const toolbar=<div className="ob-toolbar">{live!==null&&<label><input type="checkbox" checked={liveMotion&&!reducedMotion} disabled={reducedMotion} onChange={e=>setLiveMotion(e.target.checked)}/>{lang==='es'?'Animar flujos medidos enlazados':'Animate bound live flows'}</label>}{live!==null&&<small>{lang==='es'?'Solo flujos con medición válida enlazada.':'Only valid explicitly bound flow measurements move.'} · {visibleFlowCount} {lang==='es'?'flujos disponibles':'flows available'}</small>}<select aria-label={lang==='es'?'Capa de información':'Information layer'} value={overlay} onChange={e=>onOverlay(e.target.value as typeof overlay)}><option value="observations">{lang==='es'?'Observaciones de planta':'Plant observations'}</option><option value="engines">{lang==='es'?'Referencias de motores CAOS':'CAOS engine references'}</option></select><button onClick={()=>go()}>{lang==='es'?'Vista general':'Overview'}</button><button onClick={()=>go(true)}>{lang==='es'?'Planta superior':'Top view'}</button><button onClick={()=>void exportScene()}>{lang==='es'?'Exportar GLB':'Export GLB'}</button>{(imported>0||!!sceneFiles?.size)&&<button disabled={restoring} onClick={restoreScene}>{lang==='es'?'Restaurar referencia':'Restore reference'}</button>}<label className="ob-file">{lang==='es'?'Importar glTF':'Import glTF'}<input disabled={restoring} type="file" accept=".gltf,.glb" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importScene(file);}}/></label><small>{lang==='es'?'Solo se vinculan equipos con identidad explícita. Los demás conservan la geometría de referencia.':'Only explicitly identified assets are imported. Other equipment retains reference geometry.'}</small></div>; return <div className="ob-scene-wrap" data-scope={scope} data-selected-asset={selected} data-hovered-asset={hovered ?? ''} data-visible-assets={areaModel.coreAssets.length} data-imported-assets={imported} data-scene-assets={assetObjects.current.size}><Scene3DFrame label={lang==='es'?'Vista 3D del circuito de planta':'Plant circuit 3D scene'} legendLabel={lang==='es'?'Leyenda de escena':'Scene legend'} className="ob-scene-frame" controls={toolbar} legend={imported?(lang==='es'?'Geometría importada y de referencia':'Imported and reference geometry'):(lang==='es'?'Geometría de referencia · metros':'Reference geometry · metres')}><div className="ob-scene-stage"><div ref={host} className="ob-scene" data-testid="plant-scene"/></div></Scene3DFrame>{error&&<p role="alert" className="ob-scene-message">{error}</p>}{boundaries.length>0&&<section className="ob-scene-boundaries" aria-label={lang==='es'?'Conexiones de área':'Area connections'}><strong>{lang==='es'?'Conexiones con otras áreas':'Connections to adjacent areas'}</strong><div>{boundaries.map(({stream,direction,neighbor})=>{const adjacent=PLANT_AREAS.find(area=>area.id===areaForAsset(plant,neighbor))?.name[lang]??neighbor;return <article key={stream.id}><small>{direction} · {adjacent}</small><span>{stream.source} → {stream.target}</span><b>{formatValue(stream.nominal,lang,1)} {stream.unit}{stream.water_m3_h&&!/m[³3]\s*\/\s*h/i.test(stream.unit)?` · ${stream.water_m3_h.toLocaleString(lang)} m³/h`:''}</b></article>})}</div></section>}{overlay==='engines'&&plant.provenance==='operator_supplied_unverified'&&<section className="ob-site-scene-legend" aria-label={lang==='es'?'Motores vinculados':'Bound engines'}>
      <strong>{lang==='es'?'Motores vinculados en la escena':'Bound engines in the scene'}</strong>
      <div>{(siteBindings??[]).filter(b=>areaModel.coreAssets.some(a=>a.id===b.asset_id)).map(b=>{
        const status=siteResultState(siteResults?.get(b.asset_id),live,plant,now);
        return <button type="button" key={b.asset_id} aria-pressed={selected===b.asset_id} onClick={()=>onSelect(b.asset_id)}>
          <i aria-hidden="true" style={{backgroundColor:'#'+SITE_STATE_COLORS[status].toString(16).padStart(6,'0')}}/>
          <span><b>{b.asset_id} · {SITE_MODEL_NAMES[b.model]}</b><small>{SITE_RESULT_LABELS[status][lang]}</small></span>
        </button>;
      })}</div>
      {!(siteBindings??[]).some(b=>areaModel.coreAssets.some(a=>a.id===b.asset_id))&&<small>{lang==='es'?'Sin motores vinculados en esta área.':'No engines bound in this area.'}</small>}
    </section>}<div className="ob-scene-caption">{overlay==='engines'?(plant.provenance==='operator_supplied_unverified'?(lang==='es'?'Los anillos indican el estado de evidencia del modelo vinculado, no mediciones de planta.':'Rings show bound model evidence status, not plant measurements.'):(lang==='es'?'Casos externos de referencia; no son mediciones de esta planta.':'Upstream reference cases; these are not plant measurements.')):lang==='es'?'La escena muestra geometría de referencia, no una medición de planta.':'The scene shows reference geometry, not a plant measurement.'}<br/>{lang==='es'?'Arrastre para orbitar · rueda para acercar · pulse un equipo':'Drag to orbit · scroll to zoom · click equipment'}</div></div>;
}
