// The global plant workspace is the product entry; documentation remains reachable from the shared header.
import { APP_ROUTE, STANDARD_ROUTES } from '@fasl-work/caos-app-shell';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');

describe('the mineral plant workspace entry', () => {
  it('the routes are the standard ones, with the App first at /app', () => {
    expect(APP_ROUTE).toBe('/app');
    expect(STANDARD_ROUTES.map((r) => r.path)).toEqual(['/app', '/introduction', '/methodology', '/implementation', '/experiments', '/benchmark']);
  });

  it('the example header lists the six routes in the decided order, the App leftmost', () => {
    const order = ['/app', '/introduction', '/methodology', '/implementation', '/experiments', '/benchmark'];
    expect(STANDARD_ROUTES.map((route) => route.path)).toEqual(order);
    expect(source).toContain('routes: STANDARD_ROUTES');
  });

  it('the Introduction remains available as product documentation', () => {
    expect(source).toContain("const Introduction = lazy(() => import('./pages/Introduction')");
    expect(source).toContain('<Route path="/introduction" element={<Introduction />} />');
    expect(source).toContain('<Suspense fallback=');
    const introduction = readFileSync(new URL('./pages/Introduction.tsx', import.meta.url), 'utf8');
    expect(introduction).toContain('ExecutiveView data={data}');
  });

  it('the App route renders the integrated global plant workspace', () => {
    expect(source).toContain("const Workbench = lazy(() => import('./workbench/Workbench')");
    expect(source).toContain('<Route path="/app" element={<Workbench />} />');
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain('<PlantOverviewView s={s} onPreviewArea={setOverviewPreviewArea}/>');
    expect(workbench).toContain("en: 'Global overview'");
    expect(workbench).toContain('<CaseWorkbench');
  });

  it('the bare root lands on the Introduction and query-bearing root links reach the App', () => {
    expect(source).toContain('function RootLandingRedirect()');
    expect(source).toContain("const pathname = location.search || location.hash ? '/app' : '/introduction'");
    expect(source).toContain('<Route path="/" element={<RootLandingRedirect />} />');
    expect(source).toContain("pathname, search: location.search, hash: location.hash");
  });

  it('unknown paths land on the App while preserving query and hash state', () => {
    expect(source).toContain('function AppEntryRedirect()');
    expect(source).toContain("pathname: '/app', search: location.search, hash: location.hash");
    expect(source).toContain('<Route path="/app" element={<Workbench />} />');
    expect(source).toContain('<Route path="*" element={<AppEntryRedirect />} />');
  });

  it('declares the global explorer as a CaseWorkbench with area-aware Focus views', () => {
    const product = JSON.parse(readFileSync(new URL('../../product.json', import.meta.url), 'utf8'));
    expect(product.app).toBe('workbench');
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain('<CaseWorkbench');
    expect(workbench).toContain('groups={groups}');
    expect(workbench).toContain("railLayout: 'disclosure'");
    expect(workbench).toContain('stage: focusStage');
    expect(workbench).toContain('className="ob-focus-workspace"');
    expect(workbench).not.toContain('<SurfacePage');
    expect(workbench).toContain("const view=asView(search.get('view'))");
    expect(workbench).toContain("const requestedScope=asScope(search.get('area'))");
    expect(workbench).toContain("areas.some(a=>a.id===requestedScope)");
    expect(workbench).toContain("id: 'plant-layout'");
    expect(workbench).toContain("id: 'process'");
    expect(workbench).toContain('<AssetInspector s={s} assetId={hoveredAsset??selected}/>');
  });

  it('the app holds direct-link state for area, view, asset and replay time', () => {
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain("search.get('area')");
    expect(workbench).toContain("search.get('view')");
    expect(workbench).toContain("search.get('asset')");
    expect(workbench).toContain("search.get('step')");
  });

  it('adversarial: the plant workspace cannot collapse all areas into one diagram mode', () => {
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    const visuals = readFileSync(new URL('./workbench/AreaVisuals.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain("{ id: 'site-plan'");
    expect(workbench).toContain("{ id: 'schematic'");
    expect(workbench).toContain("{ id: '3d'");
    expect(workbench).toContain('buildAreaModel(graph.data,scope).coreAssets');
    expect(visuals).toContain('data-testid={`area-schematic-${s.scope}`}');
    expect(visuals).toContain('ob-water-schematic');
  });

  it('adversarial: opening an area preserves the selected site, schematic or 3D representation', () => {
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain('const chooseScope=(next:PlantScope,preferredAsset?:string)=>');
    expect(workbench).toContain('const nextView=scopeView(view,scope,next)');
    expect(workbench).not.toContain("if(next!=='global'&&view==='site-plan')chooseView('overview')");
    expect(workbench).toContain('const chooseView=(next:PlantView)=>');
  });

  it('adversarial: equipment hover and selection expose tag, stream and CAOS evidence detail', () => {
    const workbench = readFileSync(new URL('./workbench/Workbench.tsx', import.meta.url), 'utf8');
    const inspector = readFileSync(new URL('./workbench/AssetInspector.tsx', import.meta.url), 'utf8');
    const visuals = readFileSync(new URL('./workbench/AreaVisuals.tsx', import.meta.url), 'utf8');
    expect(workbench).toContain('hoveredAsset??selected');
    expect(inspector).toContain('Bound variables');
    expect(inspector).toContain('Process connections');
    expect(inspector).toContain('Linked CAOS evidence');
    expect(visuals).toContain('onMouseEnter={() => s.onHoverAsset(asset.id)}');
  });

  it('adversarial: an unavailable trend leads with usable area channels and boundaries, not a repeated schematic', () => {
    const views = readFileSync(new URL('./workbench/views.tsx', import.meta.url), 'utf8');
    const fallback = views.slice(views.indexOf('function ReplayTrends'), views.indexOf('export function EvidenceView'));
    expect(fallback).toContain('Available area channels');
    expect(fallback).toContain('Process context');
    expect(fallback).toContain('areaChannels.length?');
    expect(fallback).not.toContain('<AreaSchematicDiagram s={s} model={model}/>');
  });

  it('the asset evidence inspector localizes external reference and deferred-engine limits by selected asset', () => {
    const views = readFileSync(new URL('./workbench/views.tsx', import.meta.url), 'utf8');
    expect(views).toContain("(s.engines.deferred??[]).filter(r=>r.asset_id===s.selected)");
    expect(views).toContain('Deferred engine integrations');
    expect(views).toContain('Integraciones de motor aplazadas');
    expect(views).toContain("lang==='es'&&m.label_es");
    expect(views).toContain("lang==='es'&&r.provenance_es");
    expect(views).toContain("lang==='es'&&r.reason_es");
  });

  it('the App remains the leftmost shell route', () => {
    expect(STANDARD_ROUTES[0].path).toBe(APP_ROUTE);
    expect(STANDARD_ROUTES.map((r) => r.path)).toEqual(['/app', '/introduction', '/methodology', '/implementation', '/experiments', '/benchmark']);
  });

});
