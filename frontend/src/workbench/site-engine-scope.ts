import type { Plant } from '../lib/contract.types';
import type { SiteBinding } from '../engine/site-engine-bindings';
import { buildAreaModel, type PlantScope } from './areas';

export function siteBindingsInScope(plant:Plant,scope:PlantScope,bindings:SiteBinding[]):SiteBinding[] {
  const ids=new Set(buildAreaModel(plant,scope).coreAssets.map(a=>a.id));
  return bindings.filter(b=>ids.has(b.asset_id));
}
