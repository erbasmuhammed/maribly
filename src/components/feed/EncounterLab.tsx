import { canExport } from "@/lib/accessMode";
import {useEffect,useMemo,useRef,useState} from "react";
import {useT} from "@/lib/i18n";
import {settings,ships,runs,sample,plotFrame,trace,trialFor,type Encounter,type Run,type Trial} from "@/lib/encounters";
import {scenarioExperience} from "@/lib/scenarioExperience";
import {type ScenarioKind,scenarioDefinition} from "@/lib/scenario";
import {Play,Pause,RotateCcw,Download,Maximize2,Minimize2,Settings2} from "lucide-react";
import {download} from "@/lib/download";

const colors=["#69e7ff","#ffa47c","#8ce9b5"];
const printColors=["#005888","#a33412","#006649"];
// Map the diagram as well as the surrounding page to a light, printable palette.
const paper:Record<string,string>={
  "#0a2132":"#f2f7fb","#153449":"#ccdbe6","#62472f":"#eddac4","#ffcb82":"#906339",
  "#634974":"#d4c3df","#ffcf89":"#ae6200","#85a6b6":"#607888","#8ae7fa":"#087187",
  "#91a7bc":"#526476","#ff785f":"#b92421","#c8dfef":"#112c42","#9ab4c7":"#29435a",
  ...Object.fromEntries(colors.map((value,i)=>[value,printColors[i]!])),
};
const clock=(s:number)=>[Math.floor(s/60),Math.floor(s%60)].map(n=>String(n).padStart(2,"0")).join(":");
const preset:Partial<Record<ScenarioKind,Encounter>>={ais_spoofing:"head",collision_avoidance_tampering:"overtaking",gnss_jamming:"channel",radar_deception:"fog",ais_disruption:"close",sensor_fusion_tampering:"multiple",route_planner_tampering:"port",steering_tampering:"shoal"};
function initialLayout(kind: ScenarioKind): Encounter {
  const outcome = scenarioExperience(kind).escalation?.incident;
  if (outcome === "near_miss") return "close";
  return preset[kind] ?? (outcome === "grounding" ? "shoal" : "head");
}

type RecordOfRun=ReturnType<typeof trace>;
const runIds:Run[]=[0,1,2];

