import { useId } from 'react';

/** Illustrative sections of the three modeled units, without dimensional claims. */
export function CopperEquipmentSection({ unit, x, y }: { unit: 'LCH' | 'SX1' | 'EW1'; x: number; y: number }) {
  const id = 'section-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return <svg x={x} y={y} width="144" height="106" viewBox="0 0 160 118" aria-hidden="true">
    <defs>
      <linearGradient id={id + '-metal'} x2="0" y2="1">
        <stop stopColor="#b7c7ca" /><stop offset=".45" stopColor="#718991" /><stop offset="1" stopColor="#435b65" />
      </linearGradient>
      <linearGradient id={id + '-liquid'} x2="0" y2="1">
        <stop stopColor={unit === 'LCH' ? '#b99b70' : '#82b8ba'} />
        <stop offset="1" stopColor={unit === 'LCH' ? '#846442' : '#43838d'} />
      </linearGradient>
    </defs>
    <g stroke="#425c66" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      {unit === 'LCH' ? <>
        <path d="M28 99v12h15V99m74 0v12h15V99M19 112h124" fill="none" />
        <path d="M25 36v54q0 15 55 17 55-2 55-17V36z" fill={`url(#${id}-metal)`} />
        <path d="M31 52v35q0 12 49 14 49-2 49-14V52z" fill={`url(#${id}-liquid)`} />
        <ellipse cx="80" cy="52" rx="49" ry="8" fill="#bca57e" />
        <ellipse cx="80" cy="36" rx="55" ry="11" fill="#a7b8bc" />
        <path d="M38 58v31m84-31v31" stroke="#5c513c" strokeWidth="3" />
        <path d="M80 26v61m-21-4 21 4 21-4-21 9z" fill="#526b74" />
        <path d="M67 12h26v16H67z" fill={`url(#${id}-metal)`} />
        {[72,78,84,90].map(v => <path key={v} d={`M${v} 14v12`} />)}
        <path d="M5 47h20m110 29h19" fill="none" strokeWidth="5" />
        {[43,57,94,110].map((v,i) => <circle key={v} cx={v} cy={70+(i%2)*12} r="2" fill="#dcc095" stroke="none" />)}
      </> : unit === 'SX1' ? <>
        <path d="M8 98h144v8H8zM17 106v7m126-7v7" fill={`url(#${id}-metal)`} />
        <path d="M12 46v46h136V46" fill="#aabdc1" />
        <path d="M17 57h126v30H17z" fill={`url(#${id}-liquid)`} />
        <path d="M17 57h126v11H17z" fill="#d0b68a" />
        <path d="M49 46v46m48-46v46M12 46h136M55 72h36m12 0h35" fill="none" />
        <path d="M26 29h14v15H26zM33 44v32m-10-4 10 4 10-4-10 8z" fill={`url(#${id}-metal)`} />
        <path d="M4 62h8m136 18h8M55 54h83" fill="none" />
      </> : <>
        <path d="M14 93v14h15V93m101 0v14h15V93M7 110h146" fill="none" />
        <path d="M10 47l15-12h120v56l-15 9H10z" fill={`url(#${id}-metal)`} />
        <path d="M16 52l13-10h109l-12 12H16zM16 55h110v37H16z" fill={`url(#${id}-liquid)`} />
        {[30,44,58,72,86,100,114].map((v,i) => <g key={v}>
          <path d={`M${v} 45l10-8v34l-10 9z`} fill={i%2 ? '#b67e51' : '#a8b8bb'} />
          <path d={`M${v-3} 46h14`} stroke={i%2 ? '#9d653d' : '#526a75'} strokeWidth="3" />
        </g>)}
        <path d="M7 62h4m119 18h20" fill="none" strokeWidth="4" />
      </>}
    </g>
  </svg>;
}
