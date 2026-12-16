import type { Asset } from '../lib/contract.types';

/** Top-down reference footprints. Dimensions are normalized to the allocated pad. */
export function SpatialEquipment({ asset, width, height }: { asset: Asset; width: number; height: number }) {
  const kind = asset.kind;
  const tank = ['tank', 'pond', 'thickener', 'tailings'].includes(kind);
  const mill = kind === 'mill' || kind === 'motor';
  const cells = ['flotation', 'sx', 'electrowin'].includes(kind);
  const heap = ['heap', 'stockpile', 'pit', 'leach'].includes(kind);
  const metal = 'var(--ob-spatial-metal, #8299a3)';
  const dark = 'var(--ob-spatial-dark, #465b65)';
  const light = 'var(--ob-spatial-light, #b9c7cc)';
  const liquid = 'var(--ob-spatial-liquid, #80a9b0)';
  return <svg x={-width/2} y={-height/2} width={width} height={height}
    viewBox="0 0 120 80" preserveAspectRatio="none" aria-hidden="true" className="ob-spatial-equipment">
    <rect x="3" y="3" width="114" height="74" rx="3" fill="#a9b5b8" fillOpacity=".32" stroke={dark} strokeWidth="1"/>
    {tank ? <>
      <ellipse cx="60" cy="40" rx="43" ry="30" fill={metal} stroke={dark} strokeWidth="2"/>
      <ellipse cx="60" cy="40" rx="36" ry="24" fill={liquid} stroke={dark} strokeWidth="1.5"/>
      {[0, 60, 120].map(a => <path key={a} d="M24 40H96" transform={`rotate(${a} 60 40)`} stroke={dark} strokeWidth="1.2"/>)}
      <path d="M17 40H103" stroke={light} strokeWidth="5"/><circle cx="60" cy="40" r="6" fill={dark}/>
    </> : cells ? <>
      <rect x="12" y="13" width="96" height="54" rx="2" fill={metal} stroke={dark} strokeWidth="2"/>
      {[0, 1, 2, 3].map(i => <g key={i}>
        <rect x={16+i*23} y="18" width="20" height="44" rx="2" fill={liquid} stroke={dark}/>
        <circle cx={26+i*23} cy="40" r="6" fill={light} stroke={dark}/>
        <path d={`M${20+i*23} 40h12m-6-6v12`} stroke={dark} strokeWidth="1.4"/>
      </g>)}
      <path d="M13 10H108M13 70H108" stroke={dark} strokeWidth="2"/>
    </> : mill ? <>
      <rect x="14" y="22" width="75" height="36" rx="10" fill={metal} stroke={dark} strokeWidth="2"/>
      {[22, 31, 40, 49, 58, 67, 76].map(x => <path key={x} d={`M${x} 24v32`} stroke={light} strokeWidth="2"/>)}
      <rect x="89" y="28" width="19" height="24" rx="2" fill={dark}/>
      <path d="M17 18H84M17 62H84" stroke={dark} strokeWidth="2"/>
    </> : heap ? <>
      {[0, 1, 2, 3, 4].map(i => <ellipse key={i} cx="60" cy="40" rx={47-i*8} ry={29-i*5}
        fill={['#b7a790','#ae997e','#a88e70','#9b8062','#8c7258'][i]} stroke="#76614d" strokeWidth="1"/>)}
    </> : kind === 'conveyor' ? <>
      <rect x="7" y="27" width="106" height="26" rx="8" fill={dark}/>
      <rect x="12" y="31" width="96" height="18" rx="5" fill={metal}/>
      {Array.from({length: 12}, (_, i) => <path key={i} d={`M${17+i*8} 32v16`} stroke={light}/>)}
    </> : ['crusher', 'screen', 'bin'].includes(kind) ? <>
      <rect x="22" y="12" width="76" height="56" fill={metal} stroke={dark} strokeWidth="2"/>
      <path d="M28 18H92L76 34H44ZM28 62H92L76 46H44Z" fill={light} stroke={dark}/>
      <rect x="44" y="34" width="32" height="12" fill={dark}/>
    </> : <>
      <rect x="20" y="21" width="80" height="38" rx="4" fill={metal} stroke={dark} strokeWidth="2"/>
      <circle cx="43" cy="40" r="13" fill={light} stroke={dark}/>
      {[60, 68, 76, 84, 92].map(x => <path key={x} d={`M${x} 26v28`} stroke={dark}/>)}
    </>}
  </svg>;
}
