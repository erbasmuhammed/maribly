import { useId, type ReactNode } from "react";
import { fmtClock, scenarioDefinition, scenarioSteps, scenarioState, type ScenarioKind } from "@/lib/scenario";
import { scenarioExperience, type ScenarioBranch } from "@/lib/scenarioExperience";
import { useT } from "@/lib/i18n";

const BLUE = "#57c9ee", RED = "#f48470", GREEN = "#71d7ad", GREY = "#afc8d6", SAND = "#e9ad77", HULL = "#e6eff3";
/** Bridge instruments and bounded data-flow diagrams. SVG stays legible without WebGL and all
 * changes follow the replay clock (including scrubbing), not a separate decorative animation: the pulses on
 * the arrows, the radar sweep and the packets on a link take their place from the replay time. */
export function ScenarioInstrument({ kind, time, branch, components=[] }: { components?:string[]|undefined; kind: ScenarioKind; time: number; branch: ScenarioBranch }) {
  const tr = useT(), id = useId().replaceAll(":", "");
  const e = scenarioExperience(kind), def = scenarioDefinition(kind), s = scenarioState(kind, time, branch);
  const q = s.t / def.duration;
  const steps = scenarioSteps(kind, (id) => id, [], branch);
  const stage = steps.reduce((index, step, i) => s.t >= step.at ? i : index, 0);
  const changed = stage >= 2, late = stage >= 4, tone = changed ? RED : GREEN;
  const key = (c: string) => (c === RED ? "red" : c === GREEN ? "green" : "blue");
  const beat = (q * 9) % 1; // where a pulse sits along an arrow at this moment of the replay

  /** A labelled card: what it is (grey) and its current value (in the state colour), with an accent bar. */
  const node = (x: number, y: number, title: string, value: string, color = BLUE, width = 150) => <g filter={color === RED ? `url(#${id}-warn)` : undefined}>
    <rect x={x} y={y} width={width} height={58} rx={9} fill={`url(#${id}-card)`} stroke={color} strokeOpacity={0.75} />
    <rect x={x} y={y + 9} width={3} height={40} rx={1.5} fill={color} />
    <circle cx={x + width - 13} cy={y + 14} r={3} fill={color} />
    <text x={x + 14} y={y + 23} fill={GREY} fontSize={Math.min(11,(width-34)/Math.max(1,tr(title).length*.56))}>{tr(title)}</text><text x={x + 14} y={y + 43} fill={color} fontSize={Math.min(14,(width-24)/Math.max(1,tr(value).length*.59))} fontWeight={600}>{tr(value)}</text>
  </g>;
  /** A connection with an arrowhead; while it carries something a pulse travels along it with the replay. */
  const arrow = (x1: number, y1: number, x2: number, y2: number, color = BLUE, dashed = false) => <g>
    <path d={`M${x1},${y1} L${x2},${y2}`} stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={dashed ? "5 5" : undefined} fill="none" markerEnd={`url(#${id}-${key(color)})`} />
    {!dashed && <circle cx={x1 + (x2 - x1) * beat} cy={y1 + (y2 - y1) * beat} r={3} fill={color} opacity={0.9 * Math.sin(Math.PI * beat)} />}
  </g>;
  /** A vessel seen from above, bow to the right: hull, deckhouse aft. Hollow = what a screen reports. */
  const vessel = (x: number, y: number, color: string, hollow = false) => <g>
    <path d={`M${x - 22},${y - 6.5} Q${x - 24},${y} ${x - 22},${y + 6.5} L${x + 10},${y + 6.5} Q${x + 20},${y + 5.5} ${x + 26},${y} Q${x + 20},${y - 5.5} ${x + 10},${y - 6.5} Z`}
      fill={color} fillOpacity={hollow ? 0.1 : 1} stroke={color} strokeWidth={hollow ? 1.6 : 1} strokeLinejoin="round" strokeDasharray={hollow ? "4 3" : undefined} />
    {!hollow && <><rect x={x - 17} y={y - 3.6} width={8} height={7.2} rx={1.2} fill="#0c2231" fillOpacity={0.55} /><path d={`M${x - 5},${y} H${x + 14}`} stroke="#0c2231" strokeOpacity={0.35} strokeWidth={1} /></>}
  </g>;
  /** A caption in a pill of its state colour. Width is estimated from the text, in the reader's language. */
  const tag = (x: number, y: number, text: string, color: string) => { const label = tr(text), w = Math.min(570,label.length * 6.25 + 20); x=Math.max(12, Math.min(x,588-w)); return <g>
    <rect x={x} y={y - 14} width={w} height={20} rx={10} fill={color} fillOpacity={0.13} stroke={color} strokeOpacity={0.45} />
    <text x={x + 10} y={y} fill={color} fontSize={11.5} fontWeight={500}>{label}</text>
  </g>; };
  const note = (x: number, y: number, text: string, color = GREY) => <text x={x} y={y} fill={color} fontSize={12}>{tr(text)}</text>;

  // A continuous severity parameter and an event gate, both driven by the scrubber.
  const p = s.progress, rise = changed ? Math.min(1, (s.t - steps[2]!.at) / (def.duration * 0.1)) : 0;
  const move = (path:string, color:string)=> <path d={path} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray="8 6" strokeDashoffset={-beat*14}/>;
  const caption=(x:number,y:number,text:string,color=HULL,size=13)=><text x={x} y={y} textAnchor="middle" fill={color} fontSize={size} fontWeight={600}>{tr(text)}</text>;
  const panel=(x:number,y:number,w:number,h:number,color=BLUE)=><rect x={x} y={y} width={w} height={h} rx={11} stroke={color} strokeOpacity={.5} fill={color} fillOpacity={.055}/>;
  const track=(x:number,y:number,length:number,amount:number,color:string)=><g><rect x={x} y={y} width={length} height={8} rx={4} fill="#254353"/><rect x={x} y={y} width={length*amount} height={8} rx={4} fill={color}/></g>;
  let drawing: ReactNode;
  if(e.instrument==="chart"){
    const chart=kind==="chart_tampering";
    drawing=<>{[0,1].map(n=>{
      const altered=changed&&n===1, hidden=chart&&altered;
      const route=altered?"M40 143 Q135 90 241 123":"M40 143 Q164 237 241 123";
      return <g key={n} transform={`translate(${12+n*294},8)`}>
        {panel(0,0,281,258,altered?RED:BLUE)}
        {caption(140,27,chart?(n?"Electronic chart":"Independent chart"):(n?"Planner cost function":"Approved constraints"),altered?RED:BLUE)}
        {[0,1,2,3].map(i=><path key={i} d={`M18 ${62+i*45}h245`} stroke="#294c61" strokeDasharray="3 5"/>)}
        <g opacity={hidden?1-rise:1}><path d="M92 74Q137 50 186 91L200 139L141 158L90 119Z" fill={`url(#${id}-shoal)`} stroke={SAND}/><path d="M105 86Q152 62 175 99L181 129L145 142L104 112Z" fill="none" stroke={SAND} strokeDasharray="3 4"/>{caption(143,106,"Shoal",HULL)}</g>
        {altered&&!chart&&<path d="M40 143 Q164 237 241 123" stroke={GREEN} strokeWidth="2" fill="none"/>}
        {move(route,altered?RED:GREEN)}{vessel(36,143,HULL)}<circle cx="242" cy="123" r="5" stroke={HULL} fill="#163847"/>
        {caption(140,233,altered?(chart?"Hazard hidden":"Rule changed"):"Approved route",altered?RED:GREEN)}
      </g>
    })}</>;
  }else if(e.instrument==="alarm"){
    drawing=<>{[0,1].map(n=>{const hidden=n===1&&changed;
      return <g key={n} transform={`translate(${12+n*294} 12)`}>
      {panel(0,0,280,250,hidden?GREEN:RED)}{caption(140,28,n?"Bridge display":"Raw hazard input")}
      {[39,69].map(r=><circle key={r} cx="140" cy="125" r={r} fill="none" stroke="#284a61"/>)}
      <path d="M140 125L209 125" stroke="#438a93" transform={`rotate(${-q*950} 140 125)`}/>{vessel(106,146,HULL)}
      <g opacity={hidden?1-rise:1}>{vessel(175-30*q,100,SAND)}<path d="M190 61l16 27h-32Z" fill={RED}/>{caption(190,84,"!","#0b2333",17)}</g>
      {caption(140,227,hidden?"No alarm":n?"Operator alarm visible":"Raw hazard",hidden?GREEN:RED)}
      </g>})}</>;
  }else if (["position","traffic","radar","vision","fusion","clock"].includes(e.instrument)) {
    // A chart display: the own ship's track below, the other vessel's above, both sailing towards each other.
    const ownY = e.instrument === "position" && kind === "gnss_spoofing" ? 186 + s.progress * 36 : 186;
    const targetX = 430 - q * 110, targetY = 94;
    const sweep = q * 360 * 7; // radar sweep angle, from the replay clock
    drawing = <>
      <rect x={18} y={16} width={564} height={246} rx={12} fill={`url(#${id}-sea)`} stroke="#57c9ee" strokeOpacity={0.14} />
      {[40, 80, 120].map((r) => <circle key={r} cx={130} cy={186} r={r} fill="none" stroke="#57c9ee" strokeOpacity={0.07} clipPath={`url(#${id}-panel)`} />)}
      <path d="M32 186 H568 M32 94 H568" stroke="#3f6074" strokeDasharray="6 7" fill="none" />
      {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${72 + i * 58} 183 v6 M${72 + i * 58} 91 v6`} stroke="#3f6074" />)}
      <g transform="translate(552 236)"><circle r={13} fill="#0c2231" stroke="#3f6074" /><path d="M0 -9 L3.5 3 L0 0.5 L-3.5 3 Z" fill={GREY} /><text y={-16} textAnchor="middle" fill={GREY} fontSize={8}>N</text></g>
      {e.instrument === "radar" && <g clipPath={`url(#${id}-panel)`}>
        {[35, 70, 105, 140].map((r) => <circle key={r} cx={170} cy={186} r={r} fill="none" stroke={GREEN} strokeOpacity={0.24} />)}
        <path d="M170 186 L310 186 A140 140 0 0 0 291 116 Z" fill={`url(#${id}-sweep)`} transform={`rotate(${-sweep} 170 186)`} />
      </g>}
      {e.instrument === "vision" && <>
        <path d="M112 186 L452 35 L452 232 Z" fill={`url(#${id}-cone)`} opacity={kind === "sensor_disruption" && changed ? 0.3 : 1} clipPath={`url(#${id}-panel)`} />
        {/* detection box: corner brackets, broken once the detection is not to be trusted */}
        <path d={`M${targetX - 38},${targetY - 16} v-12 h12 M${targetX + 26},${targetY - 28} h12 v12 M${targetX + 38},${targetY + 16} v12 h-12 M${targetX - 26},${targetY + 28} h-12 v-12`} stroke={tone} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {changed && <rect x={targetX - 38} y={targetY - 28} width={76} height={56} rx={3} fill={RED} fillOpacity={0.06} stroke={RED} strokeOpacity={0.6} strokeDasharray="3 5" />}
        {tag(targetX - 40, targetY - 38, changed ? kind === "ml_evasion" ? "Classifier: buoy" : "Input unavailable" : "Vessel detected", tone)}
      </>}
      {e.instrument === "position" && <>
        <circle cx={130} cy={186} r={kind === "gnss_jamming" ? 20 + s.progress * 38 : 20} stroke={tone} strokeWidth={1.5} fill={tone} fillOpacity={0.08} strokeDasharray="3 5" />
        {kind === "gnss_spoofing" && <>{vessel(130, 186, BLUE, true)}{s.progress > 0.02 && <path d={`M130 193 V${ownY - 8}`} stroke={RED} strokeWidth={1.5} strokeDasharray="3 3" markerEnd={`url(#${id}-red)`} />}</>}
      </>}
      {e.instrument==="fusion"&&<>
        {caption(128,49,"Independent raw tracks",BLUE)}
        {[BLUE,GREEN].map((c,i)=>{const x=targetX-88+i*36, y=92+i*46+(kind==="sensor_spoofing"&&i?36*rise:0);
          return <g key={i}>{caption(x-38,y+4,i?"B":"A",c)}
          {i?<rect x={x-7} y={y-7} width="14" height="14" fill="none" stroke={c} strokeWidth="2"/>:<circle cx={x} cy={y} r={8} stroke={c} strokeWidth={2} fill="none"/>}
          <path d={`M${x+8} ${y} L${targetX+62*rise} ${targetY+16+60*rise}`} stroke={c} strokeDasharray="4 4" strokeDashoffset={-beat*8}/></g>})}
        <circle cx={targetX+62*rise} cy={targetY+16+60*rise} r="14" stroke={tone} fill={tone} fillOpacity=".15" strokeWidth="2"/>
        {caption(300,241,changed?"Fused track disagrees":"Raw tracks agree",tone)}
      </>}
      {e.instrument==="clock"&&<>
        {changed&&<g transform={`translate(${targetX+100*rise},94) rotate(180)`}>{vessel(0,0,BLUE,true)}</g>}
        <path d={`M${targetX} 123v10m0 -5h${100*rise}v-5v10`} stroke={tone} strokeWidth={2} fill="none"/>
        {caption(294,51,changed?"Old observation accepted as current":"Observation time aligned",tone)}
        {caption(306,185,"Observation time",BLUE)}{caption(460,185,"Arrival time",HULL)}
        {caption(306,210,fmtClock(Math.max(0,s.t-Math.round(60*rise))),BLUE,17)}{caption(460,210,fmtClock(s.t),HULL,17)}
        {caption(380,243,tr("Example")+"  ·  Δt  "+Math.round(60*rise)+" s",tone)}
      </>}
      {(e.instrument === "traffic" || e.instrument === "radar") && kind !== "collision_avoidance_tampering" && <>
        <g opacity={kind === "ais_disruption" ? 1 - s.progress * 0.8 : 1}>{vessel(kind==="ais_disruption"&&s.progress>0?430-e.timing[0]*110:targetX+75*rise, targetY + (kind !== "ais_disruption" ? 55*rise : 0), BLUE, true)}</g>
        {changed && kind !== "ais_disruption" && <path d={`M${targetX + 14} ${targetY + 10} L${targetX + 62} ${targetY + 46}`} stroke={RED} strokeWidth={1.5} strokeDasharray="3 3" markerEnd={`url(#${id}-red)`} />}
        {tag(340, 50, kind === "ais_disruption" ? changed ? "AIS track stale" : "AIS track live" : changed ? "Reported target displaced" : "Reported target matches", changed ? RED : BLUE)}
      </>}
      {kind === "collision_avoidance_tampering" && <>
        <path d="M155 186 Q250 215 400 215" stroke={GREEN} strokeWidth="2.5" fill="none" />{changed&&<>{move(`M155 186 Q250 180 ${targetX} 94`,RED)}<circle cx={targetX} cy={94} r={34} stroke={RED} fill="none" strokeDasharray="4 4"/>{caption(430,202,"Approved route",GREEN)}</>}
        {tag(300, 50, changed ? "Correct tracks; unsafe proposed turn" : "Approved separation rule", tone)}
      </>}
      {vessel(130, ownY, HULL)}<g transform={`rotate(180 ${targetX} ${targetY})`}>{vessel(targetX, targetY, SAND)}</g>
      {kind==="ml_evasion"?<>{caption(120,242,"Real vessel",SAND)}{caption(370,242,changed?"Classifier: buoy":"Vessel detected",tone)}</>:e.instrument!=="clock"&&e.instrument!=="fusion"&&<g>{vessel(56,247,HULL)}{note(90,251,"Solid: real vessel",HULL)}{vessel(262,247,BLUE,true)}{note(296,251,"Dashed: reported / proposed",BLUE)}</g>}
    </>;
  } else if (e.instrument === "helm" || e.instrument === "engine") {
    if (e.instrument === "helm") drawing = <>
      <circle cx={180} cy={140} r={92} fill={`url(#${id}-dial)`} stroke="#3f6074" strokeWidth={1.5} />
      <circle cx={180} cy={140} r={78} fill="none" stroke="#385668" strokeWidth={1} />
      {Array.from({ length: 36 }, (_, i) => <path key={i} d={i % 9 === 0 ? "M180 50 V66" : i % 3 === 0 ? "M180 52 V62" : "M180 54 V59"} transform={`rotate(${i * 10} 180 140)`} stroke={i % 9 === 0 ? HULL : GREY} strokeOpacity={i % 9 === 0 ? 0.9 : 0.55} strokeWidth={i % 9 === 0 ? 2 : 1} strokeLinecap="round" />)}
      <path d="M180 140 V72" transform={`rotate(${changed && kind === "control_loss" ? -30 : 0} 180 140)`} stroke={BLUE} strokeWidth={3.5} strokeLinecap="round" markerEnd={`url(#${id}-blue)`} />
      <path d="M180 140 V72" transform={`rotate(${changed && kind !== "control_loss" ? 38*rise : 0} 180 140)`} stroke={tone} strokeWidth={3.5} strokeLinecap="round" markerEnd={`url(#${id}-${key(tone)})`} />
      {changed && <path d={kind === "control_loss" ? "M180 84 A56 56 0 0 0 152 91.5" : "M180 84 A56 56 0 0 1 214.5 95.9"} fill="none" stroke={RED} strokeWidth={2} strokeDasharray="3 4" />}
      <circle cx={180} cy={140} r={7} fill="#0c2231" stroke={HULL} strokeWidth={2} />
      {node(330, 70, "Authorized demand", changed && kind === "control_loss" ? "Correction requested" : "Steady course", BLUE, 210)}
      {node(330, 157, "Actual response", changed ? kind === "control_loss" ? "No response" : "Wrong rudder angle" : "Demand followed", tone, 210)}
    </>;
    else { const measured = 1 - 0.9 * s.progress; drawing = <>
      {[0, 1].map((n) => { const level = n ? measured : 1, color = n ? tone : BLUE; return <g key={n}>
        <text x={45} y={79 + n * 92} fill={GREY} fontSize={13}>{tr(n ? "Measured thrust" : "Commanded thrust")}</text>
        <rect x={220} y={60 + n * 92} width={300} height={28} rx={14} fill="#12303f" stroke="#3f6074" />
        {[0.25, 0.5, 0.75].map((k) => <path key={k} d={`M${220 + 300 * k} ${60 + n * 92} v28`} stroke="#3f6074" strokeOpacity={0.6} />)}
        <rect x={222} y={62 + n * 92} width={Math.max(24, 296 * level)} height={24} rx={12} fill={color} fillOpacity={0.9} />
        <text x={534} y={79 + n * 92} fill={color} fontSize={13} fontWeight={600} fontFamily="ui-monospace, monospace">{Math.round(level * 100)}%</text>
      </g>; })}
      {tag(220, 232, changed ? "Thrust falls before speed settles" : "Demand and feedback agree", tone)}
    </>; }
  } else if (kind==="ransomware"){
    const locked=Math.min(18,Math.ceil(p*18));
    drawing=<>{[0,1,2].map(n=><g key={n}>
      {caption(78,61+n*68,["Logs","Reports","Files"][n]!,GREY)}
      {Array.from({length:6},(_,j)=>{
        const i=n*6+j,off=i<locked;
        return <g key={i} transform={`translate(${139+j*53} ${35+n*68})`}>
          {panel(0,0,43,43,off?RED:BLUE)}
          {off?<><rect x="14" y="19" width="15" height="12" rx="2" fill={RED}/><path d="M17 20v-4a5 5 0 0 1 10 0v4" fill="none" stroke={RED} strokeWidth="2"/></>:caption(21,27,String(i+1).padStart(2,"0"),BLUE)}
        </g>})}
        {caption(512,61+n*68,locked>n*6?"Locked":"Available",locked>n*6?RED:GREEN)}
    </g>)}{track(40,238,520,locked/18,RED)}</>;
  } else if(kind==="service_denial"){
    drawing=<>{node(20,88,"Service requests","Client",BLUE,140)}{node(422,88,"Processing queue",changed?"Pending work":"Available",tone,150)}
      {arrow(170,99,411,99,BLUE)}{arrow(411,140,170,140,tone,changed)}
      {caption(291,62,"Service requests",BLUE)}
      {caption(293,174,changed?"Missed responses":"Responses",tone)}
      {Array.from({length:12},(_,i)=><rect key={i} x={166+22*i} y={204} width={16} height={26} rx={4} fill={i<Math.ceil(p*12)?RED:"#24495c"}/>)}
      {changed&&<path d="M282 132l16 16m0-16l-16 16" stroke={RED} strokeWidth="3"/>}</>;
  } else if(kind==="ai_resource_exhaustion"){
    const offset=p*220;
    drawing=<>{caption(247,35,"Inference backlog",BLUE)}
      {[0,1,2].map(i=><g key={i} transform={`translate(0 ${55+i*53})`}>
        {caption(55,20,"GPU "+(i+1),GREY)}
        <path d="M95 15H560" stroke="#305269"/>
        {[0,1,2].map(j=><rect key={j} x={95+j*53+offset*j/3} y={0} width={48+offset/3} height={30} rx={6} fill={j===1?SAND:BLUE} opacity={.4+i*.2}/>)}
        <rect x={254+offset} y={0} width={70} height={30} rx={6} fill={324+offset>440?RED:GREEN}/>{caption(289+offset,20,"AI","#071925")}
      </g>)}<path d="M440 38V216" stroke={RED} strokeWidth={2} strokeDasharray="4 3"/>{caption(442,240,"Response deadline",RED)}
      {caption(165,240,324+offset>440?"Late decision result":"Prediction",324+offset>440?RED:GREEN)}</>;
  } else if (e.instrument === "privacy") {
    const copies=changed?Math.ceil(p*12):0;
    const records=(x:number,total:number,color:string)=><g>{Array.from({length:total},(_,i)=><g key={i} transform={`translate(${x+i%4*45} ${85+Math.floor(i/4)*34})`}>{panel(0,0,34,25,color)}<path d="M8 9h18M8 15h12" stroke={color}/></g>)}</g>;
    const model=(x:number,n:number,color:string)=><g>{Array.from({length:n},(_,i)=>{const a=x+Math.floor(i/3)*56,b=90+(i%3)*36;return <g key={i}>{i>=3&&[0,1,2].map(j=><path key={j} d={`M${a-56} ${90+j*36} L${a} ${b}`} stroke={color} opacity={.45}/>)}<circle cx={a} cy={b} r="7" stroke={color} fill="#0b2936"/></g>})}</g>;
    drawing=<>{panel(18,28,234,216)}{panel(348,28,234,216,changed?RED:GREY)}
      {caption(135,58,"Onboard trust boundary",BLUE)}{caption(465,58,"Outside boundary",GREY)}
      {kind==="communication_interception"?<>
        {move("M50 93H213",BLUE)}{caption(135,126,"Telemetry stream",BLUE)}{caption(135,211,"Link available",GREEN)}
        {changed&&<>{move("M206 93V158H363",RED)}{node(382,128,"Copied messages","Telemetry copied",RED,182)}</>}
        {caption(137,82,"#"+Math.floor(q*90),HULL)}{changed&&caption(465,108,"#"+Math.floor(q*90),RED)}
      </>:kind==="training_data_inference"?<>
        {caption(134,93,"Output confidence comparison",HULL,11)}
        {["A","B"].map((k,i)=><g key={i}>{caption(51,125+40*i,k)}{track(68,116+40*i,155,i?.35+.5*rise:.35,i?tone:BLUE)}</g>)}
        {arrow(264,133,335,133,tone,!changed)}{node(366,101,"Probe input",late?"Private attribute inferred":"Candidate record",late?RED:BLUE,202)}
        {caption(465,198,"Inference, not a dataset download",GREY,10.5)}
      </>:kind==="model_extraction"?<>
        {model(76,9,BLUE)}{model(408,changed?Math.min(9,Math.ceil(9*p)):0,RED)}
        {arrow(338,105,263,105,BLUE,!changed)}{arrow(263,152,338,152,tone,!changed)}
        {caption(135,211,"Inference queries",BLUE)}{caption(465,211,late?"Substitute model":changed?"Collecting outputs":"No disclosure",tone)}
      </>:<>
        {records(50,12,BLUE)}{records(380,copies,RED)}
        {arrow(262,141,338,141,changed?RED:BLUE,!changed)}
        {caption(136,213,"12 / 12",BLUE)}{caption(462,213,copies+" / 12",changed?RED:GREY)}
      </>}</>;
  } else if (e.instrument === "model") {
    const triggered = kind === "model_backdoor" ? stage >= 3 : stage >= 4, net = triggered ? RED : GREEN;
    drawing = <>{Array.from({ length: 9 }, (_, i) => <circle key={i} cx={70 + (i % 3) * 22} cy={90 + Math.floor(i / 3) * 25} r={7} fill={kind === "model_poisoning" && stage >= 1 && i % 3 === 0 ? RED : BLUE} />)}
      {arrow(142, 120, 235, 120, kind === "model_poisoning" && changed ? RED : BLUE)}
      {[0, 1].map((col) => [0, 1, 2].map((a) => [0, 1, 2].map((b) => <path key={`${col}-${a}-${b}`} d={`M${260 + col * 35} ${83 + a * 37} L${295 + col * 35} ${83 + b * 37}`} stroke={net} strokeOpacity={0.22} />)))}
      {[0, 1, 2].map((col) => <g key={col}>{[0, 1, 2].map((row) => <circle key={row} cx={260 + col * 35} cy={83 + row * 37} r={9} fill="#102b3b" stroke={net} strokeWidth={1.5} />)}</g>)}
      {arrow(350, 120, 415, 120, triggered ? RED : BLUE)}{node(435, 93, "Prediction", triggered ? "Vessel missed" : "Vessel detected", triggered ? RED : GREEN, 140)}
      {kind === "model_backdoor" && node(218, 197, "Trigger", triggered ? "Present / activated" : changed ? "Present" : "Absent / dormant", changed ? RED : BLUE, 185)}
      {kind==="model_poisoning"&&<>{track(36,201,524,q,BLUE)}{caption(98,239,"Training samples",stage<3?BLUE:GREY)}{caption(300,239,"Deployment",stage===3?SAND:GREY)}{caption(505,239,"Prediction",triggered?RED:GREY)}</>}
      {kind==="model_backdoor"&&changed&&<path d="M310 196V171" stroke={RED} strokeWidth="2" strokeDasharray="4 4" strokeDashoffset={-beat*8}/>}
      {note(40, 40, kind === "model_backdoor" ? "Normal predictions until a trigger appears" : "Training changes precede deployment")}
    </>;
  } else if (e.instrument === "replicas") {
    drawing = <>{[0, 1, 2, 3].map((n) => {
      const x = 35 + ((n===2||n===3)?3-n:n)*290, y = 40 + Math.floor(n / 2) * 110, active = n === 0 || stage >= n + 1, c = n && active ? RED : BLUE;
      return <g key={n}><rect x={x} y={y} width={240} height={85} rx={10} stroke={c} strokeOpacity={0.8} fill={c} fillOpacity={0.04} strokeDasharray="5 4" /><text x={x + 12} y={y + 22} fill={GREY} fontSize={12}>{tr("Compute zone")} {n + 1}</text>{active && node(x + 12, y + 25, "Workload", n ? tr("Unapproved replica")+" · "+fmtClock(steps[n+1]!.at) : "Original process", n ? RED : GREEN, 216)}</g>;
    })}{arrow(276, 85, 321, 85, changed ? RED : BLUE, !changed)}{arrow(321,190,278,190,late?RED:BLUE,!late)}{arrow(443,126,443,146,stage>=3?RED:BLUE,stage<3)}</>;
  } else if (e.instrument === "link") {
    const denied=kind==="communication_denial"&&changed;
    drawing=<>{node(28,48,"Remote / radio origin","Authorized source",BLUE,184)}
      {arrow(224,78,376,78,denied?RED:BLUE,denied)}
      {node(388,48,"Ship receiver",denied?"No telemetry":"Link available",denied?RED:GREEN,185)}
      {kind==="communication_spoofing"?<>
        {node(28,166,"Radio message",changed?"Forged message":"Pending",changed?RED:GREY,184)}
        {arrow(224,195,376,195,tone,!changed)}
        {node(388,166,"Sender authority",changed?"Authority unverified":"Pending",changed?RED:GREY,185)}
      </>:<>{arrow(376,155,224,155,denied?RED:BLUE,denied)}
        {denied&&<path d="M288 65l24 26m0-26l-24 26" stroke={RED} strokeWidth="3"/>}
        {caption(300,220,"Local control remains independent",GREEN)}</>}</>;
  } else if (e.instrument==="identity"){
    drawing=<>{node(21,105,"Session approval","Sign-in accepted",BLUE,174)}
      {[0,1].map(n=><g key={n}>{arrow(204,134,355,64+n*138,n?tone:GREEN,n===1&&!changed)}
        {node(365,35+n*138,n?"Second session":"Authorized source",n?changed?"Unauthorized session":"Pending":"Available",n?changed?RED:GREY:GREEN,207)}</g>)}
    </>;
  } else if(kind==="system_compromise"){
    const ids=components.length?components:def.components;
    drawing=<>{panel(20,30,325,212)}
      <path d="M49 105H244L307 136L244 167H49Z" fill="#163847" stroke={BLUE} strokeWidth="2"/>
      <rect x={73} y={114} width={34} height={44} fill="#447085" rx="4"/>
      {caption(182,71,"Mapped component",BLUE)}
      {ids.slice(0,3).map((part,i)=><g key={part}><circle cx={142+44*i} cy="136" r={11} fill={tone} opacity={.35}/><circle cx={142+44*i} cy="136" r={5} fill={tone}/></g>)}
      {caption(180,204,ids.slice(0,3).join("  ·  ")||"Unknown mechanism",tone)}
      {arrow(353,135,388,135,tone,true)}{node(400,105,"Trust boundary",changed?"Untrusted output":"Validation required",tone,178)}</>;
  } else if (e.instrument==="document"||e.instrument==="memory"||e.instrument==="tools"){
    const memory=e.instrument==="memory", tools=e.instrument==="tools",rag=kind==="rag_poisoning";
    const text=tools?["Task: read status","Tool permits write","Unapproved write"]:memory?["Task 1: untrusted content","Durable memory write","Task 2: biased recall"]:rag?["Poisoned procedure","Citation accepted","Wrong recommendation"]:["Injected instruction","Instruction override","Wrong recommendation"];
    drawing=<>{node(22,39,e.source,stage>0?text[0]!:"Trusted input",tools?GREEN:stage>0?RED:BLUE,204)}
      {node(22,175,e.decision,changed?text[1]!:"Boundary intact",tone,204)}
      {arrow(125,103,125,166,tone,!changed)}
      {tools?<>{tag(270,69,"User approved: read only",GREEN)}<path d="M307 110V231" stroke={tone} strokeDasharray="5 5"/>{caption(307,104,changed?"≠":"=",tone,21)}</>:memory?<><path d="M229 197 C336 197 256 50 374 50" fill="none" stroke={tone} strokeDasharray="4 5" strokeDashoffset={-beat*9}/>{caption(441,54,late?"Task 2":"Task 1",BLUE)}{late&&arrow(441,70,441,161,RED)}</>:rag?<>{node(366,24,"Citation / provenance","Approved procedure",GREEN,201)}{caption(471,118,changed?"≠":"=",tone,22)}</>:<>{panel(286,45,272,58)}{caption(422,79,"Assistant instructions",BLUE)}{changed&&<rect x={303} y={50+rise*41} width="235" height="5" rx="2" fill={RED}/>}</>}
      {arrow(233,202,353,202,tone,!late)}{node(366,172,e.output,late?text[2]!:"Pending",late?RED:GREY,201)}
    </>;
  } else {
    const update=e.instrument==="update",firmware=e.instrument==="firmware";
    const labels=update?["Vendor package v2","Artifact check missed","Changed version running"]:firmware?["Approved image A","Image digest differs","Unapproved image B"]:["Original value: 120","Value changed in transit","Delivered value: 020"];
    drawing=<>{[e.source,e.decision,e.output].map((label,i)=>{
      const visible=i===0||changed;
      return <g key={label}>{node(14+i*199,94,label,visible?labels[i]!:i===1?"Boundary intact":"Pending",i===0?BLUE:visible?RED:GREY,174)}
        {i<2&&arrow(190+i*199,123,209+i*199,123,tone,!changed)}</g>
    })}
    {firmware?<>{tag(42,56,"Available",GREEN)}{caption(300,211,changed?"SHA-256    A ≠ B":"SHA-256    A = B",tone,18)}</>:update?<>{caption(111,211,"v1",BLUE,20)}{arrow(167,205,429,205,tone,!changed)}{caption(492,211,changed?"v2":"v1",tone,20)}</>:<>{caption(116,213,"120",BLUE,26)}{move("M177 204H416",tone)}{changed&&<rect x="456" y="188" width="21" height="33" stroke={RED} fill={RED} fillOpacity={.13} rx={4}/>}{caption(466,213,changed?"0":"1",tone,26)}{caption(495,213,"20",HULL,26)}</>}
    </>;
  }
  return <div className="flex h-full flex-col bg-[#081c2a] text-[#e6eff3]" data-testid="scenario-instrument" data-instrument={e.instrument} data-kind={kind} data-stage={stage+1}>
    <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-2.5 text-xs">
      <span className="min-w-0 truncate font-medium"><span className="text-slate-400">{tr(e.source)}</span> <span className="text-slate-500">→</span> {tr(e.output)}</span>
      <span className="flex shrink-0 items-center gap-2" aria-label={`${stage + 1} / ${steps.length}`}>
        <span className="hidden gap-1 sm:flex">{Array.from({ length: steps.length }, (_, i) => <span key={i} className="h-1.5 w-4 rounded-full transition-colors duration-500" style={{ background: i <= stage ? tone : "rgba(255,255,255,0.12)" }} />)}</span>
        <span className="font-mono tabular-nums transition-colors duration-500" style={{ color: tone }}>{String(stage + 1).padStart(2, "0")}/{String(steps.length).padStart(2,"0")}</span>
      </span>
    </div>
    <svg className="scn-svg min-h-0 w-full flex-1" viewBox="0 0 600 275" role="img" aria-label={`${def.label} · ${steps[stage]!.title} · ${e.cue}`}>
      <defs>
        {[["blue", BLUE], ["red", RED], ["green", GREEN]].map(([name, c]) => <marker key={name} id={`${id}-${name}`} markerWidth="8" markerHeight="8" refX="6.5" refY="3.5" orient="auto"><path d="M0.5 0.5 L6.5 3.5 L0.5 6.5 Z" fill={c} /></marker>)}
        <pattern id={`${id}-grid`} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0 H0 V24" fill="none" stroke="#57c9ee" strokeOpacity="0.06" /></pattern>
        <radialGradient id={`${id}-glow`} cx="50%" cy="45%" r="70%"><stop offset="0%" stopColor="#123a50" stopOpacity="0.55" /><stop offset="100%" stopColor="#081c2a" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}-card`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#173a4f" /><stop offset="100%" stopColor="#0f2838" /></linearGradient>
        <linearGradient id={`${id}-sea`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0e3349" stopOpacity="0.75" /><stop offset="100%" stopColor="#0a2536" stopOpacity="0.55" /></linearGradient>
        <linearGradient id={`${id}-cone`} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor={BLUE} stopOpacity="0.22" /><stop offset="100%" stopColor={BLUE} stopOpacity="0.03" /></linearGradient>
        <linearGradient id={`${id}-shoal`} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#d9bd86" stopOpacity="0.5" /><stop offset="100%" stopColor="#b58f55" stopOpacity="0.3" /></linearGradient>
        <linearGradient id={`${id}-sweep`} x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stopColor={GREEN} stopOpacity="0" /><stop offset="100%" stopColor={GREEN} stopOpacity="0.28" /></linearGradient>
        <radialGradient id={`${id}-dial`} cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#16394d" /><stop offset="100%" stopColor="#0c2433" /></radialGradient>
        <clipPath id={`${id}-panel`}><rect x={18} y={16} width={564} height={246} rx={12} /></clipPath>
        <filter id={`${id}-warn`} x="-20%" y="-30%" width="140%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={RED} floodOpacity="0.35" /></filter>
      </defs>
      <rect width="600" height="275" fill={`url(#${id}-glow)`} />
      <rect width="600" height="275" fill={`url(#${id}-grid)`} />
      <g fontFamily="Inter, system-ui, sans-serif">{drawing}</g>
    </svg>
    <p className="border-t border-white/10 px-4 py-2.5 text-[12px] leading-relaxed text-slate-300">{tr(e.cue)}</p>
  </div>;
}
