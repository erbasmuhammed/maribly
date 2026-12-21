/** A static plan keeps the ship legible while the interactive view loads and on devices without WebGL. */
export function VesselPlan() {
  return <svg aria-hidden className="absolute inset-y-0 right-0 h-full w-full lg:w-[57%]" viewBox="0 0 620 400" fill="none">
    <g stroke="#82ddf4" strokeOpacity=".16">
      {[62,112,162,212].map(r=><circle key={r} cx="310" cy="200" r={r}/>)}
      {Array.from({length:36},(_,i)=><path key={i} d={i%3 ? "M310 38v6":"M310 38v14"} transform={`rotate(${i*10} 310 200)`}/>)}
      <path d="M0 200H620M310 0V400M118 8L502 392M118 392L502 8" strokeDasharray="3 7"/>
    </g>
    <g transform="rotate(-16 310 200)" stroke="#97e2fa" strokeWidth="1.5">
      <path d="M35 200H595M114 167L0 132M114 233L0 268" opacity=".42" strokeDasharray="6 6"/>
      <path d="M103 184Q103 165 130 164H451Q502 166 546 200Q502 234 451 236H130Q103 235 103 216Z" fill="#133b52"/>
      <path d="M115 183Q115 173 132 173H453L523 200L453 227H132Q115 227 115 217Z" strokeOpacity=".55"/>
      <rect x="144" y="156" width="26" height="88" rx="4" fill="#396478"/><rect x="125" y="184" width="54" height="32" rx="3" fill="#6295a7"/>
      {Array.from({length:21},(_,i)=><rect key={i} x={194+i%7*38} y={179+Math.floor(i/7)*15} width="32" height="12" rx="1" fill={i%4?"#255871":"#318789"} strokeWidth=".8"/>)}
      <circle cx="480" cy="200" r="11"/><path d="M470 200h20M480 190v20"/>
    </g>
  </svg>;
}
