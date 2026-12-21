// The local map uses the same equirectangular projection as the stored Natural Earth outlines.
import { useCallback, useId, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { Minus, Plus, Globe2, Search, Moon, Sun, Scan, X, MapPin, Maximize2, Minimize2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { PLACES } from "@/lib/places";
import { frameRegions, normalizePlace, reserveLabel } from "@/lib/atlas";
import { WORLD_LAND_PATH } from "@/components/story/worldLand";
import { project, SEA_AREAS } from "@/lib/gnssMap";

export type RadarItem = { id: string; title: string; stamp?:string; source?:string|undefined; color: string; lat: number; lon: number; place: string | null };
export type RadarContact = { id: string; label: string; lat: number; lon: number; count: number; color: string; items?: RadarItem[] };
export type RadarVessel = { lat: number; lon: number; cog: number | null; sog: number | null };
/** A past incident from a public source: drawn as a hollow diamond, apart from the news contacts. */
export type RadarPast = { id: string; title: string; year: string; lat: number; lon: number; color: string };

const VIEW = { y: 10, h: 480 }; // Include high-latitude AIS traffic in both hemispheres.
const MIN_K = 1, MAX_K = 24, DETAIL_K = 4.25;
const WORLD_W = 1000; // map units across the screen when fully zoomed out; container px
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 59°26.1′N 024°45.0′E */
const dm = (v: number, pos: string, neg: string, w: number) => { const a = Math.round(Math.abs(v) * 600) / 600; const d = Math.floor(a); const m = (a - d) * 60; return `${String(d).padStart(w, "0")}°${m.toFixed(1).padStart(4, "0")}′${v >= 0 ? pos : neg}`; };
/** A round scale-bar length in nautical miles for about 110 px, given nautical miles per screen pixel. */
const niceNm = (nmPerPx: number) => { const target = nmPerPx * 110; const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]; return steps.reduce((b, s) => (Math.abs(s - target) < Math.abs(b - target) ? s : b), steps[0]!); };
const short = (s: string, n = 42) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function useDetailedLand(want: boolean) {
  const [d, setD] = useState<string | null>(null);
  useEffect(() => { if (want && !d) void import("@/components/story/worldLand50").then((m) => setD(m.WORLD_LAND_PATH_50M)).catch(() => undefined); }, [want, d]);
  return d;
}

type View = { x: number; y: number; k: number }; // top-left corner in map units, zoom factor
const fit = (v: View, W: number): View => { const k = clamp(v.k, MIN_K, MAX_K); const w = W / k, h = VIEW.h / k; return { k, x: clamp(v.x, 0, WORLD_W - w), y: clamp(v.y, VIEW.y, VIEW.y + VIEW.h - h) }; };
/** The view shown first and after a reset: the whole world, or on a narrow screen the half centred on 45°E. */
const home = (W: number): View => fit({ k: 1, x: W >= WORLD_W ? 0 : project(0, 45).x - W / 2, y: VIEW.y }, W);

export function RadarMap({ density=false, earth=false, stableFrame=false, contacts, selected, onSelect, onOpenItem, hud, ariaLabel, vessels = [], labels: L, past = [], selectedPast = null, onOpenPast }: {
  density?:boolean; earth?:boolean; stableFrame?:boolean;
  contacts: RadarContact[]; selected: string | null; onSelect: (id: string) => void; onOpenItem?: (id: string) => void;
  past?: RadarPast[]; selectedPast?: string | null; onOpenPast?: (id: string) => void;
  hud: string; ariaLabel: string;
  /** Live AIS positions (empty while loading or when live AIS is unavailable). */
  vessels?: RadarVessel[];
  labels: { zoomIn: string; zoomOut: string; reset: string; hint: string };
}) {
  const t = useT();
  const [admin,setAdmin]=useState<typeof import("./political")|null>(null);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{void import("./political").then(m=>setAdmin(m)).catch(()=>undefined);},[]);
  useEffect(()=>{if(!earth)setUnavailable(false);},[earth]);
  const [night, setNight] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [cursor,highlight]=useState(0);
  const [needle,setNeedle] = useState("");
  const [open,setOpen] = useState(false);
  const [destination,setDestination] = useState<{label:string;lat:number;lon:number;port:boolean}|null>(null);
  const [world,setWorld] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  
  const box = useRef<HTMLDivElement>(null);
  const surface=useRef<SVGSVGElement>(null);
  const [view,commit] = useState<View>({x:0,y:VIEW.y,k:1});
  const [moving,setMoving]=useState(false);
  const camera=useRef<View>({x:0,y:VIEW.y,k:1});
  const raf=useRef<number|null>(null);
  const idle=useRef<number|undefined>(undefined);
  // Compose input events on the pending view before the next browser paint.
  const setView=useCallback((update:View|((old:View)=>View))=>{
    const v=camera.current;
    const next=typeof update==="function"?update(v):update;
    if(v.x===next.x&&v.y===next.y&&v.k===next.k)return;
    camera.current=next;
    if(raf.current!==null)return;
    raf.current=requestAnimationFrame(()=>{
      raf.current=null;
      commit(camera.current);
      setMoving(true);
      window.clearTimeout(idle.current);
      idle.current=window.setTimeout(()=>setMoving(false),145);
    });
  },[]);
  useLayoutEffect(()=>()=>{if(raf.current!==null)cancelAnimationFrame(raf.current);raf.current=null;window.clearTimeout(idle.current);},[]);
  const [width,setWidth] = useState(1000);
  const targetH = expanded ? Math.max(550, Math.min(850,width*.82)) : width < 600 ? 428 : Math.max(406,Math.min(width*.445,610));
  const W = world ? WORLD_W : Math.max(185, Math.min(WORLD_W,Math.round(width*VIEW.h/targetH)));
  const px = W/width;
  useLayoutEffect(()=>{const w=box.current?.clientWidth; if(w) setWidth(w);},[]);
  const readout = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width || 1000)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { k } = view; const u = 1 / k; // map units per screen unit at this zoom
  const detail = k >= DETAIL_K;
  const land50 = useDetailedLand(k >= 1.65);
  const land = land50 && k >= 1.65 ? land50 : WORLD_LAND_PATH;
  const scale = px*u;
  const chartId = useId().replace(/:/g, "");
  const interval = (k < 1.8 ? 30 : k < 4 ? 15 : k < 10 ? 5 : k < 24 ? 2 : 1) * 1000 / 360;
  const ocean = night ? "radial-gradient(ellipse at 42% 34%,#103650,#071f35 64%,#051729)" : "linear-gradient(145deg,#d2eef7,#9ccfe7)";
  const ground = night ? "#203e4a" : "#f4f3ea";
  const coast = night ? "#578899" : "#74a7b6";
  const ink = night ? "#f5fbff" : "#102f46";
  const halo = night ? "#0a2031" : "#fcfdfc";
  const selectedContact=contacts.find(c=>c.id===selected);
  const areas = useMemo(()=>SEA_AREAS.map(a=>({label:t(a.name),id:a.id,lat:a.lat,lon:a.lon,port:false})),[t]);
  const options = useMemo(()=>{
    const q=normalizePlace(needle);
    const entries=[...areas, ...PLACES.map(p=>({label:p.name,id:p.id,lat:p.lat,lon:p.lon,port:true}))];
    return entries.filter(a=>normalizePlace(a.label).includes(q) || normalizePlace(a.id.replace(/-/g," ")).includes(q))
      .sort((a,b)=>Number(!b.port && contacts.some(c=>c.id===b.id))-Number(!a.port && contacts.some(c=>c.id===a.id))).slice(0,7);
  },[needle,areas,contacts]);
  const manual=useRef(false);
  const zoomAt = useCallback((factor: number, fx = 0.5, fy = 0.5) => setView((v) => {
    manual.current=true;
    const w = W / v.k, h = VIEW.h / v.k; const mx = v.x + fx * w, my = v.y + fy * h;
    const k2 = clamp(v.k * factor, MIN_K, MAX_K); return fit({ k: k2, x: mx - fx * (W / k2), y: my - fy * (VIEW.h / k2) }, W);
  }), [W,setView]);
  const focus = useCallback((lat: number, lon: number, k2: number) => { const p = project(lat, lon); setView(fit({ k: k2, x: p.x - W / 2 / k2, y: p.y - VIEW.h / 2 / k2 }, W)); }, [W,setView]);
  const regionKey = contacts.map(c=>c.id).sort().join(",");
  const extent = frameRegions([...contacts,...past],W,VIEW.h,width);
  const fitted = extent && extent.k>=1 ? fit(extent,W) : home(W);
  const frame = () => {
    manual.current=false;
    setOpen(false); setNeedle(""); setDestination(null); setWorld(false);
    if(selected) onSelect(selected);
    setView(fitted);
  };
  const clearArea = () => { if(selected) onSelect(selected); setDestination(null); };
  const selectArea = (id:string) => {
    manual.current=false;
    setDestination(null); setOpen(false); setNeedle(""); setWorld(false);
    if(selected!==id) onSelect(id);
    const a=contacts.find(c=>c.id===id);
    if(a) focus(a.lat,a.lon,6.2);
  };
  const go = (a:typeof options[number]) => {
    if(!a.port && contacts.some(c=>c.id===a.id)) { selectArea(a.id); return; }
    clearArea(); setWorld(false); setOpen(false); setNeedle(""); setDestination(a);
    focus(a.lat,a.lon,a.port?16:6.2);
  };
  const reset = () => { manual.current=false;clearArea(); setOpen(false); setNeedle("");setWorld(true);setView(home(WORLD_W)); };
  const lastFrame=useRef<{key:string;width:number}|null>(null);
  const navigationKey=JSON.stringify([world,selected,destination?.label,regionKey,past.length,stableFrame]);
  useLayoutEffect(()=>{
    const previous=lastFrame.current;
    lastFrame.current={key:navigationKey,width:W};
    if(manual.current && previous?.key===navigationKey){
      // A rail transition or a resize changes the viewport, not the user's chosen camera.
      setView(v=>fit({...v,x:v.x+(previous.width-W)/(2*v.k)},W));
      return;
    }
    manual.current=false;
    if (destination) focus(destination.lat,destination.lon,destination.port?16:6.2);
    else if(selectedContact) focus(selectedContact.lat,selectedContact.lon,6.2);
    else if(!stableFrame || world) setView(world?home(W):fitted);
  // New samples, pointer coordinates and freshly constructed contact arrays do not reset the camera.
  },[W,width,navigationKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if(!open)return;
    const dismiss=(e:PointerEvent)=>{if(!search.current?.contains(e.target as Node)) setOpen(false);};
    document.addEventListener("pointerdown",dismiss);
    return ()=>document.removeEventListener("pointerdown",dismiss);
  },[open]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if(!e.deltaY)return;
      const modified=e.ctrlKey||e.metaKey;
      if(!modified && !el.contains(document.activeElement) && Math.abs(e.deltaY)<40 && e.deltaMode===0)return;
      if(!modified && (e.deltaY>0 ? camera.current.k<=MIN_K : camera.current.k>=MAX_K))return;
      e.preventDefault();
      const r=surface.current!.getBoundingClientRect();
      const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?r.height:1);
      const delta=clamp(pixels*(modified ? .009 : .0018),-.42,.42);
      zoomAt(Math.exp(-delta),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean; pinch?: { d: number; v: View; fx: number; fy: number } } | null>(null);
  const down = (e: RPointerEvent) => {
    if(e.pointerType==="mouse"&&e.button!==0)return;
    if(e.pointerType==="mouse") box.current?.focus({preventScroll:true});
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]; const r = surface.current!.getBoundingClientRect();
      drag.current = { x: 0, y: 0, v: camera.current, moved: true, pinch: { d: Math.max(1,Math.hypot(a!.x - b!.x, a!.y - b!.y)), v: camera.current, fx: ((a!.x + b!.x) / 2 - r.left) / r.width, fy: ((a!.y + b!.y) / 2 - r.top) / r.height } };
    } else drag.current = { x: e.clientX, y: e.clientY, v: camera.current, moved: false };
  };
  const move = (e: RPointerEvent) => {
    if (e.pointerType === "mouse") {
      const r = surface.current!.getBoundingClientRect();
      const mx = view.x + ((e.clientX - r.left) / r.width) * (W / view.k), my = view.y + ((e.clientY - r.top) / r.height) * (VIEW.h / view.k);
      if (readout.current) readout.current.textContent = dm(90 - (my / 500) * 180, "N","S",2) + "  " + dm(mx / 1000 * 360 - 180,"E","W",3);
    }
    if (!drag.current || !pointers.current.has(e.pointerId)) return;
    if(e.pointerType==="mouse"&&!(e.buttons&1)){pointers.current.clear();drag.current=null;return;}
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = surface.current!.getBoundingClientRect(); const d = drag.current;
    if (d.pinch && pointers.current.size === 2) {
      manual.current=true;
      const [a, b] = [...pointers.current.values()]; const s = Math.hypot(a!.x - b!.x, a!.y - b!.y) / d.pinch.d;
      const v = d.pinch.v; const k2 = clamp(v.k * s, MIN_K, MAX_K); const mx = v.x + d.pinch.fx * (W / v.k), my = v.y + d.pinch.fy * (VIEW.h / v.k);
      const fx=((a!.x+b!.x)/2-r.left)/r.width,fy=((a!.y+b!.y)/2-r.top)/r.height;
      setView(fit({ k: k2, x: mx - fx * (W / k2), y: my - fy * (VIEW.h / k2) }, W)); return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    manual.current=true;
    if (!d.moved) { d.moved = true; box.current!.setPointerCapture(e.pointerId); }
    setView(fit({ k: d.v.k, x: d.v.x - (dx / r.width) * (W / d.v.k), y: d.v.y - (dy / r.height) * (VIEW.h / d.v.k) }, W));
  };
  const up = (e: RPointerEvent) => {
    if(!pointers.current.delete(e.pointerId))return;
    if(pointers.current.size===1){
      const p=[...pointers.current.values()][0]!;
      drag.current={...p,v:camera.current,moved:true};
    } else if(!pointers.current.size && !drag.current?.moved) drag.current=null;
  };
  const wasDrag = () => !!drag.current?.moved;
  const keys = (e: KeyboardEvent) => {
    if(e.key==="Escape"){frame();return;}
    if(e.key.startsWith("Arrow"))manual.current=true;
    const step = 60 / k;
    if (e.key === "+" || e.key === "=") zoomAt(1.5); else if (e.key === "-") zoomAt(1 / 1.5); else if (e.key === "0") reset();
    else if (e.key === "ArrowLeft") setView((v) => fit({ ...v, x: v.x - step }, W)); else if (e.key === "ArrowRight") setView((v) => fit({ ...v, x: v.x + step }, W));
    else if (e.key === "ArrowUp") setView((v) => fit({ ...v, y: v.y - step }, W)); else if (e.key === "ArrowDown") setView((v) => fit({ ...v, y: v.y + step }, W));
    else return;
    e.preventDefault();
  };
  const pins = useMemo(() => {
    const groups = new Map<string, { lat: number; lon: number; place: string | null; area: string; items: RadarItem[] }>();
    for (const c of contacts) for (const it of c.items ?? []) {
      const key = it.place ? `${it.place}|${it.lat}|${it.lon}` : `area|${c.id}`;
      const g = groups.get(key) ?? { lat: it.place ? it.lat : c.lat, lon: it.place ? it.lon : c.lon, place: it.place, area: c.label, items: [] };
      if (!g.items.some((x) => x.id === it.id)) g.items.push(it); groups.set(key, g);
    }
    return [...groups.values()];
  }, [contacts]);
  const shownRegions = contacts.map(c=>({...c, ...project(c.lat,c.lon)}));
  const screen = (a:{lat:number;lon:number}) => {const p=project(a.lat,a.lon);return {x:(p.x-view.x)/scale,y:(p.y-view.y)/scale};};
  const H=VIEW.h/px;
  // Keep the true regional anchor and move only its badge when two targets overlap.
  const badgePositions=new Map<string,{x:number;y:number}>();
  const shortcuts=width>=1050 && !open && !selectedContact && !destination &&
    !contacts.some(c=>{const p=screen(c);return p.y<78&&p.x>310&&p.x<1000;});
  const occupied=[
    {x:0,y:0,w:Math.min(width-65,shortcuts?1000:327),h:62},
    {x:width-66,y:0,w:66,h:116},
    {x:width-66,y:H-197,w:66,h:197},
    {x:0,y:H-36,w:width,h:36},
  ];
  if(!detail) {
    for(const c of contacts) {
      const a=screen(c);
      if(a.x<0||a.x>width||a.y<0||a.y>H)continue;
      for(const radius of [0,16,30,44,60,78]){
        for(let i=0;i<(radius?12:1);i++){
          const angle=i*Math.PI/6, x=a.x+radius*Math.cos(angle),y=a.y+radius*Math.sin(angle);
          if(!reserveLabel(occupied,{x:x-20,y:y-20,w:40,h:40},width,H))continue;
          badgePositions.set(c.id,{x,y});
          break;
        }
        if(badgePositions.has(c.id))break;
      }
    }
  } else for(const p of pins) {
    const a=screen(p);occupied.push({x:a.x-18,y:a.y-18,w:36,h:36});
  }
  const labels = new Map<string,{dx:number;dy:number;end:boolean}>();
  const addLabel = (p:{lat:number;lon:number},id:string,label:string,d:number)=>{
    const {x,y}=badgePositions.get(id)??screen(p);
    if(x<0||x>width||y<0||y>H) return false;
    const w=label.length*7.2+(d>=16?16:9);
    const positions=[4,-18,25,-35,39].flatMap(dy=>[{dx:d,dy,end:false},{dx:-d,dy,end:true}]);
    if (d>=16 && width> w + 76) {
      // A long area name may only fit directly above or below the point.
      const dx=Math.max(6,Math.min(x-w/2,width-w-69))-x;
      positions.push({dx,dy:-23,end:false},{dx,dy:33,end:false});
    }
    for(const {dx,dy,end} of positions) {
      if(reserveLabel(occupied,{x:x+dx-(end?w:0)+(d>=16?(end?7:-7):0),y:y+dy-(d>=16?15:13),w,h:d>=16?22:18},width,H)){
        labels.set(id,{dx,dy,end});return true;
      }
    }
    return false;
  };
  if(destination) addLabel(destination,"destination",destination.label,18);
  if(!detail) for(const c of contacts) addLabel(c,c.id,c.label,26);
  else pins.forEach((g,i)=>addLabel(g,"pin"+i,g.place??g.area,16+6*Math.sqrt(g.items.length)));
  const ports = !moving && k >= 2.25 ? PLACES.filter(p=>{
    if (destination?.label===p.name || (detail && pins.some(g=>g.place===p.name)))return false;
    const {x,y}=screen(p);
    if(occupied.some(b=>x>b.x-6 && x<b.x+b.w+6 && y>b.y-6 && y<b.y+b.h+6))return false;
    return addLabel(p,"port"+p.id,p.name,7);
  }) : [];
  const countryLabels=moving||k<1.3?[]:admin?.countries.filter(p=>p.rank<=k*1.25 && addLabel(p,"country"+p.id,p.name,1))??[];
  const drawLabel=(id:string,label:string,mini=false)=>{
    const l=labels.get(id);
    if (!l) return null;
    const country=id.startsWith("country");
    const span=label.length*7+14;
    return <g pointerEvents={mini?"none":"all"} transform={`translate(${l.dx} ${l.dy})`}>
      {!mini&&<rect x={l.end?7-span:-7} y={-15} width={span} height={22} rx={6} fill={halo} fillOpacity={.93} stroke={coast} strokeOpacity={.46} />}
      <text textAnchor={l.end?"end":"start"} fill={mini?(night?(country?"#b6d2d7":"#d4e7ed"):"#466371"):ink}
        stroke={halo} strokeWidth={mini?2.3:0} paintOrder="stroke" fontWeight={mini?500:650}
        letterSpacing={country?.65:0} fontSize={country?10:mini?11:12}>{label}</text>
    </g>;
  };
  const centreLat = 90 - ((view.y + VIEW.h / k / 2) / 500) * 180;
  const nmPerPx = (0.36 * 60 * Math.cos((centreLat * Math.PI) / 180)) / ((width / W) * k);
  const barNm = niceNm(nmPerPx); const barPx = barNm / nmPerPx;
  const vb = `${view.x.toFixed(2)} ${view.y.toFixed(2)} ${(W / k).toFixed(2)} ${(VIEW.h / k).toFixed(2)}`;
  const panel = night ? "bg-[#081e30]/95 text-slate-100 border-cyan-100/20" : "bg-white/95 text-slate-800 border-slate-300/80";
  const interactive = night ? "hover:bg-[#174059] hover:text-cyan-200 focus:bg-[#174059] data-[current=true]:bg-[#174059]" : "hover:bg-sky-50 hover:text-sky-800 focus:bg-sky-50 data-[current=true]:bg-sky-100";
  const chrome = panel+" border rounded-xl shadow-[0_3px_14px_#00152235]";
  const btn = "grid size-10 place-items-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 disabled:opacity-50 "+interactive;
  const selection=selectedContact || destination;
  const preview=useRef<HTMLCanvasElement>(null);
  const atlas=useRef<{canvas:HTMLCanvasElement;night:boolean}|null>(null);
  // During a gesture crop a cached coastline instead of tessellating world vectors on each event.
  useLayoutEffect(()=>{
    const canvas=preview.current;
    if(!canvas||!moving)return;
    if(!atlas.current || atlas.current.night!==night){
      const source=document.createElement("canvas");
      source.width=3000;source.height=1500;
      const ctx=source.getContext("2d");if(!ctx)return;
      ctx.scale(3,3);ctx.fillStyle=ground;ctx.strokeStyle=coast;ctx.lineWidth=.28;
      const path=new Path2D(WORLD_LAND_PATH);
      ctx.fill(path);ctx.stroke(path);
      atlas.current={canvas:source,night};
    }
    const w=Math.ceil(width),h=Math.ceil(H);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext("2d");if(!ctx)return;
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(atlas.current.canvas,view.x*3,view.y*3,3*W/view.k,3*VIEW.h/view.k,0,0,w,h);
  },[moving,view,width,W,H,ground,coast,night]);
  const traffic=useMemo(()=>vessels.map(v=>({...project(v.lat,v.lon),course:v.cog!==null&&(v.sog??0)>=.5?v.cog:null})),[vessels]);
  // One projected path, clipped before painting. No per-vessel DOM tree.
  const vesselPath=useMemo(()=>{
    const parts:string[]=[];
    for(const p of traffic){
      const x=(p.x-view.x)/scale,y=(p.y-view.y)/scale;
      if(x< -7||x>width+7||y< -7||y>H+7)continue;
      const X=Math.round(x),Y=Math.round(y);
      if(k<3||moving||p.course===null){
        parts.push(`M${X-1.9} ${Y}a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0Z`);
      }else{
        const a=p.course*Math.PI/180,dx=Math.sin(a),dy=-Math.cos(a);
        parts.push(`M${X+dx*6} ${Y+dy*6}l${-10*dx+2.6*dy} ${-10*dy-2.6*dx}l${-5.2*dy} ${5.2*dx}Z`);
      }
    }
    return parts.join("");
  },[traffic,view,scale,width,H,k,moving]);
  return <div className="relative isolate overflow-hidden" style={{background:ocean}} onKeyDown={e=>{if(e.key==="Escape") { if (open) setOpen(false); else setExpanded(false); }}}>
    <div ref={box} tabIndex={0} onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onPointerLeave={() => {if(readout.current)readout.current.textContent=L.hint;}}
      onDoubleClick={e=>{const r=surface.current!.getBoundingClientRect();zoomAt(2,(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);}}
      className="relative cursor-grab select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 active:cursor-grabbing"
      style={{height:world ? Math.max(330,H) : H,touchAction:"none"}}>
      <canvas ref={preview} aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 w-full -translate-y-1/2" style={{height:H,visibility:moving?"visible":"hidden"}}/>
      <svg ref={surface} viewBox={vb} style={{height:H}} className="absolute inset-x-0 top-1/2 block w-full -translate-y-1/2" role="group" aria-label={ariaLabel}>
        {!moving&&<>
          <defs>
            <pattern id={chartId+"-grid"} width={interval} height={interval} patternUnits="userSpaceOnUse">
              <path d={`M0 ${interval}V0H${interval}`} fill="none" stroke={night?"#93d3ec":"#287698"} strokeOpacity=".19" strokeWidth={1.35*scale}/>
            </pattern>
            <path id={chartId+"-shore"} d={land} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </defs>
          {!earth&&<g pointerEvents="none">
            <rect width="1000" height="500" fill={`url(#${chartId}-grid)`}/>
            <use href={"#"+chartId+"-shore"} fill="none" stroke={night?"#31b8d7":"#f5fcff"} opacity={night?.11:.32} strokeWidth={9}/>
          </g>}
          <use href={"#"+chartId+"-shore"} stroke={coast} strokeWidth={1.05} fill={ground}/>
        </>}
        <g aria-hidden="true" pointerEvents="none">
          {earth&&!unavailable&&<image x={0} y={0} width={1000} height={500} preserveAspectRatio="none" opacity={night?.65:.92} onError={()=>setUnavailable(true)}
            href="https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&amp;VERSION=1.1.1&amp;REQUEST=GetMap&amp;LAYERS=BlueMarble_ShadedRelief_Bathymetry&amp;STYLES=&amp;SRS=EPSG:4326&amp;BBOX=-180,-90,180,90&amp;WIDTH=2048&amp;HEIGHT=1024&amp;FORMAT=image/jpeg"/>}
          {!moving&&admin&&<path d={admin.borders} fill="none" stroke={earth?"#dce4ef":night?"#597582":"#b3bcb8"} strokeOpacity={night?.67:.85} strokeWidth={.9} vectorEffect="non-scaling-stroke" />}
          {countryLabels.map(p=>{const a=project(p.lat,p.lon);return <g key={p.id} opacity={earth?1:.75} transform={`translate(${a.x} ${a.y}) scale(${scale})`}>{drawLabel("country"+p.id,p.name,true)}</g>;})}
          {density && shownRegions.map(c=><g key={c.id} transform={`translate(${c.x} ${c.y}) scale(${scale})`}>{[1,.76,.53,.34].map((r,i)=><circle key={i} r={(26+Math.min(74,16*Math.sqrt(c.count)))*r} fill={["#00c6ba","#fbca40","#ff912c","#ed3435"][i]} opacity={.22+i*.055}/>)}</g>)}
          {ports.map(p=>{ const a=project(p.lat,p.lon);return <g key={p.id} transform={`translate(${a.x} ${a.y}) scale(${scale})`}><circle r={2.7} fill={night?"#9ac1d7":"#748f94"} stroke={halo} strokeWidth={1.2}/>{drawLabel("port"+p.id,p.name,true)}</g>; })}
        </g>
      {vesselPath && <path aria-hidden="true" pointerEvents="none" data-ais-layer="" transform={`translate(${view.x} ${view.y}) scale(${scale})`} d={vesselPath} fill={night?"#51f4df":"#00617c"} stroke={night?"#06202b":"#e9ffff"} strokeWidth={.65} fillOpacity={1}/>} 
      {/* Past incidents (public sources): hollow diamonds; year and title appear when zoomed in */}
      {past.map((p) => {
        const c = project(p.lat, p.lon); const on = selectedPast === p.id; const s = (on ? 10 : 7) * scale;
        return <g key={p.id} role="button" tabIndex={0} aria-label={`${p.year}: ${p.title}`} className="cursor-pointer focus-visible:outline-2"
          onClick={() => { if (!wasDrag()) onOpenPast?.(p.id); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenPast?.(p.id); } }}>
          <circle cx={c.x} cy={c.y} r={14 * scale} fill="transparent" />
          <rect x={c.x - s} y={c.y - s} width={2 * s} height={2 * s} transform={`rotate(45 ${c.x} ${c.y})`} fill="#04121a" fillOpacity={0.85} stroke="#e6c27a" strokeOpacity={on ? 1 : 0.8} strokeWidth={(on ? 2 : 1.2) * scale} />
          <rect x={c.x - s * 0.42} y={c.y - s * 0.42} width={s * 0.84} height={s * 0.84} transform={`rotate(45 ${c.x} ${c.y})`} fill={p.color} />
          {(detail || on) && <text x={c.x + 9 * scale} y={c.y + 3 * scale} fontSize={11 * scale} stroke="#04121a" strokeWidth={2.4 * scale} paintOrder="stroke" className="pointer-events-none fill-[#f1dcae]">
            <tspan className="font-mono" fontWeight={700}>{p.year}</tspan>{k >= 8 || on ? ` · ${short(p.title, 38)}` : ""}</text>}
          <title>{`${p.year} · ${p.title}`}</title>
        </g>;
      })}

        {!detail && shownRegions.map(c=>{
          const p=badgePositions.get(c.id)??screen(c), anchor=screen(c);
          const dx=anchor.x-p.x,dy=anchor.y-p.y;
          return <g key={c.id} tabIndex={0} role="button" aria-label={`${c.label}: ${c.count}`}
          className="group cursor-pointer" transform={`translate(${view.x+p.x*scale} ${view.y+p.y*scale}) scale(${scale})`}
          onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();selectArea(c.id);}}}
          onClick={()=>{if(!wasDrag())selectArea(c.id);}}>
          {Math.hypot(dx,dy)>19 && <>
            <path d={`M0 0L${dx} ${dy}`} stroke={ink} strokeWidth={1.2} opacity={.8}/>
            <circle cx={dx} cy={dy} r={3} fill={c.color} stroke={ink}/>
          </>}
          {labels.has(c.id) && (() => {
            const l=labels.get(c.id)!;
            const start=l.dx-(l.end?c.label.length*7:0);
            const left=Math.min(0,start), top=Math.min(-16,l.dy-13);
            return <rect x={left} y={top} width={Math.max(0,start+c.label.length*7)-left} height={Math.max(16,l.dy+5)-top} fill="transparent"/>;
          })()}
          <circle r={22} fill={c.color} opacity={.17} className="group-hover:opacity-40 group-focus:opacity-50"/>
          <circle r={18} fill={halo} stroke={c.color} strokeWidth={1.3} strokeOpacity={.9}/>
          <circle r={14} fill={c.color}/>
          <circle r={13.5} stroke="#fff" strokeOpacity={.32} fill="#071624" fillOpacity={.13}/>
          <text y={4.5} fill="#fff" fontSize={13} fontWeight={750} textAnchor="middle">{c.count}</text>
          {drawLabel(c.id,c.label)}<title>{c.label} · {c.count}</title>
        </g>;})}
        {detail && pins.map((g,i)=>{
          const p=project(g.lat,g.lon);
          return <g key={i} transform={`translate(${p.x} ${p.y}) scale(${scale})`}>
            {g.items.map((it,j)=>{
              const angle=j*2.39996, r=g.items.length===1?0:15*Math.sqrt(.5+j);
              return <g key={it.id} role="link" tabIndex={0} aria-label={it.title} className="cursor-pointer"
                transform={`translate(${r*Math.cos(angle)} ${r*Math.sin(angle)})`}
                onClick={()=>{if(!wasDrag())onOpenItem?.(it.id);}} onKeyDown={e=>{if(e.key==="Enter")onOpenItem?.(it.id);}}>
                <circle r="13" fill="transparent"/>
                {it.place?<circle r="9" stroke="#fff" strokeWidth="2" fill={it.color}/>:<circle r="10" stroke={it.color} strokeDasharray="4 2" strokeWidth="3" fill={halo}/>}
                <circle r="3" fill={it.place?"#fff":it.color}/><title>{it.place||g.area} · {it.title}</title>
              </g>;
            })}
            {drawLabel("pin"+i,g.place??g.area)}
          </g>;
        })}
        {destination && <g pointerEvents="none" transform={`translate(${project(destination.lat,destination.lon).x} ${project(destination.lat,destination.lon).y}) scale(${scale})`}>
          <circle r="13" stroke="#2563eb" fill="#2563eb" fillOpacity=".14"/><circle r="6" fill="#2563eb" stroke="#fff" strokeWidth="2"/>{drawLabel("destination",destination.label)}
        </g>}
      </svg>
    </div>
      {shortcuts&&<div className={"absolute left-[336px] right-auto top-3 hidden max-w-[calc(100%-410px)] divide-x divide-slate-400/20 overflow-hidden xl:flex "+chrome}>
      {areas.filter(a=>["baltic","black-sea","east-med","red-sea"].includes(a.id)).map(a=><button type="button" key={a.id} onClick={()=>go(a)} className={"min-h-10 px-3 text-xs font-medium "+interactive}>{a.label}</button>)}
    </div>}
    <div ref={search} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} className="absolute left-3 top-3 z-20 w-[min(310px,calc(100%-78px))]">
        <form className={"flex items-center gap-2 px-3 focus-within:ring-2 focus-within:ring-cyan-500 "+chrome}
        onSubmit={e=>{e.preventDefault();const option=options[cursor]??options[0];if(option)go(option);}}>
        <Search className="size-[18px] shrink-0 text-cyan-500"/>
        <input aria-label={t("Find a sea area or port")} autoComplete="off" placeholder={t("Find a sea area or port")} value={needle}
          onFocus={()=>{setOpen(true);highlight(0);}} onClick={()=>setOpen(true)} onChange={e=>{highlight(0);setOpen(true);setNeedle(e.target.value);}}
          onKeyDown={e=>{
            if(e.key==="Escape"){e.preventDefault();setOpen(false);highlight(0);return;}
            if((e.key!=="ArrowDown"&&e.key!=="ArrowUp")||!options.length)return;
            e.preventDefault();setOpen(true);
            const next=(cursor+(e.key==="ArrowDown"?1:-1)+options.length)%options.length;
            highlight(next);
            requestAnimationFrame(()=>search.current?.querySelectorAll<HTMLElement>("[data-place]")[next]?.scrollIntoView({block:"nearest"}));
          }}
          className="h-10 min-w-0 flex-1 border-0 bg-transparent text-[16px] text-inherit outline-none placeholder:text-[13px] placeholder:text-slate-400 sm:text-sm"/>
        {(needle||open)&&<button type="button" aria-label={t("Close")} onClick={()=>{setOpen(false);setNeedle("");}}><X className="size-4"/></button>}
      </form>
      {open&&<div className={"mt-1.5 max-h-[235px] overflow-auto py-1 "+chrome}>
        {options.map((a,i)=><button type="button" data-place={a.id} data-current={i===cursor} key={a.id} onClick={()=>go(a)} className={"flex min-h-10 w-full items-center gap-2 px-3 py-2 text-left text-[13px] "+interactive}>
          <MapPin className="size-4 shrink-0 text-cyan-500"/>{a.label}
          {!a.port && <span className="ml-auto text-xs opacity-75">{contacts.find(c=>c.id===a.id)?.count}</span>}
        </button>)}
        {!options.length&&<div className="px-4 py-3 text-sm">{t("No matching area or port")}</div>}
      </div>}
    </div>
    <div className={"absolute right-3 top-3 grid divide-y divide-slate-400/20 overflow-hidden "+chrome}>
      {([[night?t("Day map"):t("Night map"),night?Sun:Moon,()=>setNight(!night)],[expanded?t("Reduce map"):t("Expand map"),expanded?Minimize2:Maximize2,()=>{setExpanded(!expanded);setWorld(false);}]] as const).map(([label,Icon,action])=><button type="button" className={btn} key={label} aria-label={label} title={label} onClick={action}><Icon className="size-[18px]"/></button>)}
    </div>
    <div className={"absolute bottom-4 right-3 grid divide-y divide-slate-400/20 overflow-hidden "+chrome}>
      <button type="button" className={btn} title={t("World view")} aria-label={t("World view")} onClick={reset}><Globe2 className="size-[18px]"/></button>
      <button type="button" className={btn} title={t("Fit reported areas")} aria-label={t("Fit reported areas")} onClick={frame}><Scan className="size-[18px]"/></button>
      <div className="grid divide-y divide-slate-400/20">
        <button type="button" className={btn+" !rounded-none"} aria-label={L.zoomIn} title={L.zoomIn} disabled={k>=MAX_K} onClick={()=>{zoomAt(1.55);}}><Plus className="size-5"/></button>
        <button type="button" className={btn+" !rounded-none"} aria-label={L.zoomOut} title={L.zoomOut} disabled={k<=MIN_K} onClick={()=>zoomAt(1/1.55)}><Minus className="size-5"/></button>
      </div>
    </div>
    {selection && !open && <div className={"absolute bottom-10 left-3 w-[min(310px,calc(100%-80px))] p-3 "+chrome}>
      <div className="flex items-center gap-2 font-semibold"><MapPin className="size-4 shrink-0 text-cyan-500"/><span className="text-sm">{selection.label}</span>
        <button type="button" className="ml-auto rounded-lg p-1 hover:bg-slate-400/20" aria-label={t("Close")} onClick={frame}><X className="size-4"/></button></div>
      {selectedContact&&<p className="mt-1 text-[11px] font-medium opacity-75">{selectedContact.count===1?t("1 report · approximate area"):t("{n} reports · approximate area",{n:selectedContact.count})}</p>}
      {selectedContact && <div className="mt-1 max-h-[112px] divide-y divide-slate-400/20 overflow-auto">{selectedContact.items?.map(it=><button type="button" key={it.id} onClick={()=>onOpenItem?.(it.id)} className="block w-full py-2 text-left text-[12.5px] leading-snug text-inherit hover:underline"><span className="mb-1 block text-[11px] font-medium opacity-75">{[it.stamp,it.source,it.place].filter(Boolean).join(" · ")}</span>{it.title}</button>)}</div>}
    </div>}
    <div className={"pointer-events-none absolute bottom-2 left-3 right-16 flex w-fit max-w-[calc(100%-84px)] items-center gap-3 px-3 py-1.5 text-[10px] "+chrome}>
      <span className="truncate  font-medium">{earth?(unavailable?t("Satellite unavailable · vector map"):"NASA Blue Marble"):hud}</span>
      {!world&&<span className="shrink-0  text-center tabular-nums">{barNm} nm<span className="block h-1 border-x border-b border-current" style={{width:Math.round(barPx)}}/></span>}
      <span ref={readout} className="hidden  md:block">{L.hint}</span>
    </div>
  </div>;
}
