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
