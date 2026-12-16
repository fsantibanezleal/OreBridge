import { createServer } from 'vite';
import * as T from 'three';
import { readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bytes = await readFile(path.join(root, '../data/derived/plant.json'));
const plant = JSON.parse(bytes);
const server = await createServer({root, server:{middlewareMode:true}, appType:'custom'});
const quantile = (a,p) => [...a].sort((x,y)=>x-y)[Math.min(a.length-1, Math.ceil(a.length*p)-1)];
try {
  const {buildPlant} = await server.ssrLoadModule('/src/workbench/scene.ts');
  const {collectSceneEmphasis,updateSceneEmphasis} = await server.ssrLoadModule('/src/workbench/scene-emphasis.ts');
  const group = buildPlant(plant);
  const originals = [...group.children];
  const reports = [];
  for (const size of [originals.length, 100]) {
    const assets = new Map(originals.map(o=>[String(o.userData.assetId),o]));
    for(let i=originals.length;i<size;i++){
      const clone=originals[i%originals.length].clone(true);
      clone.userData.assetId='generated-'+i;
      assets.set(clone.userData.assetId,clone);
    }
    let t=performance.now();
    const cache=collectSceneEmphasis(assets);
    const collectMs=performance.now()-t;
    const ids=[...assets.keys()];
    const highlight=new Set();
    const legacy=(selected)=>{
      let writes=0;
      for(const [id,object] of assets) object.traverse(child=>{
        if(child instanceof T.Mesh && child.material.emissive){
          child.material.emissive.setHex(id===selected?0x244b45:0);
          writes++;
        }
      });
      return writes;
    };
    const run=(fn,change)=>{
      const times=[];let writes=0;
      for(let i=0;i<110;i++){
        const selected=ids[change?i%ids.length:0];
        const start=performance.now(); const count=fn(selected);const ms=performance.now()-start;
        if(i>=10){times.push(ms);writes+=count;}
      }
      return {samples:times.length,writes,p50_ms:quantile(times,.5),p95_ms:quantile(times,.95)};
    };
    const oldStable=run(legacy,false);
    const cachedStable=run(id=>updateSceneEmphasis(cache,id,highlight),false);
    const oldChange=run(legacy,true);
    const cachedChange=run(id=>updateSceneEmphasis(cache,id,highlight),true);
    reports.push({assets:size,collect_ms:collectMs,legacy_stable:oldStable,cached_stable:cachedStable,
      legacy_selection_change:oldChange,cached_selection_change:cachedChange});
  }
  const report={schema:'orebridge.scene-emphasis-cpu/v1',classification:'CPU material updates only; no WebGL rendering',
    node:process.version,platform:process.platform,arch:process.arch,plant_sha256:createHash('sha256').update(bytes).digest('hex'),
    generated_scale:'100 uses cloned authored equipment geometry and independently isolated materials',
    caveat:'Sequential local samples after ten warmups, no host-load control; timings are diagnostic only.',reports};
  if(process.argv[2]) await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
} finally { await server.close(); }
