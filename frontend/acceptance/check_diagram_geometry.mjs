import { launchAcceptanceBrowser } from './browser.mjs';
import { readFile } from 'node:fs/promises';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4199';
const areas = [
  'mine-extraction', 'crushing-stockpiling', 'grinding', 'flotation',
  'leach-sx-ew', 'thickening-filtration', 'water-balance', 'tailings', 'utilities',
];
const expectedNodes = {
  'mine-extraction': 3,
  'crushing-stockpiling': 5,
  grinding: 6,
  flotation: 3,
  'leach-sx-ew': 8,
  'thickening-filtration': 3,
  'water-balance': 6,
  tailings: 3,
  utilities: 5,
};
const expectedPlanAssets = { ...expectedNodes, 'water-balance': 22 };
const areaAssetIds = {
  'mine-extraction': ['PIT', 'SHV', 'TRK'],
  'crushing-stockpiling': ['ROM', 'CV1', 'CR1', 'SC1', 'CR2'],
  grinding: ['BIN', 'SAG', 'BAL', 'PU1', 'CY1', 'MOT'],
  flotation: ['FL1', 'FL2', 'RGM'],
  'leach-sx-ew': ['HEP', 'LCH', 'PLS', 'SX1', 'SX2', 'EW1', 'CAT', 'RAF'],
  'thickening-filtration': ['CTH', 'FIL', 'CON'],
  tailings: ['TTH', 'TSF', 'MON'],
  utilities: ['PU2', 'PWT', 'MWT', 'ACD', 'SUB'],
};
const referencePlant = JSON.parse(await readFile(new URL('../../data/derived/plant.json', import.meta.url), 'utf8'));
let browser = await launchAcceptanceBrowser();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
const errors = [];
try {
  for (const language of ['EN', 'ES']) {
    await page.goto(`${baseUrl}/app?view=diagram`, { waitUntil: 'networkidle' });
    const languageButton = page.getByRole('button', { name: 'Switch language' });
    if ((await languageButton.innerText()).trim().toUpperCase() !== language) await languageButton.click();
    for (const area of areas) {
      await page.goto(`${baseUrl}/app?area=${area}&view=schematic`, { waitUntil: 'networkidle' });
      const svg = area === 'water-balance'
        ? page.locator('.ob-water-schematic')
        : page.getByTestId(`area-schematic-${area}`);
      if (!(await svg.count())) {
        errors.push(`${language}/${area}: detailed area schematic did not render`);
        continue;
      }
      const scroll = await svg.evaluate((root) => ({
        clientWidth: root.parentElement?.clientWidth ?? 0,
        scrollWidth: root.parentElement?.scrollWidth ?? 0,
        hint: root.parentElement?.previousElementSibling ? getComputedStyle(root.parentElement.previousElementSibling).display : 'missing',
      }));
      if (scroll.scrollWidth > scroll.clientWidth + 1 && scroll.hint === 'none') errors.push(`${language}/${area}: clipped schematic has no visible horizontal-scroll hint`);
      const result = await svg.evaluate((root) => {
        const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        const water=root.classList.contains('ob-water-schematic');
        const nodes=water?[...root.querySelectorAll('.ob-water-area')].map(e=>e.getBoundingClientRect()):[...root.querySelectorAll('.ob-schematic-node')].map(e=>e.getBoundingClientRect());
        const routeGroups=[...root.querySelectorAll(water?'.ob-water-route':'.ob-process-stream:not(.boundary)')];
        const labelGroups=routeGroups.map(g=>{const r=[...g.querySelectorAll('text')].map(e=>e.getBoundingClientRect()).filter(b=>b.width>0&&b.height>0);return r.length?{left:Math.min(...r.map(b=>b.left)),right:Math.max(...r.map(b=>b.right)),top:Math.min(...r.map(b=>b.top)),bottom:Math.max(...r.map(b=>b.bottom))}:null}).filter(Boolean);
        const labels=labelGroups;
        const nodeLabels=labels.flatMap((label,i)=>nodes.flatMap((node,j)=>overlap(label,node)?['route label '+(i+1)+' intersects equipment/area '+(j+1)]:[]));
        const labelOverlap=labels.flatMap((label,i)=>labels.slice(i+1).flatMap((other,j)=>overlap(label,other)?['route label '+(i+1)+' intersects label '+(i+j+2)]:[]));
        const routeCrossings=water?(()=>{const paths=routeGroups.map(g=>g.querySelector('path')).filter(Boolean),points=paths.map(p=>Array.from({length:81},(_,i)=>p.getPointAtLength(p.getTotalLength()*i/80)));const hits=[];for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){let closest=Infinity;for(let a=4;a<77;a++)for(let b=4;b<77;b++)closest=Math.min(closest,Math.hypot(points[i][a].x-points[j][b].x,points[i][a].y-points[j][b].y));if(closest<5)hits.push(`water transfer ${i+1} crosses transfer ${j+1}`)}return hits})():[];
        const viewport=root.getBoundingClientRect();
        const boundaryGroups=[...root.querySelectorAll('.ob-boundary-port')].map(g=>({side:g.classList.contains('incoming')?'in':'out',box:g.getBoundingClientRect(),id:g.querySelector('.ob-boundary-route')?.textContent??'terminal'}));
        const boundaryOverlap=boundaryGroups.flatMap((a,i)=>boundaryGroups.slice(i+1).flatMap(b=>a.side===b.side&&overlap(a.box,b.box)?[a.id+' boundary label overlaps '+b.id]:[]));
        const clipped=[...root.querySelectorAll(water?'.ob-water-area,.ob-water-route text':'.ob-schematic-node,.ob-process-stream text,.ob-boundary-port')].flatMap(e=>{const b=e.getBoundingClientRect();return b.width&&b.height&&(b.left<viewport.left-1||b.right>viewport.right+1||b.top<viewport.top-1||b.bottom>viewport.bottom+1)?[(e.classList[0]??'content')+' is clipped by the SVG viewport']:[]});
        const names=[...root.querySelectorAll('.ob-node-name')].flatMap(e=>e.getBBox().width>148?[(e.closest('.ob-schematic-node')?.getAttribute('aria-label')??'equipment')+' name exceeds 148 SVG units']:[]);
        return{labelCount:routeGroups.length,nodeCount:nodes.length,issues:[...nodeLabels,...labelOverlap,...routeCrossings,...boundaryOverlap,...clipped,...names]};
      });
      const expectedNodeCount = expectedNodes[area];
      if (result.nodeCount < expectedNodeCount) errors.push(`${language}/${area}: diagram rendered ${result.nodeCount} nodes; expected at least ${expectedNodeCount}`);
      if (result.issues.length) errors.push(`${language}/${area}: ${result.issues.join('; ')}`);
      console.log(`${language}/${area}: ${result.nodeCount} ${area === 'water-balance' ? 'areas' : 'nodes'}, ${result.labelCount} ${area === 'water-balance' ? 'transfers' : 'labels'}, ${result.issues.length ? result.issues.join('; ') : 'clear'}`);

      await page.goto(`${baseUrl}/app?area=${area}&view=site-plan`, { waitUntil: 'networkidle' });
      if (area === 'water-balance') {
        await page.getByRole('button', { name: /Plant context|Contexto de planta/ }).click();
        await page.locator('[data-water-plan-mode="context"]').waitFor();
      }
      const plan = page.locator('.ob-site-plan');
      await plan.waitFor({ state: 'visible', timeout: 15000 });
      const kinds = await plan.locator('.ob-plan-asset-dot').evaluateAll(nodes => nodes.map(node => ({
        id: node.getAttribute('aria-label')?.split(' ')[0],
        kind: node.querySelector('.ob-spatial-equipment')?.getAttribute('data-equipment-kind'),
      })));
      for (const item of kinds) {
        if (referencePlant.assets.find(asset => asset.id === item.id)?.kind !== item.kind) {
          errors.push(`${language}/${area}/site-plan: incorrect physical drawing for ${item.id}`);
        }
      }
      const planResult = await plan.evaluate((root) => {
        const items = [...root.querySelectorAll('.ob-plan-asset-dot')].map((element) => {
          const box = element.getBoundingClientRect();
          return {
            element,
            id: element.querySelector('.ob-site-asset-id,.ob-water-plan-asset-id')?.textContent ?? 'unknown',
            box: { x: box.x, y: box.y, width: box.width, height: box.height },
          };
        });
        const overlap = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
        const collisions = [];
        for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
          if (overlap(items[i].box, items[j].box)) collisions.push(`${items[i].id} overlaps ${items[j].id}`);
        }
        const scope = root.closest('.ob-atlas-view')?.getAttribute('data-scope');
        const overview = scope === 'water-balance' || scope === 'global';
        const footprint = root.querySelector(overview ? '.ob-site-boundary' : '.ob-site-building')?.getBoundingClientRect();
        const outsideFootprint = footprint ? items.filter(({ box }) => box.x < footprint.x || box.y < footprint.y || box.x + box.width > footprint.x + footprint.width || box.y + box.height > footprint.y + footprint.height).map(({ id }) => id + ' is outside the footprint') : ['spatial footprint is missing'];
        if (scope === 'water-balance' && items.length !== 22) outsideFootprint.push('water layer must expose all 22 participating assets');
        if (root.querySelectorAll('.ob-spatial-equipment').length !== items.length) outsideFootprint.push('missing equipment footprints');
        const sheet = root.getBoundingClientRect();
        const clipped = items.filter(({ box }) => box.x < sheet.x || box.y < sheet.y || box.x + box.width > sheet.right || box.y + box.height > sheet.bottom).map(({ id }) => `${id} is outside the plan boundary`);
        return { count: items.length, issues: [...collisions, ...outsideFootprint, ...clipped] };
      });
      if (planResult.issues.length) errors.push(`${language}/${area}/site-plan: ${planResult.issues.join('; ')}`);
      console.log(`${language}/${area}/site-plan: ${planResult.count} assets, ${planResult.issues.length ? planResult.issues.join('; ') : 'no overlap or clipping'}`);
      if (area !== 'water-balance') {
        const expectedStreams = referencePlant.streams.filter((stream) => areaAssetIds[area].includes(stream.source) || areaAssetIds[area].includes(stream.target));
        const expectedBoundaryIds = expectedStreams.filter((stream) => areaAssetIds[area].includes(stream.source) !== areaAssetIds[area].includes(stream.target)).map((stream) => stream.id);
        const routeToggle = page.getByRole('button', { name: /Reference streams|Corrientes de referencia/ });
        if (await routeToggle.getAttribute('aria-pressed') !== 'true') errors.push(area + ': reference connections should start visible');
        await routeToggle.click();
        if (await routeToggle.getAttribute('aria-pressed') !== 'false') errors.push(area + ': reference connections did not hide');
        await routeToggle.click();
        const routes = page.locator('.ob-area-stream-network');
        const routeResult = await routes.evaluate((root) => {
          const groups = [...root.querySelectorAll('.ob-area-stream-route[data-stream-id]')];
          const ids = groups.map((group) => group.getAttribute('data-stream-id'));
          const nodes = [...document.querySelectorAll('.ob-site-plan .ob-plan-asset-dot.core')].map((node) => ({ id: node.getAttribute('aria-label')?.split(' ')[0] ?? '', box: node.getBoundingClientRect() }));
          const collisions = [];
          for (const group of groups) {
            const path = group.querySelector('.ob-area-stream-core');
            if (!path) { collisions.push(`${group.getAttribute('data-stream-id')} has no visible route`); continue; }
            const source = group.getAttribute('data-source-asset'), target = group.getAttribute('data-target-asset');
            const matrix = path.getScreenCTM();
            if (!matrix) { collisions.push(`${group.getAttribute('data-stream-id')} has no route transform`); continue; }
            for (let sample = 1; sample < 40; sample++) {
              const point = path.getPointAtLength(path.getTotalLength() * sample / 40);
              const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix);
              for (const node of nodes) if (node.id !== source && node.id !== target && screen.x > node.box.left - 2 && screen.x < node.box.right + 2 && screen.y > node.box.top - 2 && screen.y < node.box.bottom + 2) collisions.push(`${group.getAttribute('data-stream-id')} crosses unrelated equipment ${node.id}`);
            }
          }
          return {
            ids,
            unrouted: Number(root.getAttribute('data-area-unrouted-count')),
            boundaryIds: [...document.querySelectorAll('.ob-site-boundary-ports [data-stream-id]')].map((port) => port.getAttribute('data-stream-id')),
            missingArrowHeads: groups.filter((group) => !group.querySelector('.ob-area-stream-arrow')).map((group) => ({ id: group.getAttribute('data-stream-id'), points: group.getAttribute('data-point-count'), arrow: group.getAttribute('data-arrow-head'), path: group.querySelector('.ob-area-stream-core')?.getAttribute('d') })),
            collisions: [...new Set(collisions)],
          };
        });
        const expectedRouteIds = expectedStreams.map(({ id }) => id).sort();
        if (routeResult.unrouted !== 0 || routeResult.ids.length !== expectedRouteIds.length || routeResult.ids.sort().some((id, index) => id !== expectedRouteIds[index]) || routeResult.boundaryIds.length !== expectedBoundaryIds.length || routeResult.boundaryIds.sort().some((id, index) => id !== expectedBoundaryIds.sort()[index]) || routeResult.missingArrowHeads.length || routeResult.collisions.length) {
          errors.push(`${language}/${area}/site-plan: graph route mismatch, collision or missing directional boundary (${JSON.stringify(routeResult)})`);
        }
        const firstRoute = page.locator(`.ob-area-stream-route[data-stream-id="${expectedStreams[0]?.id}"]`);
        const expectedSelectedAsset = await firstRoute.getAttribute('data-source-asset') || await firstRoute.getAttribute('data-target-asset');
        await firstRoute.press('Enter');
        await page.locator(`.ob-asset-inspector[data-asset-inspector="${expectedSelectedAsset}"]`).first().waitFor({state:'visible'});
        const activeRouteId = await page.locator('.ob-area-stream-route[aria-pressed="true"]').getAttribute('data-stream-id');
        const routeInspectorId = await page.locator('.ob-asset-inspector').first().getAttribute('data-asset-inspector').catch(() => null);
        if (activeRouteId !== expectedStreams[0]?.id || routeInspectorId !== expectedSelectedAsset) errors.push(`${language}/${area}/site-plan: keyboard route selection did not highlight the stream and open a connected asset (${activeRouteId}, ${routeInspectorId})`);
        const ledger = page.locator(`[data-area-flow-ledger="${area}"]`);
        await ledger.waitFor({ state: 'visible', timeout: 10000 }).catch(() => errors.push(`${language}/${area}/site-plan: area flow ledger is missing`));
        const ledgerResult = await ledger.evaluate((root) => {
          const plan = document.querySelector('.ob-site-plan');
          const region = plan?.closest('.ob-diagram-scroll');
          const table = root.querySelector('.ob-site-flow-table');
          const rows = [...root.querySelectorAll('.ob-site-flow-table tbody tr[data-stream-id]')];
          const tableScroll = root.querySelector('.ob-site-flow-table-scroll');
          return {
            table: !!table,
            count: rows.length,
            ids: rows.map((row) => row.getAttribute('data-stream-id')),
            provenance: rows.every((row) => /not plant telemetry|no es telemetría/i.test(row.querySelector('.ob-site-flow-evidence')?.textContent ?? '')),
            endpoints: rows.every((row) => row.querySelectorAll('button[data-asset-id]').length === 2),
            belowPlan: !!plan && !!region && root.getBoundingClientRect().top >= region.getBoundingClientRect().bottom - 1,
            width: root.getBoundingClientRect().width,
            scrollWidth: root.scrollWidth,
            mobileTableScroll: innerWidth > 900 || !!tableScroll && getComputedStyle(tableScroll).overflowX === 'auto' && tableScroll.scrollWidth > tableScroll.clientWidth,
          };
        });
        const expectedIds = new Set(expectedStreams.map(({ id }) => id));
        if (!ledgerResult.table || ledgerResult.count !== expectedIds.size || ledgerResult.ids.some((id) => !expectedIds.has(id)) || !ledgerResult.provenance || !ledgerResult.endpoints || !ledgerResult.belowPlan || !ledgerResult.mobileTableScroll || ledgerResult.scrollWidth > ledgerResult.width + 1) {
          errors.push(`${language}/${area}/site-plan: stream detail does not match the canonical graph or is obscured (${JSON.stringify(ledgerResult)})`);
        }
        const endpoints = await ledger.locator('.ob-site-flow-asset').all();
        let endpoint;
        for (const candidate of endpoints) {
          const id = await candidate.getAttribute('data-asset-id');
          if (areaAssetIds[area].includes(id)) { endpoint = candidate; break; }
        }
        if (!endpoint) throw new Error(`${language}/${area}: no selectable in-area stream endpoint`);
        const selectedId = await endpoint.getAttribute('data-asset-id');
        await endpoint.click();
        await page.locator(`.ob-asset-inspector[data-asset-inspector="${selectedId}"]`).first().waitFor({state:'visible'});
        const selected = await page.locator('.ob-site-plan .ob-plan-asset-dot[aria-pressed="true"]').count();
        const inspectorId = await page.locator('.ob-asset-inspector').first().getAttribute('data-asset-inspector').catch(() => null);
        if (!selected || inspectorId !== selectedId) errors.push(`${language}/${area}/site-plan: stream endpoint selection did not update its equipment inspector (${selectedId}, ${inspectorId})`);
        console.log(`${language}/${area}/site-plan: ${ledgerResult.count} graph-matched streams with selectable endpoints and provenance`);
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/app?area=water-balance&asset=MWT&view=schematic`, { waitUntil: 'networkidle' });
  const waterScroll = page.locator('.ob-water-balance>.ob-diagram-scroll');
  await waterScroll.waitFor({ state: 'visible', timeout: 15000 });
  const scrollBounds = await waterScroll.evaluate((region) => ({
    clientHeight: region.clientHeight,
    scrollHeight: region.scrollHeight,
    overflowY: getComputedStyle(region).overflowY,
    tabIndex: region.tabIndex,
  }));
  if (scrollBounds.scrollHeight <= scrollBounds.clientHeight || scrollBounds.overflowY !== 'auto' || scrollBounds.tabIndex < 0) {
    errors.push(`water-balance/desktop: lower schematic is not vertically reachable in its focused scroll region (${JSON.stringify(scrollBounds)})`);
  } else {
    const box = await waterScroll.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(100);
    const wheelTop = await waterScroll.evaluate((region) => region.scrollTop);
    if (wheelTop <= 0) errors.push('water-balance/desktop: scrolling over the diagram did not reveal its lower area');
  }
  console.log(`water-balance/desktop-scroll: ${scrollBounds.scrollHeight > scrollBounds.clientHeight ? 'lower schematic reached by wheel inside the diagram' : 'FAILED'}`);
  await page.close();
  await browser.close();
  browser = await launchAcceptanceBrowser();
  for (const language of ['EN', 'ES']) {
    const selectionPage = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    await selectionPage.goto(`${baseUrl}/app?view=overview`, { waitUntil: 'domcontentloaded' });
    const languageButton = selectionPage.locator('button[aria-label="Switch language"]');
    await languageButton.waitFor({ state: 'visible', timeout: 15000 });
    if ((await languageButton.innerText()).trim().toUpperCase() !== language) await languageButton.click();
    await selectionPage.locator('button[data-tab="plant-layout"]').waitFor({ state: 'visible', timeout: 15000 });

    await selectionPage.locator('button[data-tab="plant-layout"]').click();
    await selectionPage.locator('.caos-wb-rail').getByRole('tabpanel', { name: /^Areas$|^Áreas$/ }).getByRole('button', { name: /2D site plan|Plano 2D/ }).click();
    const waterPlanArea = selectionPage.locator('.ob-spatial-area-nav .ob-plan-area[data-area-id="water-balance"]');
    const waterPlanSummary = await waterPlanArea.textContent() ?? '';
    const hasWaterAssets = language === 'ES' ? /22\s+equipos/.test(waterPlanSummary) : /22\s+assets/.test(waterPlanSummary);
    if (!hasWaterAssets) errors.push(`${language}/global-site-plan/water-balance: water-linked asset count is missing or zero`);
    console.log(`${language}/global-site-plan/water-balance: ${hasWaterAssets ? 'water-linked assets are represented' : 'FAILED'}`);
    await selectionPage.locator('.caos-wb-rail').getByRole('tabpanel', { name: /^Areas$|^Áreas$/ }).getByRole('button', { name: /Global overview|Vista global/ }).click();

    const overviewArea = selectionPage.locator('.ob-global-process-area[data-area-id="crushing-stockpiling"]');
    await overviewArea.hover();
    const overviewPreview = selectionPage.locator('.ob-area-preview[data-preview-area="crushing-stockpiling"]');
    await overviewPreview.waitFor({ state: 'visible', timeout: 5000 }).catch(() => errors.push(`${language}/overview-hover/crushing-stockpiling: area preview did not appear`));
    const overviewPreviewText = await overviewPreview.innerText().catch(() => '');
    if (!overviewPreviewText.includes('ROM') || !overviewPreviewText.includes(language === 'ES' ? 'REPRODUCCIÓN DE REFERENCIA' : 'REFERENCE REPLAY')) errors.push(`${language}/overview-hover/crushing-stockpiling: preview is missing circuit or evidence context`);
    console.log(`${language}/overview-hover/crushing-stockpiling: ${overviewPreviewText.includes('ROM') ? 'shows circuit and evidence context' : 'FAILED'}`);
    await overviewArea.focus();
    await selectionPage.locator('.ob-area-preview[data-preview-area="crushing-stockpiling"]').waitFor({ state: 'visible', timeout: 5000 }).catch(() => errors.push(`${language}/overview-focus/crushing-stockpiling: keyboard preview did not appear`));

    await selectionPage.goto(`${baseUrl}/app?view=overview&asset=ROM&area=crushing-stockpiling`, { waitUntil: 'domcontentloaded' });
    await selectionPage.locator('.ob-atlas-view[data-scope="crushing-stockpiling"] .ob-area-overview-grid').waitFor({ state: 'visible', timeout: 15000 });
    const deepLinkDetail = await selectionPage.locator('.ob-atlas-view[data-scope="crushing-stockpiling"] .ob-area-asset-grid button').count() === 5;
    if (!deepLinkDetail) errors.push(`${language}/deep-link/crushing-stockpiling: area overview did not render its own assets and boundaries`);
    console.log(`${language}/deep-link/crushing-stockpiling: ${deepLinkDetail ? 'renders its own area overview' : 'FAILED'}`);
    const assetCard = selectionPage.locator('.ob-area-asset-grid button').first();
    const hoveredAssetId = (await assetCard.innerText()).match(/[A-Z0-9]+/)?.[0];
    await assetCard.hover();
    const hoverInspector = selectionPage.locator('.ob-case-rail-section .ob-asset-inspector');
    await hoverInspector.waitFor({ state: 'visible', timeout: 5000 });
    const hoverAssetMatches = await hoverInspector.getAttribute('data-asset-inspector') === hoveredAssetId;
    const inspectorHasEvidence = await hoverInspector.getByText(/Process connections|Conexiones de proceso/).count() > 0
      && await hoverInspector.getByText(/Bound variables|Variables vinculadas/).count() > 0;
    if (!hoverAssetMatches || !inspectorHasEvidence) errors.push(`${language}/asset-hover: inspector did not follow the hovered equipment or show its evidence sections`);
    console.log(`${language}/asset-hover: ${hoverAssetMatches && inspectorHasEvidence ? 'shows equipment-specific inspector' : 'FAILED'}`);
    await selectionPage.goto(`${baseUrl}/app?area=mine-extraction&asset=PIT`, { waitUntil: 'domcontentloaded' });
    await selectionPage.locator('.ob-atlas-view[data-scope="mine-extraction"] .ob-area-overview-grid').waitFor({ state: 'visible', timeout: 15000 });
    const mineDeepLink = await selectionPage.locator('.ob-atlas-view[data-scope="mine-extraction"] .ob-area-asset-grid button').count() === 3;
    if (!mineDeepLink) errors.push(`${language}/deep-link/mine-extraction: asset URL did not open its own area overview`);
    await selectionPage.locator('button[data-tab="process"]').click();
    await selectionPage.getByTestId('area-schematic-mine-extraction').waitFor({ state: 'visible', timeout: 15000 });
    const focusButton = selectionPage.getByRole('button', { name: /Open this case in focus mode|Abrir este caso en modo enfoque/ });
    await focusButton.click();
    await selectionPage.waitForURL(/focus=1/);
    const focusLayout = await selectionPage.locator('[data-focus-shell]').evaluate((root) => {
      const stage = root.querySelector('.caos-focus-stage')?.getBoundingClientRect();
      const diagram = root.querySelector('.ob-process-schematic')?.getBoundingClientRect();
      const controlsDisclosure = [...root.querySelectorAll('button')].some((button) => /^(Controls|Controles)$/.test(button.textContent?.trim() ?? ''));
      return { stageWidth: stage?.width ?? 0, diagramWidth: diagram?.width ?? 0, inspector: !!root.querySelector('.ob-focus-inspector'), railCount: root.querySelectorAll('.caos-focus-rail').length, controlsDisclosure };
    });
    if (!(focusLayout.diagramWidth > focusLayout.stageWidth * 0.8) || !focusLayout.inspector || focusLayout.railCount !== 1 || !focusLayout.controlsDisclosure) errors.push(`${language}/focus: visualization does not use the clean full-width stage (${JSON.stringify(focusLayout)})`);
    console.log(`${language}/focus: diagram fills stage and duplicate rails are absent`);
    await selectionPage.locator('[data-focus-exit]').click();
    await selectionPage.locator('[data-focus-shell]').waitFor({ state: 'detached', timeout: 5000 });

    await selectionPage.goto(`${baseUrl}/app?view=overview`, { waitUntil: 'domcontentloaded' });
    await selectionPage.locator('button[data-tab="plant-layout"]').waitFor({ state: 'visible', timeout: 15000 });

    await selectionPage.locator('.ob-global-process-area[data-area-id="crushing-stockpiling"]').click();
    await selectionPage.waitForURL(/area=crushing-stockpiling.*view=schematic|view=schematic.*area=crushing-stockpiling/);
    await selectionPage.getByTestId('area-schematic-crushing-stockpiling').waitFor({state:'visible'});
    const overviewDrillDown = await selectionPage.getByTestId('area-schematic-crushing-stockpiling').count() > 0;
    if (!overviewDrillDown) errors.push(`${language}/overview/crushing-stockpiling: global area selection did not open its detailed process diagram`);
    console.log(`${language}/overview-selection/crushing-stockpiling: ${overviewDrillDown ? 'opens its own area diagram' : 'FAILED'}`);

    await selectionPage.locator('select').first().selectOption('global');
    await selectionPage.locator('button[data-tab="plant-layout"]').click();
    await selectionPage.getByRole('button', { name: /2D site plan|Plano 2D/ }).click();
    const planArea = selectionPage.locator('.ob-spatial-area-nav .ob-plan-area').nth(1);
    await planArea.hover();
    const planPreview = selectionPage.locator('.ob-area-preview[data-preview-area="crushing-stockpiling"]');
    await planPreview.waitFor({ state: 'visible', timeout: 5000 }).catch(() => errors.push(`${language}/site-plan-hover/crushing-stockpiling: area preview did not appear`));
    for (const area of areas) {
      await selectionPage.locator('.ob-spatial-area-nav .ob-plan-area').nth(areas.indexOf(area)).click();
      await selectionPage.waitForURL(new RegExp(`area=${area}.*view=site-plan|view=site-plan.*area=${area}`));
      if (area === 'water-balance') {
        await selectionPage.getByRole('button', { name: /Plant context|Contexto de planta/ }).click();
        await selectionPage.locator('[data-water-plan-mode="context"]').waitFor();
      }
      await selectionPage.locator(`.ob-atlas-view[data-scope="${area}"] .ob-plan-asset-dot.core`).first().waitFor({state:'visible'});
      const scopedPlanCount = await selectionPage.locator('.ob-plan-asset-dot.core').count();
      const expectedPlanCount = expectedPlanAssets[area];
      if (scopedPlanCount !== expectedPlanCount) errors.push(`${language}/${area}: detailed site plan contains ${scopedPlanCount} core assets; expected ${expectedPlanCount}`);
      await selectionPage.locator('button[data-tab="process"]').click();
      await selectionPage.locator(area === 'water-balance' ? '.ob-water-schematic' : '.ob-process-schematic').waitFor({state:'visible'});
      const detailExists = area === 'water-balance'
        ? await selectionPage.locator('.ob-water-schematic').count() > 0
        : await selectionPage.getByTestId(`area-schematic-${area}`).count() > 0;
      if (!detailExists) errors.push(`${language}/${area}: selecting the 2D area did not open its detailed schematic`);
      console.log(`${language}/selection/${area}: ${detailExists ? 'opens its own detailed view' : 'FAILED'}`);
      await selectionPage.locator('select').first().selectOption('global');
      await selectionPage.locator('button[data-tab="plant-layout"]').click();
      await selectionPage.getByRole('button', { name: /2D site plan|Plano 2D/ }).click();
    }
    await selectionPage.close();
    await browser.close();
    browser = await launchAcceptanceBrowser();
  }
  for (const language of ['EN', 'ES']) {
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(`${baseUrl}/app?view=diagram`, { waitUntil: 'networkidle' });
    const languageButton = mobile.locator('button[aria-label="Switch language"]');
    if ((await languageButton.innerText()).trim().toUpperCase() !== language) await languageButton.click();
    for (const area of areas) {
      await mobile.goto(`${baseUrl}/app?area=${area}&view=schematic`, { waitUntil: 'networkidle' });
      const result = await mobile.evaluate(() => {
        const svg = document.querySelector('.ob-process-schematic, .ob-water-schematic');
        const region = svg?.closest('.ob-diagram-scroll');
        const hint = region?.previousElementSibling;
        return {
          viewport: innerWidth,
          pageWidth: document.documentElement.scrollWidth,
          svgWidth: svg ? svg.getBoundingClientRect().width : 0,
          regionWidth: region?.clientWidth ?? 0,
          regionScrollWidth: region?.scrollWidth ?? 0,
          regionHeight: region?.clientHeight ?? 0,
          regionScrollHeight: region?.scrollHeight ?? 0,
          overflowX: region ? getComputedStyle(region).overflowX : 'missing',
          hintVisible: !!hint && getComputedStyle(hint).display !== 'none',
        };
      });
      const valid = result.viewport === result.pageWidth && result.svgWidth >= 1000
        && result.regionWidth <= 390 && result.regionScrollWidth > result.regionWidth
        && result.regionScrollHeight <= result.regionHeight + 1 && result.overflowX === 'auto' && result.hintVisible;
      if (!valid) errors.push(`${language}/${area}/phone: diagram canvas is clipped, unreadable, or overflows the page (${JSON.stringify(result)})`);
      console.log(`${language}/phone/${area}: ${valid ? 'readable scroll region, no page overflow' : 'FAILED'}`);
    }
    await mobile.close();
    await browser.close();
    browser = await launchAcceptanceBrowser();
  }
  for (const focus of [false, true]) {
    for (const width of [1440, 390]) {
      const height = width === 390 ? 844 : 900;
      const flowPage = await browser.newPage({ viewport: { width, height } });
      await flowPage.goto(`${baseUrl}/app?area=leach-sx-ew&asset=HEP&view=site-plan${focus ? '&focus=1' : ''}`, { waitUntil: 'networkidle' });
      const ledger = flowPage.locator('[data-area-flow-ledger="leach-sx-ew"]');
      await ledger.waitFor({ state: 'visible', timeout: 15000 });
      const result = await ledger.evaluate(async (element, { width, focus }) => {
        const root = width <= 900
          ? focus ? element.closest('.ob-focus-workspace') : document.scrollingElement
          : element.closest('.ob-view-surface');
        if (!root) return { missingRoot: true };
        const rootBounds = () => width <= 900 && !focus
          ? { top: 0, bottom: innerHeight }
          : root.getBoundingClientRect();
        const checkCard = async (card) => {
          card.scrollIntoView({ block: 'nearest' });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const r = rootBounds(), c = card.getBoundingClientRect();
          return c.top >= r.top - 1 && c.bottom <= r.bottom + 1;
        };
        const cards = [...element.querySelectorAll('[data-stream-id]')];
        const firstReachable = await checkCard(cards[0]);
        const lastReachable = await checkCard(cards.at(-1));
        return {
          missingRoot: false,
          scrollTop: root.scrollTop,
          firstReachable,
          lastReachable,
          pageWidth: document.documentElement.scrollWidth,
          viewportWidth: innerWidth,
        };
      }, { width, focus });
      const reachable = !result.missingRoot && result.firstReachable && result.lastReachable
        && result.scrollTop > 0 && result.pageWidth === result.viewportWidth;
      if (!reachable) errors.push(`${focus ? 'focus/' : ''}${width}px/site-plan-flow: ledger is not reachable in its scroll surface (${JSON.stringify(result)})`);
      console.log(`${focus ? 'focus/' : ''}${width}px/site-plan-flow: ${reachable ? 'full area stream ledger reachable without page-width overflow' : `FAILED ${JSON.stringify(result)}`}`);
      await flowPage.close();
    }
  }
  const spatial = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  const sceneRuntimeErrors = [];
  spatial.on('console', (message) => { if (message.type() === 'error') sceneRuntimeErrors.push(message.text()); });
  spatial.on('pageerror', (error) => sceneRuntimeErrors.push(error.message));
  for (const area of areas) {
    await spatial.goto(`${baseUrl}/app?view=3d&area=${area}`, { waitUntil: 'domcontentloaded' });
    const scene = spatial.locator('.ob-scene-wrap');
    await scene.waitFor({ state: 'visible', timeout: 20000 });
    const result = {
      scope: await scene.getAttribute('data-scope'),
      assets: Number(await scene.getAttribute('data-visible-assets')),
      expected: expectedPlanAssets[area],
      canvas: await spatial.locator('.ob-scene canvas').count(),
    };
    if (result.scope !== area || result.assets !== result.expected || !result.canvas) {
      errors.push(`${area}/3D: scene scope or visible asset set is wrong (${JSON.stringify(result)})`);
    }
    console.log(`EN/3D/${area}: ${result.scope === area && result.assets === result.expected && result.canvas ? `${result.assets} scoped assets` : 'FAILED'}`);
  }
  await spatial.goto(`${baseUrl}/app?view=3d&area=crushing-stockpiling&asset=ROM`, { waitUntil: 'domcontentloaded' });
  const crushScene = spatial.locator('.ob-scene-wrap');
  await crushScene.waitFor({ state: 'visible', timeout: 20000 });
  const canvas = spatial.locator('.ob-scene canvas');
  const canvasBounds = await canvas.boundingBox();
  if (canvasBounds) await spatial.mouse.move(canvasBounds.x + canvasBounds.width * .42, canvasBounds.y + canvasBounds.height * .42);
  await spatial.waitForFunction(() => document.querySelector('.ob-scene-wrap')?.getAttribute('data-hovered-asset') === 'ROM', null, { timeout: 5000 }).catch(() => errors.push('crushing-stockpiling/3D: hovering a rendered asset does not update the hovered asset'));
  const inspector = spatial.locator('.ob-asset-inspector');
  await inspector.waitFor({ state: 'visible', timeout: 5000 }).catch(() => errors.push('crushing-stockpiling/3D: docked asset inspector is not visible'));
  if (await inspector.count() && !(await inspector.innerText()).includes('Run-of-mine stockpile')) errors.push('crushing-stockpiling/3D: hover does not update the docked inspector');
  if (await spatial.locator('.ob-scene-hovercard').count()) errors.push('crushing-stockpiling/3D: a floating card overlays the scene canvas');
  if (sceneRuntimeErrors.length) errors.push(`3D hover produced runtime errors: ${sceneRuntimeErrors.join('; ')}`);
  await spatial.close();
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(`\nDiagram geometry failures (${errors.length}):\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log('\nAll area diagrams passed geometry, bilingual navigation, mobile layout and 3D scope/hover checks.');
}
