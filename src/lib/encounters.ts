/** Synthetic training tracks, metres east/north and seconds. No operational routing or risk estimation. */
export const settings = {
  head: ["Head-on", 700, 0],
  crossing: ["Crossing", 580, 0],
  overtaking: ["Overtaking", 320, 0],
  channel: ["Narrow channel", 280, 0],
  lanes: ["Traffic separation", 480, 0],
  port: ["Port approach", 360, 0],
  multiple: ["Multiple vessels", 510, 0],
  fog: ["Restricted visibility", 420, 0],
  shoal: ["Grounding", 400, 0],
  close: ["Near miss", 640, 105],
} as const;
export type Encounter = keyof typeof settings;
export const ships = ["Container ship","Tanker","Bulk carrier"] as const;
export const runs = ["Normal operation","Under attack","With mitigation"] as const;
export type Run = 0|1|2;
export type Trial = {layout: Encounter; ship: number; speed: number; check: number; duration: number};
export const trialFor=(layout:Encounter,duration=600):Trial=>({layout,ship:0,speed:12,check:40,duration});
const ramp=(a:number)=> {const u=Math.max(0,Math.min(1,a));return u*u*(3-2*u);};
type Vec={x:number;y:number};
const length=(p:Vec)=>Math.hypot(p.x,p.y);
const sub=(a:Vec,b:Vec)=>({x:a.x-b.x,y:a.y-b.y});
export function tracks(d:Trial,time:number,run:Run) {
  const {layout:k,duration,check,ship}=d;
  const t=Math.max(0,Math.min(duration,time));
  const [,gap,miss]=settings[k];
  const v=d.speed*1852/3600;
  const event=duration*.84;
  const after=t-event;
  const change=ramp((t-duration*.18)/(event-duration*.18));
  const recovery=run===2 ? ramp((t-check*duration/100)/(duration*([.22,.36,.29][ship]??.22))) : 0;
  const delta=run===0?0:-(gap-miss)*change*(1-recovery);
  const own={x:v*after,y:delta||0};
  const coast=k==="shoal"||k==="channel"||k==="port";
  // Keep the reference traffic in navigable water throughout coastal exercises.
  const other=k==="crossing"?{x:0,y:-gap+after*3.2}
    : k==="port"?{x:0,y:gap-after*Math.min(3.2,gap*.65/(duration*.16))}
    : k==="overtaking"?{x:v*.56*after,y:-gap}
    : {x:-4.6*after,y:coast?gap:-gap};
  const boundary=coast?-gap*.78:undefined;
  const third=k==="multiple"?{x:550,y:610-1.6*after}:undefined;
  return {own,other,third,boundary};
}
export function sample(d:Trial,at:number,run:Run){
  const t=Math.max(0,Math.min(d.duration,at));
  const a=tracks(d,t,run),lo=Math.max(0,t-.25),hi=Math.min(t+.25,d.duration);
  const b=tracks(d,lo,run),c=tracks(d,hi,run);
  const vel=(p:Vec,q:Vec)=>({x:(q.x-p.x)/(hi-lo),y:(q.y-p.y)/(hi-lo)});
  const v=vel(b.own,c.own);
  const rel=sub(a.other,a.own),w=sub(vel(b.other,c.other),v);
  const speed2=w.x*w.x+w.y*w.y;
  const ahead=speed2?-(rel.x*w.x+rel.y*w.y)/speed2:0;
  const tcpa=ahead>=0?ahead:null;
  const cpa=length({x:rel.x+w.x*Math.max(0,ahead),y:rel.y+w.y*Math.max(0,ahead)});
  const cog=(Math.atan2(v.x,v.y)*180/Math.PI+360)%360;
  return {...a,range:length(rel),cpa,tcpa,cog,sog:length(v)*3600/1852};
}
/** A fixed step trace makes seeking and comparing independent of display refresh rate.
 * Contact means the reference points coincide, or the charted training boundary is crossed. */
export function trace(d:Trial,run:Run){
  const path:ReturnType<typeof tracks>[]=[];
  let min=Infinity,at=0,stop=d.duration,incident="";
  for(let i=0;i<=500;i++){
    const t=d.duration*i/500, s=tracks(d,t,run);
    const sep=length(sub(s.own,s.other));
    if(sep<min){min=sep;at=t;}
    path.push(s);
    if(s.boundary!==undefined&&s.own.y<=s.boundary){stop=t;incident="Grounding";break;}
    if(sep<.001){stop=t;incident="Collision";break;}
  }
  return {path,min,at,stop,incident};
}


/** Use a common frame for every run, even if a run ends at first contact.
 * Reference traffic moves linearly. Own ship can deviate as far as the nominal gap. */
export function plotFrame(d:Trial) {
  const start=tracks(d,0,0), end=tracks(d,d.duration,0);
  const points=[start.own,end.own,start.other,end.other];
  if(start.third && end.third) points.push(start.third,end.third);
  const west=Math.min(...points.map(p=>p.x)), east=Math.max(...points.map(p=>p.x));
  const north=Math.max(0,...points.map(p=>p.y));
  const south=Math.min(-settings[d.layout][1],...points.map(p=>p.y));
  const sx=286/(east-west), sy=Math.min(.14,138/(north-south));
  const center=104+(north+south)*sy/2;
  return {x:(v:number)=>18+(v-west)*sx, y:(v:number)=>center-v*sy, sx,sy};
}
