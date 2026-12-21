import { fmtClock,scenarioDefinition,type ScenarioKind,type ReplayState } from "@/lib/scenario";
import {scenarioExperience} from "@/lib/scenarioExperience";
import {useT} from "@/lib/i18n";

const cyan="#65daf5",coral="#ff917a", mint="#71dfba";
/** Schematic cue strip. Geometry follows replay time, including pause, scrub and restart. */
export function ReplayGauge({kind,state:s,stage}:{kind:ScenarioKind;state:ReplayState;stage:number}){
const tr=useT(), e=scenarioExperience(kind), duration=scenarioDefinition(kind).duration;
const age=Math.max(0,Math.floor(s.t-duration*e.timing[0])), p=s.progress, bad=p>0, c=bad?coral:mint;
const pulse=(s.t/42)%1, split=Math.round(Math.hypot(s.targetShown.x-s.other.x,s.targetShown.y-s.other.y));
const own=kind==="gnss_spoofing", loss=kind==="control_loss", link=kind==="communication_denial", helm=kind==="steering_tampering";
let left=e.source, right=e.decision, a=tr("Normal"), b=tr(bad?e.output:"Normal"), graphic;
const dot=(x:number,y:number,color:string)=><circle cx={x} cy={y} r={4} fill={color}/>;
const bar=(y:number,n:number,color:string)=><g><rect x="12" y={y} width="168" height="7" rx="3.5" fill="#284654"/><rect x="12" y={y} width={168*n} height="7" rx="3.5" fill={color}/></g>;
if(own||kind==="ais_spoofing"||kind==="radar_deception"){
const radar=kind==="radar_deception",delta=own?Math.abs(s.drift):split;
left=own?"Real position":radar?"Radar returns":"AIS reports";right=own?"Off planned track":"Track offset";a=own?tr("Own ship"):tr(radar?"Radar echo":"AIS target");b=delta+" m";
const x=90+Math.min(1,delta/1000)*68;
graphic=<><path d="M12 28H180" stroke="#406078" strokeDasharray="4 5"/><path d={`M90 28 L${x} 12`} stroke={c} strokeDasharray="3 2"/>{dot(90,28,mint)}
{radar?<g><circle cx={x} cy="12" r="9" stroke={cyan} fill="none"/><path d={`M${x} 12h10`} stroke={cyan} transform={`rotate(${pulse*360} ${x} 12)`}/></g>:<path d={`M${x} 5l7 13h-14Z`} fill="none" stroke={cyan} strokeWidth="2"/>}</>;
}else if(kind==="ais_disruption"||kind==="gnss_jamming"){
const ais=kind==="ais_disruption";left=ais?"AIS receiver":"Last fix";a=tr(bad?"Stale":"Live");right=ais?"Track age":"Fix age";b=fmtClock(age);
graphic=<><path d="M18 21H176" stroke={cyan} strokeDasharray="4 4"/><circle cx="32" cy="21" r="6" fill="none" stroke={cyan}/>{!ais&&<ellipse cx={32+115*p} cy="21" rx={8+18*p} ry={7+10*p} stroke={c} fill={c} fillOpacity=".13" strokeDasharray="3 3"/>}{dot(32+115*p,21,c)}</>;
}else if(kind==="propulsion_tampering"){
left="Commanded thrust";right="Measured thrust";a="100%";b=Math.round(100-90*p)+"%";graphic=<>{bar(9,1,cyan)}{bar(25,1-.9*p,c)}</>;
}else if(helm){
left="Rudder demand";right="Rudder feedback";a=tr("Steady course");b=tr(bad?"Wrong rudder angle":"Demand followed");graphic=<><path d="M40 36 A62 62 0 0 1 152 36" stroke="#4a7184" strokeWidth="3" fill="none"/><path d="M96 38V3" stroke={cyan} strokeWidth="3"/><path d="M96 38V8" stroke={c} strokeWidth="4" transform={`rotate(${45*Math.min(p*4,1)} 96 38)`}/>{dot(96,38,mint)}</>;
}else if(kind==="sensor_disruption"){
a=tr(bad?"Input unavailable":"Vessel detected");b=tr(bad?"Blind sector":"Normal");
graphic=<><path d="M16 21L165 2V40Z" fill="#2a4456" stroke="#9eb4be" strokeDasharray="3 3"/><path d="M16 21L165 2V40Z" fill={c} fillOpacity=".4" transform={`translate(16 21) scale(${1-.8*p}) translate(-16 -21)`}/>{dot(155,20,cyan)}</>;
}else if(kind==="sensor_spoofing"){
a=tr(bad?"Input mismatch":"Raw tracks agree");b=tr(bad?"Fused track disagrees":"Normal");graphic=<><path d={`M18 10L145 ${15+16*p}L18 ${17+18*p}`} fill="none" stroke={c}/>{dot(18,10,cyan)}{dot(18,17+18*p,c)}{dot(145,15+16*p,c)}</>;
}else if(link||loss||kind==="remote_control_takeover"){
left=link?"Remote centre":loss?"Authorized demand":"Command identity";
right=link?"Local control":loss?"Actual response":"Remote helm demand";
a=link?(bad?tr("Link unavailable")+" · "+fmtClock(age):tr("Link available")):loss?tr(bad?"Correction requested":"Steady course"):tr(bad?"Unverified":"Authorized source");
b=link?tr(bad?"Local lost-link hold":"Normal"):loss?tr(bad?"No response":"Demand followed"):tr(bad?"Unauthorized turn":"Steady course");
graphic=<>{[0,1].map(n=>{const stopped=bad&&(link||(loss&&n===1)), y=12+n*18;return <g key={n}><path d={`M18 ${y}H174`} stroke={stopped?"#647889":n?mint:c} strokeDasharray={stopped?"3 4":undefined}/>{stopped?<path d={`M91 ${y-5}l10 10m0 -10l-10 10`} stroke={coral} strokeWidth="2"/>:dot(18+156*(n?1-pulse:pulse),y,n?mint:c)}</g>})}</>;
}else return null;
return <div data-testid="replay-gauge" data-kind={kind} className="grid grid-cols-[1fr_25%_1fr] items-center gap-2 rounded-xl border border-white/10 bg-[#0b2130] px-3 py-2 text-[12px] leading-tight sm:px-5 sm:text-sm">
<div><span className="block text-[11px] text-slate-300">{tr(left)}</span><strong className="text-[#65daf5]">{a}</strong></div>
<svg aria-hidden className="mx-auto w-full max-w-[194px]" viewBox="0 0 192 44">{graphic}</svg>
<div className="text-right"><span className="block text-[11px] text-slate-300">{tr(right)}</span><strong className="tabular-nums" style={{color:c}}>{s.branch==="escalation"&&stage>=3?tr(s.status):b}</strong></div>
</div>
}
