import type { Asset } from '../lib/contract.types';

const steel = '#8299a3', dark = '#465b65', light = '#b9c7cc', water = '#80a9b0';
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function Vessel({ bridge = false }: { bridge?: boolean }) {
  return <>
    <ellipse cx="60" cy="40" rx="45" ry="31" fill={steel} stroke={dark} strokeWidth="2"/>
    <ellipse cx="60" cy="40" rx="38" ry="25" fill={water} stroke={dark}/>
    {bridge ? <>
      <path d="M23 40H97M60 16V64" stroke={dark} strokeWidth="1" strokeDasharray="3 3"/>
      <path d="M15 37H105V43H15Z" fill={light} stroke={dark}/>
      <circle cx="60" cy="40" r="7" fill={dark}/>
    </> : <><ellipse cx="60" cy="40" rx="31" ry="19" fill={steel} stroke={dark}/>
      <path d="M31 40H89M60 22V58" stroke={dark}/><circle cx="60" cy="40" r="5" fill={dark}/></>}
  </>;
}

function Motor() {
  return <>
    <rect x="17" y="23" width="72" height="34" rx="9" fill={steel} stroke={dark} strokeWidth="2"/>
    {range(8).map(i => <path key={i} d={`M${25+i*7} 25v30`} stroke={light} strokeWidth="2"/>)}
    <rect x="89" y="29" width="17" height="22" rx="3" fill={dark}/>
    <path d="M15 20H84M15 60H84" stroke={dark} strokeWidth="2"/>
  </>;
}

