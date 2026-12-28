import assert from 'node:assert/strict';
import { launchAcceptanceBrowser } from './browser.mjs';

const base=process.argv[2] || 'https://orebridge.fasl-work.com';
const browser=await launchAcceptanceBrowser();
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  for (const area of ['mine-extraction','crushing-stockpiling','grinding','flotation','leach-sx-ew',
    'thickening-filtration','tailings','utilities']) {
    await page.goto(base+'/app?'+new URLSearchParams({area,view:'schematic',focus:'1'}),{waitUntil:'domcontentloaded'});
    await page.locator('.ob-process-schematic').waitFor();
    const overlaps=await page.locator('[data-schematic-line]').evaluateAll(nodes=>{
      const paths=nodes.map(path=>{
        const length=path.getTotalLength(), points=[];
        for(let d=20;d<length-20;d+=8){const p=path.getPointAtLength(d);points.push([p.x,p.y]);}
        return {id:path.closest('[data-stream-id]')?.getAttribute('data-stream-id'),points};
      });
      const found=[];
      for(let i=0;i<paths.length;i++)for(let j=i+1;j<paths.length;j++){
        const hits=paths[i].points.filter(([x,y])=>paths[j].points.some(([a,b])=>(x-a)**2+(y-b)**2<9)).length;
        if(hits>=6)found.push([paths[i].id,paths[j].id,hits*8]);
      }
      return found;
    });
    assert.deepEqual(overlaps,[],`${area} has long coincident stream tracks`);
  }
  console.log('Eight area schematics passed the coincident-track screen.');
} finally {await browser.close();}