function chart(d:Trial,r:RecordOfRun){
  const frame=plotFrame(d);
  const path=r.path.map(p=>frame.x(p.own.x).toFixed(2)+","+frame.y(p.own.y).toFixed(2)).join(" ");
  const target=[r.path[0]!,r.path[r.path.length-1]!].map(p=>frame.x(p.other.x)+","+frame.y(p.other.y)).join(" ");
  return {...frame,path,target};
}
function Plot({d,r,at,run,kind}:{d:Trial;r:RecordOfRun;at:number;run:Run;kind:ScenarioKind}){
  const t=useT(), {x,y,path,target,sx,sy}=useMemo(()=>chart(d,r),[d,r]);
  const s=sample(d,Math.min(at,r.stop),run),color=colors[run]!;
  const stopped=at>=r.stop&&!!r.incident;
  const shown=kind==="gnss_spoofing"&&run!==0&&Math.abs(s.own.y)>15;
  const heading=d.layout==="overtaking"?0:d.layout==="port"?90:d.layout==="crossing"?-90:180;
  const glyph=(p:{x:number;y:number},angle:number,fill:string)=> <g transform={`translate(${x(p.x)},${y(p.y)}) rotate(${angle})`}><path d="M-9 -3.4 H5 L11 0 5 3.4 H-9Z" stroke="#03151f" fill={fill}/><path d="M-5 -2 v4" stroke="#11394a" strokeWidth="2"/></g>;
  return <article className="overflow-hidden rounded-xl border border-white/10 bg-[#0a2132] text-slate-50">
    <div className="flex flex-wrap items-center justify-between gap-1 px-3 pt-3 text-xs font-semibold" style={{color}}><span>{t(runs[run])}</span><span className="font-mono">{stopped?t(r.incident):clock(at)}</span></div>
    <svg role="img" aria-label={t(runs[run])} className="block w-full" viewBox="0 0 322 192" xmlns="http://www.w3.org/2000/svg">
      <rect width="322" height="192" fill="#0a2132"/>
      {Array.from({length:13},(_,i)=><path key={i} d={`M${i*26} 0v192 M0 ${i*20+10}h322`} stroke="#153449" strokeWidth=".8"/>)}
      {s.boundary!==undefined&&<path d={`M0 ${y(s.boundary)}h322V192H0Z`} fill="#62472f" stroke="#ffcb82"/>}
      {d.layout==="lanes"&&<path d={`M0 ${y(-settings.lanes[1]/2)}h322`} stroke="#634974" strokeWidth="14" strokeDasharray="5 2"/>}
      <polyline points={target} stroke="#ffcf89" strokeDasharray="3 5" opacity=".55" fill="none"/>
      <path d={`M0 ${y(0)}H322`} stroke="#85a6b6" strokeDasharray="6 5"/>
      <polyline points={path} fill="none" stroke={color} strokeWidth="1.7" opacity=".35"/>
      <polyline points={path.split(" ").slice(0,1+Math.floor(at/d.duration*500)).join(" ")} fill="none" stroke={color} strokeWidth="2.6"/>
      {shown&&<><circle cx={x(s.own.x)} cy={y(0)} r={7} fill="none" stroke="#8ae7fa" strokeDasharray="3 2"/><path d={`M${x(s.own.x)} ${y(0)}v${y(s.own.y)-y(0)}`} stroke="#8ae7fa" strokeDasharray="3 3"/></>}
      {s.third&&glyph(s.third,90,"#91a7bc")}
      {glyph(s.other,heading,"#ffcf89")}{glyph(s.own,Math.atan2(sy*Math.sin((s.cog-90)*Math.PI/180),sx*Math.cos((s.cog-90)*Math.PI/180))*180/Math.PI,color)}
      {d.layout==="fog"&&<rect width="322" height="192" fill="#adcadd" opacity=".18"/>}
      {stopped&&<circle cx={x(s.own.x)} cy={y(s.own.y)} r={14} fill="none" stroke="#ff785f" strokeWidth={2}/>}
      <text x="12" y="19" fontSize="11" fill="#c8dfef" fontFamily="sans-serif">{t("Range")} · {Math.round(s.range)} m</text>
      <text x="310" y="19" textAnchor="end" fill="#9ab4c7" fontSize="10">N ↑</text>
    </svg>
    <dl className="grid grid-cols-2 gap-2 px-3 pb-3 text-[11px]">{[
      ["CPA",stopped||s.tcpa===null?"—":Math.round(s.cpa)+" m"],["TCPA",stopped||s.tcpa===null?"—":clock(s.tcpa)],
      ["SOG",stopped?"—":s.sog.toFixed(1)+" kn"],["COG / HDG",stopped?"—":s.cog.toFixed(1)+"°"],
      ["XTE",Math.round(Math.abs(s.own.y))+" m"],[t("Minimum range"),Math.round(r.min)+" m"]].map(([label,v])=><div key={label}><dt className="text-slate-400">{label}</dt><dd className="font-mono text-sm">{v}</dd></div>)}</dl>
  </article>
}