export function SpatialEquipment({ asset, width, height }: { asset: Asset; width: number; height: number }) {
  const kind = asset.kind;
  let drawing;
  switch (kind) {
    case 'tank': case 'thickener':
      drawing = <Vessel bridge={kind === 'thickener'}/>; break;
    case 'pond': case 'tailings':
      drawing = <>
        <path d="M12 22 35 12 97 16 110 31 105 61 81 69 19 62 8 43Z" fill="#ae9e83" stroke="#796d58" strokeWidth="2"/>
        <path d="M19 27 38 19 91 22 102 33 98 55 78 62 25 55 16 42Z" fill={water} stroke={dark}/>
        {kind === 'tailings' ? <>
          <path d="M12 22 35 12 97 16 110 31M19 62 81 69 105 61" fill="none" stroke="#8b775c" strokeWidth="4"/>
          <path d="M28 39Q52 29 88 40M29 46Q57 38 90 48" fill="none" stroke="#a6c1c2"/>
        </> : <path d="M24 31 40 24 87 27 96 36 93 50 76 56 30 50Z" fill="none" stroke={light}/>}
      </>; break;
    case 'mill':
      drawing = <>
        <path d="M13 21H91V59H13Z" fill={steel} stroke={dark} strokeWidth="2"/>
        <path d="M20 25H85V55H20Z" fill={light} stroke={dark}/>
        {range(7).map(i => <path key={i} d={`M${25+i*9} 23v34`} stroke={steel} strokeWidth="3"/>)}
        <path d="M8 32H14V48H8ZM91 31H99V49H91Z" fill={dark}/>
        <rect x="99" y="28" width="12" height="24" rx="2" fill={steel} stroke={dark}/>
        <path d="M14 17H90M14 63H90" stroke={dark} strokeWidth="3"/>
      </>; break;
    case 'motor': drawing = <Motor/>; break;
    case 'pit': case 'stockpile': case 'heap': {
      const contours = [
        'M9 34 20 16 45 9 73 12 101 18 113 36 106 60 83 70 47 67 20 58Z',
        'M19 35 29 22 48 16 73 19 96 25 104 38 96 54 77 62 48 59 29 52Z',
        'M29 36 39 27 55 23 75 25 90 31 94 40 85 49 69 54 48 50 37 45Z',
        'M39 37 50 31 67 29 82 35 84 42 72 47 53 44Z',
        'M50 37 62 34 74 38 68 42 57 41Z',
      ];
      drawing = <>
        {contours.map((d,i) => <path key={d} d={d} fill={(kind === 'pit' ?
          ['#c2aa88','#af9879','#988466','#806e58','#685c4e'] :
          ['#c7b69c','#b9a385','#aa906f','#997d5e','#86694e'])[i]} stroke="#77634e" strokeWidth="1"/>)}
        {kind === 'heap' && range(6).map(i => <path key={i} d={`M${24+i*14} 22v34`} stroke="#6b817e" strokeWidth="1" strokeDasharray="2 2"/>)}
      </>; break;
    }
    case 'flotation':
      drawing = <>
        <rect x="10" y="12" width="100" height="56" rx="3" fill={steel} stroke={dark} strokeWidth="2"/>
        {range(4).map(i => <g key={i}>
          <rect x={15+i*23} y="18" width="21" height="44" rx="2" fill={water} stroke={dark}/>
          <circle cx={25.5+i*23} cy="40" r="6" fill={light} stroke={dark}/>
          <path d={`M${20+i*23} 40h11m-5.5-5.5v11`} stroke={dark}/>
        </g>)}
        <path d="M10 9H110M10 71H110" stroke={dark} strokeWidth="2"/>
      </>; break;
    case 'sx':
      drawing = <>
        {range(3).map(i => <g key={i}>
          <rect x={10+i*34} y="12" width="31" height="56" rx="2" fill={steel} stroke={dark}/>
          <rect x={13+i*34} y="15" width="25" height="35" fill="#a5b3a0" stroke={dark}/>
          <path d={`M${16+i*34} 23h19m-19 7h19m-19 7h19m-19 7h19`} stroke="#72816f"/>
          <circle cx={25.5+i*34} cy="58" r="6" fill={light} stroke={dark}/>
        </g>)}
      </>; break;
    case 'electrowin':
      drawing = <>
        {range(3).map(i => <g key={i}>
          <rect x={10+i*34} y="12" width="31" height="56" fill={water} stroke={dark} strokeWidth="2"/>
          {range(7).map(j => <path key={j} d={`M${13+i*34} ${18+j*7}h25`} stroke={light} strokeWidth="2"/>)}
          <path d={`M${12+i*34} 10v60m27-60v60`} stroke="#9c7758" strokeWidth="2"/>
        </g>)}
      </>; break;
    case 'leach':
      drawing = <>{[0,1,2,3].map(i => <g key={i} transform={`translate(${(i%2)*48} ${Math.floor(i/2)*32})`}>
        <ellipse cx="36" cy="23" rx="19" ry="13" fill={water} stroke={dark} strokeWidth="2"/>
        <path d="M18 23H54" stroke={light} strokeWidth="3"/><circle cx="36" cy="23" r="4" fill={dark}/>
      </g>)}</>; break;
    case 'conveyor':
      drawing = <>
        <rect x="6" y="27" width="108" height="26" rx="8" fill={dark}/>
        <rect x="12" y="31" width="96" height="18" rx="5" fill={steel}/>
        {range(12).map(i => <path key={i} d={`M${17+i*8} 32v16`} stroke={light}/>)}
      </>; break;
    case 'crusher':
      drawing = <>
        <path d="M28 14H92L105 30V52L91 66H29L15 52V30Z" fill={steel} stroke={dark} strokeWidth="2"/>
        <circle cx="60" cy="40" r="23" fill={light} stroke={dark}/>
        <circle cx="60" cy="40" r="14" fill={dark}/><circle cx="60" cy="40" r="6" fill={steel}/>
      </>; break;
    case 'screen': case 'filter':
      drawing = <>
        <rect x="13" y="14" width="94" height="52" rx="3" fill={steel} stroke={dark} strokeWidth="2"/>
        {range(kind === 'filter' ? 14 : 10).map(i => <path key={i}
          d={`M${20+i*(80/(kind === 'filter' ? 14 : 10))} 18v44`} stroke={light} strokeWidth="2"/>)}
        <path d="M12 12H108M12 68H108" stroke={dark} strokeWidth="2"/>
      </>; break;
    case 'bin':
      drawing = <><path d="M19 12H101V68H19Z" fill={steel} stroke={dark} strokeWidth="2"/>
        <path d="M23 16 47 32H73L97 16M23 64 47 48H73L97 64" fill={light} stroke={dark}/>
        <rect x="47" y="32" width="26" height="16" fill={dark}/></>; break;
    case 'truck':
      drawing = <><rect x="18" y="22" width="64" height="36" rx="3" fill={steel} stroke={dark}/>
        <path d="M23 26H73V54H23Z" fill="#aa9374" stroke={dark}/>
        <rect x="82" y="25" width="23" height="30" rx="3" fill={light} stroke={dark}/>
        <rect x="91" y="29" width="10" height="22" fill={water}/>
        {[27,65,93].map(x => <g key={x}><rect x={x} y="17" width="12" height="7" fill={dark}/><rect x={x} y="56" width="12" height="7" fill={dark}/></g>)}</>; break;
    case 'shovel':
      drawing = <><rect x="20" y="20" width="40" height="40" rx="5" fill={steel} stroke={dark}/>
        <path d="M17 18H62M17 62H62" stroke={dark} strokeWidth="6"/>
        <circle cx="48" cy="40" r="13" fill={light} stroke={dark}/>
        <path d="M48 35 87 28 98 37 57 44Z" fill={steel} stroke={dark}/>
        <path d="M96 29 111 33 111 50 96 48Z" fill={dark}/></>; break;
    case 'pump': case 'cyclone':
      drawing = kind === 'pump' ? <>
        <path d="M8 40H39M48 19V9" stroke={dark} strokeWidth="7"/>
        <circle cx="43" cy="40" r="17" fill={water} stroke={dark} strokeWidth="2"/>
        <path d="M33 40Q43 25 53 40Q43 55 33 40" fill={light} stroke={dark}/>
        <rect x="60" y="27" width="43" height="26" rx="5" fill={steel} stroke={dark}/>
        {range(5).map(i => <path key={i} d={`M${66+i*7} 29v22`} stroke={light}/>)}
      </> : <>
        {range(3).map(i => <g key={i} transform={`translate(${i*33} 0)`}>
          <circle cx="27" cy="40" r="14" fill={steel} stroke={dark} strokeWidth="2"/>
          <circle cx="27" cy="40" r="7" fill={water} stroke={dark}/>
          <path d="M17 26V17H36" fill="none" stroke={dark} strokeWidth="3"/>
        </g>)}
      </>; break;
    case 'warehouse': case 'cathode':
      drawing = <><rect x="14" y="13" width="92" height="54" fill={steel} stroke={dark} strokeWidth="2"/>
        {kind === 'warehouse' ? <>
          <path d="M16 40H104" stroke={dark} strokeWidth="2"/>
          {range(11).map(i => <path key={i} d={`M${20+i*8} 16v48`} stroke={light}/>)}
        </> : range(9).map(i => <rect key={i} x={20+i*9} y="20" width="5" height="40" fill="#b58a68" stroke={dark}/>)}
      </>; break;
    case 'substation':
      drawing = <><path d="M14 17H106M14 63H106" stroke={dark} strokeWidth="3"/>
        {range(4).map(i => <g key={i}><path d={`M${25+i*23} 17v46`} stroke={dark}/>
          <rect x={18+i*23} y="30" width="14" height="20" fill={steel} stroke={dark}/>
          <circle cx={25+i*23} cy="22" r="3" fill={light} stroke={dark}/>
        </g>)}</>; break;
    case 'sensor':
      drawing = <><circle cx="60" cy="40" r="23" fill={steel} stroke={dark} strokeWidth="2"/>
        <circle cx="60" cy="40" r="13" fill={water} stroke={dark}/>
        <path d="M60 15V8M60 65v7M35 40h-8M85 40h8" stroke={dark} strokeWidth="3"/>
        <circle cx="60" cy="40" r="4" fill={dark}/></>; break;
    default: drawing = <Motor/>;
  }
  return <svg x={-width/2} y={-height/2} width={width} height={height}
    viewBox="0 0 120 80" preserveAspectRatio="none" aria-hidden="true"
    className="ob-spatial-equipment" data-equipment-kind={kind}>
    <rect x="3" y="3" width="114" height="74" rx="3" fill="#a9b5b8" fillOpacity=".32" stroke={dark} strokeWidth="1"/>
    {drawing}
  </svg>;
}
