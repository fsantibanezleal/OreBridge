import { useShellLang, Knob, Readout, useWorkbenchState } from '@fasl-work/caos-app-shell';
import { UPlotChart } from '@fasl-work/caos-app-shell/chart';
import { useMemo } from 'react';
import type { Downstream, Plant } from '../lib/contract.types';
import { copperRoute } from '../engine/process';
import { getJSON,useArtifact } from '../api/artifacts';
import { formatValue } from './model';
import { CopperRouteDiagram } from './CopperRouteDiagram';
export interface ProcessControls { tau:number; current:number; acid:number; }
export function ProcessRail({value,onChange}:{value:ProcessControls;onChange:(v:ProcessControls)=>void}){const result=useMemo(()=>copperRoute(value.tau,value.current,value.acid),[value]);return <>
 <Knob id="residence" label={{en:'Leach residence time',es:'Residencia de lixiviación'}} unit="h" value={value.tau} min={.5} max={20} step={.5} onChange={tau=>onChange({...value,tau})}/>
 <Knob id="current" label={{en:'Electrowinning current',es:'Corriente de electroobtención'}} unit="kA" value={value.current} min={0} max={1000} step={25} onChange={current=>onChange({...value,current})}/>
 <Knob id="acid" label={{en:'Available acid',es:'Ácido disponible'}} unit="kg/h" value={value.acid} min={0} max={2000} step={50} onChange={acid=>onChange({...value,acid})}/>
 <Readout title={{en:'Connected synthetic route',es:'Ruta sintética conectada'}} lane="live" provenance="synthetic" dataKey={useWorkbenchState()?.stateKey} items={[{label:{en:'Cathode copper',es:'Cobre catódico'},value:result.cathode,unit:'kg/h',format:{decimals:1}},{label:{en:'Electrical power',es:'Potencia eléctrica'},value:result.power,unit:'kW',format:{decimals:0}}]}/>
 </>;}
export function ProcessView({plant,selected,onSelect,controls}:{plant:Plant;selected:string;onSelect:(s:string)=>void;controls:ProcessControls}){
 const lang=useShellLang();const r=useMemo(()=>copperRoute(controls.tau,controls.current,controls.acid),[controls]);const data=useArtifact(s=>getJSON<Downstream>('downstream.json',s),[]);
 if(['CTH','TTH','TSF','PU2'].includes(selected))return <div className="ob-fill"><p className="ob-note">{lang==='es'?'Columna conservativa 1D, 640 celdas: el caudal y geometría de esta referencia no calibran el espesador de la planta. La fracción de salida difiere menos de 1 % de 2000 celdas en estas entradas. Excluye compresión.':'Conservative 1D column, 640 cells: this reference flow and geometry do not calibrate the plant thickener. Outlet fraction differs by less than 1% from 2,000 cells at these inputs. Compression is excluded.'}</p>{data.state==='ready'?<><UPlotChart height="fill" title={{en:'Settling reference column',es:'Columna de sedimentación de referencia'}} x={{values:data.data.thickener.z_m,label:{en:'Depth',es:'Profundidad'},unit:'m'}} y={{label:{en:'Solids volume fraction',es:'Fracción volumétrica de sólidos'}}} series={[{label:{en:'Reference profile',es:'Perfil de referencia'},values:data.data.thickener.fraction_profile,color:'--color-accent'}]}/><p className="ob-note">{lang==='es'?'Residuo de conservación':'Conservation residual'}: {formatValue(data.data.thickener.solids_residual_m3,lang,10)} m³</p></>:<p data-state={data.state}>{lang==='es'?'Referencia no disponible':'Reference unavailable'}</p>}</div>;
 return <CopperRouteDiagram plant={plant} selected={selected} onSelect={onSelect} result={r}/>;
}
