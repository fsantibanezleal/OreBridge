import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bytes=await readFile(path.join(root,'../data/derived/plant.json'));
const server=await createServer({root,optimizeDeps:{include:['three','three/addons/utils/BufferGeometryUtils.js']},server:{host:'127.0.0.1',port:0},appType:'custom'});
await server.listen();
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1100,height:750}});
  await page.route('**/benchmark-empty',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/benchmark-empty');
  const result=await page.evaluate(async plant=>{
    const sceneSource=await (await fetch('/src/workbench/scene.ts')).text();
    const threeUrl=sceneSource.match(/from "([^"]*three\.js[^"]*)"/)?.[1];
    if(!threeUrl)throw Error('Cannot locate Vite Three.js module');
    const T=await import(threeUrl);
    const {equipment}=await import('/src/workbench/scene.ts');
    const {batchAssetMeshes}=await import('/src/workbench/scene-batching.ts');
    const started=performance.now();
    const group=new T.Group();
    for(const a of plant.assets)group.add(equipment(a));
    const buildMs=performance.now()-started;
    const bounds=group.children.map(o=>new T.Box3().setFromObject(o));
    const scene=new T.Scene();scene.add(group);
    scene.background=new T.Color(0xdce4e2);
    scene.add(new T.HemisphereLight(0xe8f0ee,0x53635f,1.6));
    const sun=new T.DirectionalLight(0xfff0d5,3.2);sun.position.set(-115,190,115);sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-190;sun.shadow.camera.right=190;
    sun.shadow.camera.top=140;sun.shadow.camera.bottom=-140;sun.shadow.bias=-.00015;scene.add(sun);
    const camera=new T.PerspectiveCamera(38,1000/650,.1,2400);
    camera.position.set(175,150,195);camera.lookAt(8,0,0);
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
    renderer.setSize(1000,650);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
    renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
    const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable';
    const pixels=()=>{
      renderer.render(scene,camera);
      const data=new Uint8Array(1000*650*4);gl.readPixels(0,0,1000,650,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;
    };
    const batched=group.clone(true);
    scene.add(batched);
    const t=performance.now();const counts=batched.children.map(o=>batchAssetMeshes(o));
    const batchMs=performance.now()-t;
    const readOne=new Uint8Array(4);
    const times=[[],[]], stats=[{},{}];
    const render=(which,record)=>{
      group.visible=which===0;batched.visible=which===1;
      const start=performance.now();
      renderer.render(scene,camera);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,readOne);
      const elapsed=performance.now()-start;
      stats[which]={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      if(record)times[which].push(elapsed);
    };
    for(let i=0;i<4;i++){render(0,false);render(1,false);}
    for(let i=0;i<24;i++){render(i%2,true);render(1-i%2,true);}
    const summarize=(i)=>{const ms=times[i].sort((a,b)=>a-b);return {...stats[i],
      p50_ms:ms[Math.ceil(ms.length*.5)-1],p95_ms:ms[Math.ceil(ms.length*.95)-1],samples:ms.length};};
    group.visible=true;batched.visible=false;const a=pixels();
    let maxBoundsError=0;
    batched.children.forEach((o,i)=>{
      const b=new T.Box3().setFromObject(o);
      maxBoundsError=Math.max(maxBoundsError,b.min.distanceTo(bounds[i].min),b.max.distanceTo(bounds[i].max));
    });
    group.visible=false;batched.visible=true;const b=pixels();
    const before=summarize(0),after=summarize(1);
    let diff=0;for(let i=0;i<a.length;i++)if(i%4!==3)diff+=Math.abs(a[i]-b[i]);
    const meanPixelError=diff/(1000*650*3);
    renderer.dispose();
    return {gpu,assets:plant.assets.length,build_ms:buildMs,batch_ms:batchMs,
      meshes_before:counts.reduce((n,x)=>n+x.before,0),meshes_after:counts.reduce((n,x)=>n+x.after,0),
      max_bounds_error:maxBoundsError,mean_rgb_absolute_error:meanPixelError,before,after};
  },JSON.parse(bytes));
  if(result.before.samples!==24 || result.after.samples!==24 || result.max_bounds_error>0.001 || result.mean_rgb_absolute_error>2 || result.after.calls>=result.before.calls
    || result.after.triangles!==result.before.triangles)throw Error(JSON.stringify(result));
  const report={schema:'orebridge.scene-batching/v1',plant_sha256:createHash('sha256').update(bytes).digest('hex'),
    browser:browser.version(),platform:process.platform,viewport:[1000,650],
    caveat:'Local headless WebGL, alternating order with readPixels synchronization, fixed scene and camera. Diagnostic only; not target-device capacity.',...result};
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally {await browser.close();await server.close();}