export function EncounterLab({kind,choice}:{kind:ScenarioKind;choice:Run|null}){
  const t=useT(),def=scenarioDefinition(kind);
  const [d,set]=useState(()=>trialFor(initialLayout(kind),def.duration));
  const [at,seek]=useState(0),[playing,play]=useState(false),[rate,speed]=useState(1);
  const [present,setPresent]=useState(false),[active,select]=useState<Run>(choice??1);
  const wrap=useRef<HTMLDivElement>(null);
  const records=useMemo(()=>runIds.map(i=>trace(d,i)),[d]);
  const jump=(v:number)=>{play(false);seek(v);};
  useEffect(()=>{if(choice!==null){select(choice);play(false);seek(d.duration);}},[choice,d.duration]);
  useEffect(()=>{
    if(!playing)return;
    let last=0,id=0;
    const frame=(now:number)=>{
      if(!last)last=now;
      const dt=now-last;
      if(dt>32){last=now;seek(v=>Math.min(d.duration,v+Math.min(dt,160)/45000*d.duration*rate));}
      id=requestAnimationFrame(frame);
    };
    const stop=()=>{if(document.hidden)play(false);};
    document.addEventListener("visibilitychange",stop);
    id=requestAnimationFrame(frame);
    return ()=>{cancelAnimationFrame(id);document.removeEventListener("visibilitychange",stop);};
  },[playing,rate,d.duration]);
  useEffect(()=>{if(at>=d.duration)play(false);},[at,d.duration]);
  useEffect(()=>{if(!present)return;const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")setPresent(false);};document.addEventListener("keydown",esc);return ()=>document.removeEventListener("keydown",esc);},[present]);
  const change=(p:Partial<Trial>)=>{jump(0);set({...d,...p});};
  const description=t("Separate training model. Distances use ship reference points. The diagram is not to scale.");
  const params=[t(settings[d.layout][0]),t(ships[d.ship]!),d.speed+" kn",t("Detection")+" "+clock(d.check*d.duration/100)].join("  ·  ");
  async function save(){
    play(false);
    const {packagePdf}=await import("@/lib/weeklyPdf");
    const c=document.createElement("canvas");c.width=1560;c.height=1103;
    const ctx=c.getContext("2d");if(!ctx)return;
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);
    function write(s:string,y:number,size=24,x=60,w=1440,color="#112c42"){
      if(!ctx)return;ctx.fillStyle=color;ctx.font=(size>=27?"bold ":"")+size+"px Arial";ctx.fillText(s,x,y,w);
    }
    write("Maribly    /    "+t("Training simulation")+"    /    "+clock(at),75,28,60,1440,"#005765");
    write(t(def.label),154,48);write(params,216,28);
    const plots=wrap.current?.querySelectorAll("article svg");if(!plots)return;
    for(const i of runIds){
      const offset=60+i*490,r=records[i]!,svg=plots[i]!.cloneNode(true) as SVGElement;
      svg.removeAttribute("class");
      svg.setAttribute("width","966");svg.setAttribute("height","576");
      for(const node of svg.querySelectorAll("[fill],[stroke]")){
        if(node.localName==="text"){
          node.setAttribute("font-size","13");
          node.setAttribute("font-weight","bold");
          node.setAttribute("font-family","Arial, sans-serif");
        }
        for(const key of ["fill","stroke"]){
          const value=node.getAttribute(key);
          if(value && paper[value]) node.setAttribute(key,paper[value]!);
        }
      }
      const image=new Image();
      image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await image.decode();ctx.drawImage(image,offset,320,460,276);
      write(t(runs[i]),290,27,offset,455,printColors[i]);
      write(t("Minimum range")+"  "+Math.round(r.min)+" m   /   "+clock(r.at),649,24,offset,452);
      write(t(r.incident||"End of run")+"   "+clock(r.stop),692,23,offset,452);
    }
    ctx.fillStyle="#a5bac9";ctx.fillRect(60,737,1440,2);
    write(t("Timeline"),791,28);
    [t("Normal operation"),t("Divergence"),t("Detection"),t("End of run")].forEach((label,i)=>write(clock(d.duration*[0,.18,d.check/100,1][i]!)+"   "+label,847,23,60+i*358,340));
    write(description,960,23);write(t("Sampled minimum over the whole run. CPA projects current motion."),1003,23);
    write("Maribly   /   Training v1   ·   "+new Date().toISOString().slice(0,10),1060,20,60,1440,"#005765");
    const raw=atob(c.toDataURL("image/jpeg",.94).split(",")[1]!);
    download("training-"+d.layout+".pdf",packagePdf(Uint8Array.from(raw,x=>x.charCodeAt(0)),c.width,c.height,true),"application/pdf");
  }
  return <div ref={wrap} data-encounter-report="" className={present?"lab-present space-y-3 bg-background p-5":"space-y-3"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-medium text-muted-foreground">{params}</span>
      <div className="flex gap-2">
        {canExport() && <><button type="button" className="lab-button" onClick={()=>void save().catch(()=>window.print())}><Download size={15}/>PDF</button></>}
        <button type="button" className="lab-button" aria-pressed={present} onClick={()=>setPresent(!present)}>{present?<Minimize2 size={15}/>:<Maximize2 size={15}/>}{t(present?"Exit presentation":"Present")}</button>
      </div>
    </div>
    <details className="rounded-lg border p-2.5 text-xs"><summary className="cursor-pointer font-semibold"><Settings2 className="mr-2 inline size-4"/>{t("Scenario builder")}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>{t("Encounter")}<select value={d.layout} onChange={e=>change({layout:e.target.value as Encounter})}>{Object.entries(settings).map(([v,[k]])=><option key={v} value={v}>{t(k)}</option>)}</select></label>
        <label>{t("Ship")}<select value={d.ship} onChange={e=>change({ship:Number(e.target.value)})}>{ships.map((v,i)=><option key={i} value={i}>{t(v)}</option>)}</select></label>
        <label>{t("Speed")} · {d.speed} kn<input type="range" min={6} max={22} value={d.speed} onChange={e=>change({speed:Number(e.target.value)})}/></label>
        <label>{t("Detection")} · {clock(d.duration*d.check/100)}<input type="range" min={20} max={86} value={d.check} onChange={e=>change({check:Number(e.target.value)})}/></label>
      </div>
      <p className="mt-2 text-muted-foreground">{t("Ship type sets an illustrative recovery time. Heading assumes no sideslip.")}</p>
    </details>
    <div className="flex gap-1 md:hidden">{runIds.map(i=><button type="button" key={i} aria-pressed={i===active} onClick={()=>select(i)} className="lab-button flex-1 flex-col">{t(runs[i])}<span>{Math.round(sample(d,Math.min(at,records[i]!.stop),i).range)} m</span></button>)}</div>
    <div className="grid gap-2 md:grid-cols-3">{runIds.map(i=><div key={i} className={(i!==active?"max-md:hidden ":"")+(i===choice?"rounded-xl ring-2 ring-primary":"")}><Plot d={d} run={i} r={records[i]!} at={at} kind={kind}/></div>)}</div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="lab-button" aria-label={t(playing?"Pause":"Play")} onClick={()=>{if(at>=d.duration)seek(0);play(!playing);}}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
      <button type="button" className="lab-button" aria-label={t("Restart")} onClick={()=>jump(0)}><RotateCcw size={15}/></button>
      <span className="font-mono text-xs">{clock(at)} / {clock(d.duration)}</span>
      <input className="min-w-28 flex-1 accent-primary" type="range" min={0} step={.1} max={d.duration} value={at} onChange={e=>jump(+e.target.value)} aria-label={t("Scenario time")}/>
      {[.5,1,2].map(n=><button key={n} type="button" className="lab-button" aria-pressed={rate===n} onClick={()=>speed(n)}>{n}×</button>)}
    </div>
    <div className="flex flex-wrap gap-2">{[.18,d.check/100,records[1]!.at/d.duration,1].map((f,i)=><button type="button" key={i} className="lab-button" onClick={()=>jump(f*d.duration)}>{clock(f*d.duration)} · {t(["Divergence","Detection","Minimum range","End of run"][i]!)}</button>)}</div>
    <div className="rounded-xl border bg-muted/40 p-3 text-sm"><strong>{t("Debrief")}</strong> · {t("Minimum range")} {Math.round(records[1]!.min)} m → {Math.round(records[2]!.min)} m
      <p className="mt-1 text-xs">{t("Under attack")} · {t(records[1]!.incident||"No contact")} / {t("With mitigation")} · {t(records[2]!.incident||"No contact")}</p>
      <p className="mt-2 text-xs text-muted-foreground">{description} {t("Sampled minimum over the whole run. CPA projects current motion.")} {t("The amber target is used for all ranges. Other traffic is context only.")}</p>
    </div>
  </div>;
}
