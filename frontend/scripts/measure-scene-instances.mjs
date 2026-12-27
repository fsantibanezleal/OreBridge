import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = process.env.OREBRIDGE_INSTANCE_OUTPUT;
if (!output || !process.env.TEMP) throw new Error('Set output and temporary directory');
const plant = JSON.parse(await readFile(path.join(root, '../data/derived/plant.json'), 'utf8'));
const server = await createServer({root, cacheDir:path.join(process.env.TEMP, 'orebridge-vite-instances'),
  server:{host:'127.0.0.1', port:0}, appType:'custom'});
await server.listen();
const browser = await chromium.launch({headless:true, args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:1000,height:650}});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
  await page.route('**/instance-empty', r => r.fulfill({contentType:'text/html',body:'<!doctype html><html></html>'}));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/instance-empty');
  const results = await page.evaluate(async reference => {
    const source = await (await fetch('/src/workbench/scene.ts')).text();
    const threeUrl = source.match(/from "([^"]*three\.js[^"]*)"/)?.[1];
    if(!threeUrl) throw Error('Three module missing');
    const T = await import(threeUrl);
    const {buildPlant} = await import('/src/workbench/scene.ts');
    const {createSceneInstances,isSceneInstanceSource} = await import('/src/workbench/scene-instances.ts');
    const {createStreamBatches} = await import('/src/workbench/stream-batches.ts');
    const {workload} = await import('/scripts/plant-scale-workload.mjs');
    const results = [];
    for (const count of [100, 250]) {
      const plant = workload(reference, count);
      const start = performance.now();
      const root = buildPlant(plant);
      const buildMs = performance.now()-start;
      const scene = new T.Scene(); scene.add(root);
      scene.add(new T.HemisphereLight(0xe8f0ee,0x53635f,1.6));
      const sun = new T.DirectionalLight(0xfff0d5,3.2); sun.position.set(-115,190,115); scene.add(sun);
      const camera = new T.PerspectiveCamera(38,1000/650,.1,5000);
      const bounds=new T.Box3().setFromObject(root), center=bounds.getCenter(new T.Vector3());
      const radius=bounds.getSize(new T.Vector3()).length();
      camera.position.copy(center).add(new T.Vector3(175,150,195).normalize().multiplyScalar(radius*1.8));
      camera.lookAt(center);
      const renderer = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
      renderer.setSize(1000,650); renderer.toneMapping=T.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
      const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable';
      const sources=[];
      root.traverse(o=>{if(o instanceof T.Mesh) sources.push(o);});
      const instances=createSceneInstances(root); scene.add(instances.group);
      const draw = instanced => {
        instances.group.visible=instanced;
        for(const o of sources) if(isSceneInstanceSource(o)) o.layers.set(instanced?31:0);
        const t=performance.now(); renderer.render(scene,camera);
        const pixel=new Uint8Array(4); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return {ms:performance.now()-t,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      };
      const samples=[[],[]]; let stats=[];
      for(let i=0;i<2;i++){draw(false);draw(true);}
      for(let i=0;i<6;i++) for(const mode of [i%2,1-i%2]) {
        const s=draw(!!mode); samples[mode].push(s.ms); stats[mode]=s;
      }
      const pixels=mode=>{draw(mode);const p=new Uint8Array(1000*650*4);gl.readPixels(0,0,1000,650,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
      const a=pixels(false), b=pixels(true); let error=0;
      for(let i=0;i<a.length;i++) error+=Math.abs(a[i]-b[i]);
      const meanPixelError=error/a.length;
      results.push({count,buildMs,gpu,instanceBatches:instances.group.children.length,
        baseline:{...stats[0],samples:samples[0]},instanced:{...stats[1],samples:samples[1]},meanPixelError});
      instances.dispose(); renderer.dispose(); renderer.forceContextLoss();
      const geometries=new Set(), materials=new Set();
      root.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
      for(const g of geometries)g.dispose(); for(const m of materials)m.dispose();
    }
    const plant=workload(reference,250), byId=new Map(plant.assets.map(a=>[a.id,a]));
    const edges=[], plain=new T.Group(), scene=new T.Scene();
    scene.add(plain, new T.HemisphereLight(0xe8f0ee,0x53635f,1.6));
    const sun=new T.DirectionalLight(0xfff0d5,3.2);sun.position.set(-115,190,115);scene.add(sun);
    for(const stream of plant.streams) {
      const a=byId.get(stream.source),b=byId.get(stream.target);
      const p=new T.Vector3(a.position[0],2,a.position[2]),q=new T.Vector3(b.position[0],2,b.position[2]);
      const mid=p.clone().lerp(q,.5);mid.y+=stream.material.includes('water')?1:5;
      const water=stream.material==='water'||(stream.water_m3_h>0&&['solution','electrolyte'].includes(stream.material));
      const mesh=new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(p,mid,q),18,stream.material.includes('water')?.4:.65,5,false),
        new T.MeshStandardMaterial({color:water?0x288cba:0x9b7751,transparent:true,opacity:stream.source===plant.assets[0].id||stream.target===plant.assets[0].id?.95:.35}));
      mesh.userData={stream,water};plain.add(mesh);edges.push(mesh);
    }
    const batch=createStreamBatches(); batch.select(plant.assets[0].id); batch.rebuild(edges); scene.add(batch.group);
    const bounds=new T.Box3().setFromObject(plain), center=bounds.getCenter(new T.Vector3());
    const camera=new T.PerspectiveCamera(38,1000/650,.1,5000);
    camera.position.copy(center).add(new T.Vector3(175,150,195).normalize().multiplyScalar(bounds.getSize(new T.Vector3()).length()*1.8));
    camera.lookAt(center);
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(1000,650);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    const gl=renderer.getContext(), one=new Uint8Array(4);
    const render=mode=>{plain.visible=!mode;batch.group.visible=mode;const t=performance.now();
      renderer.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,one);
      return {ms:performance.now()-t,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};};
    const samples=[[],[]];let stats=[];
    for(let i=0;i<2;i++){render(false);render(true);}
    for(let i=0;i<6;i++)for(const mode of [i%2,1-i%2]){const stat=render(!!mode);samples[mode].push(stat.ms);stats[mode]=stat;}
    const pixels=mode=>{render(mode);const p=new Uint8Array(1000*650*4);gl.readPixels(0,0,1000,650,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;};
    const a=pixels(false), b=pixels(true);let error=0;for(let i=0;i<a.length;i++)error+=Math.abs(a[i]-b[i]);
    results.push({kind:'streams',count:edges.length,batches:batch.group.children.length,
      baseline:{...stats[0],samples:samples[0]},instanced:{...stats[1],samples:samples[1]},meanPixelError:error/a.length});
    batch.dispose();renderer.dispose();renderer.forceContextLoss();
    edges.forEach(edge=>{edge.geometry.dispose();edge.material.dispose();});
    return results;
  }, plant);
  if(errors.length) throw Error(errors.join('\n'));
  if(results.some(r=>r.meanPixelError>2 || r.instanced.calls>=r.baseline.calls)) throw Error(JSON.stringify(results));
  await writeFile(output,JSON.stringify({schema:'orebridge.scene-instances-screen/v1',
    scope:'equipment and streams measured separately, global framing, software WebGL, no field capacity claim',
    harnessSha256:createHash('sha256').update((await readFile(fileURLToPath(import.meta.url),'utf8')).replace(/\r\n/g,'\n')).digest('hex'),results},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify(results.map(({kind,count,buildMs,baseline,instanced,meanPixelError})=>({kind:kind??'equipment',count,buildMs,
    baselineCalls:baseline.calls,instancedCalls:instanced.calls,meanPixelError}))));
} finally {await browser.close();await server.close();}
