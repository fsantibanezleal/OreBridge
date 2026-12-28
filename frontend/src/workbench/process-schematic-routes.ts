type Point = { x: number; y: number };
type Edge = { id: string; source: string; target: string };

/** Separate the opposing flotation recycle streams at the equipment ports. */
export function flotationInternalRoute(edge: Edge, positions: Map<string, Point>) {
  const cleaner = positions.get('FL2'), regrind = positions.get('RGM');
  if (!cleaner || !regrind) return null;
  const x = cleaner.x + 44, rx = regrind.x + 44;
  if (edge.source === 'FL2' && edge.target === 'RGM') {
    return {path: `M${x} ${cleaner.y-14} H${x+136} V${regrind.y-14} H${rx}`,
      label: {x:x+66,y:(cleaner.y+regrind.y)/2-28},
      ports: [{x,y:cleaner.y-14},{x:rx,y:regrind.y-14}]};
  }
  if (edge.source === 'RGM' && edge.target === 'FL2') {
    return {path: `M${rx} ${regrind.y+14} H${x+216} V${cleaner.y+14} H${x}`,
      label: {x:x+270,y:(cleaner.y+regrind.y)/2+38},
      ports: [{x:rx,y:regrind.y+14},{x,y:cleaner.y+14}]};
  }
  return null;
}

/** Give the two cleaner boundary streams separate ports and routes. */
export function flotationCleanerBoundary(edge: Edge, cleaner: Point, port: Point) {
  const x = cleaner.x+44;
  if (edge.source !== 'FL2') return null;
  if (edge.target === 'CTH') return {path:`M${x} ${cleaner.y} H${port.x-90} V${port.y} H${port.x}`,port:{x,y:cleaner.y}};
  if (edge.target === 'TTH') return {path:`M${x} ${cleaner.y+28} H${port.x-60} V${port.y} H${port.x}`,port:{x,y:cleaner.y+28}};
  return null;
}

export function materialStroke(material: string) {
  if (['water','solution','electrolyte'].includes(material)) return '#238eae';
  if (['tailings','leach_residue'].includes(material)) return '#967257';
  if (['concentrate','copper'].includes(material)) return '#b17c29';
  if (material === 'acid' || material === 'organic') return '#bc6956';
  return '#a8814e';
}

/** Spread boundary connections over the equipment side, preserving their stream order. */
export function boundaryPortOffsets(edges: Edge[], core: Set<string>, internal: Edge[]) {
  const groups = new Map<string, Edge[]>();
  for (const edge of edges) {
    const incoming = core.has(edge.target);
    const key = `${incoming ? edge.target : edge.source}:${incoming ? 'in' : 'out'}`;
    groups.set(key,[...(groups.get(key) ?? []),edge]);
  }
  const offsets = new Map<string,number>();
  for (const [key, group] of groups) {
    const [asset, direction] = key.split(':');
    const shared = internal.some(edge => direction === 'in' ? edge.target === asset : edge.source === asset);
    const ordered = [...group].sort((a,b) => a.id.localeCompare(b.id));
    const spacing = ordered.length > 1 ? Math.min(22,44/(ordered.length-1)) : 0;
    const centre = shared ? (direction === 'in' ? -12 : 12) : 0;
    ordered.forEach((edge,i) => offsets.set(edge.id, centre+(i-(ordered.length-1)/2)*spacing));
  }
  return offsets;
}

/** Keep the leach return and extraction loops on separate lanes and ports. */
export function leachRecycleRoute(edge: Edge, positions: Map<string,Point>) {
  const a=positions.get(edge.source), b=positions.get(edge.target);
  if (!a || !b) return null;
  const lanes: Record<string,{start:number; end:number; y:number}> = {
    'EW1:SX2': {start:18,end:18,y:560},
    'SX2:SX1': {start:-18,end:-18,y:540},
    'RAF:HEP': {start:24,end:24,y:580},
    'RAF:LCH': {start:-24,end:-24,y:560},
  };
  const lane=lanes[`${edge.source}:${edge.target}`];
  if (!lane) return null;
  return {path:`M${a.x+lane.start} ${a.y+68} V${lane.y} H${b.x+lane.end} V${b.y+68}`,
    label:{x:(a.x+b.x)/2,y:lane.y-17}};
}

export function toggleStreamSelection(current: string|null, next: string) {
  return current === next ? null : next;
}
