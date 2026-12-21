import { isMemberView } from "@/lib/accessMode";
import { useT } from "@/lib/i18n";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LAYER_TONE } from "@/components/feed/FeedSidebar";
import { PageHeader } from "@/components/PageHeader";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useWatch } from "@/components/Watch";
import { vesselTypes,type VesselType } from "@/lib/watch";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent as RWheelEvent } from "react";
import { Info, AlertTriangle, Box, Download, Expand, Network, RotateCcw, FileJson, FileSpreadsheet, Maximize2, Minus, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { fetchComponents, fetchEdges, fetchExtractions, fetchMeta, fetchReportsLite, fetchReviews, latestByReport, type EdgeRow, type ExtractionRow } from "@/lib/data";
import { threatComponents, type Component } from "@/lib/analysis";
import { reportGaps } from "@/lib/useFeed";
import { memoBySnapshot } from "@/lib/memo";
import { ARCH_TEMPLATE, importArchitecture, importKnownThreats, parseArchitecture, parseKnownThreats, type ArchitectureJson, type ArchLayer } from "@/lib/architecture";
import { useNovelty } from "@/lib/useNovelty";
import { Button } from "@/components/ui/button";
import { Badge, Mono, Skeleton } from "@/components/Flag";
import { cn } from "@/lib/utils";
import { download } from "@/lib/download";
import { FLOW_COLORS, FLOW_LABEL, hasWebGL, type FlowType } from "@/components/ship/layout";
import { useIsDark } from "@/lib/useIsDark";
import { useNewIntel } from "@/components/FeedDigest";
import { exportShipPng, IntelReplay, ItemPicker, LiveTicker, useIntelOnShip, useLiveIntel } from "@/components/ship/IntelOnShip";
import { useIsPhone } from "@/lib/useIsPhone";
import { lazyChunk } from "@/lib/lazyChunk";

const ShipScene = lazyChunk(() => import("@/components/ship/ShipScene"));

export const Route = createFileRoute("/_authenticated/architecture")({
  head: () => ({
    meta: [
      { title: "Ship architecture — Maribly" },
      { name: "description", content: "The reference autonomous ship in 3D, with the risk in the reference threat model and the news mapped onto it." },
      { property: "og:title", content: "Ship architecture — Maribly" },
      { property: "og:description", content: "The reference autonomous ship in 3D, with the risk in the reference threat model and the news mapped onto it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { item?: string } => (typeof s["item"] === "string" && /^[0-9a-f-]{36}$/.test(s["item"]) ? { item: s["item"] } : {}),
  component: Architecture,
});

function layerHeading(layer:string, name:string) {
  const role:Record<string,string> = {"Layer 1":"Physical systems","Layer 2":"Decision-making","Layer 3":"Decision support"};
  return `${layer} · ${layer===name?role[layer]??"Systems":name}`;
}
function groupHeading(label:string) {
  const split = label.length>27 ? label.lastIndexOf(" ",27) : -1;
  return split<0?[label]:[label.slice(0,split),label.slice(split+1)];
}
const THRESHOLD = 6.37;
const W = 168, H = 56, COL_W = 196, GY = 14, TOP = 70, PAD = 16;

type Col = { key: string; layer: string; label: string; ids: string[] };
function columns(cs: Component[], layers: ArchLayer[]): Col[] {
  const cols: Col[] = [];
  for (const c of cs) {
    const groupKey = /^\d+\.\d+\.\d+$/.test(c.id) ? c.id.split(".").slice(0, 2).join(".") : c.layer;
    const key = `${c.layer}::${groupKey}`;
    let col = cols.find((x) => x.key === key);
    if (!col) {
      const layer = layers.find((l) => l.id === c.layer);
      const g = layer?.groups?.find((x) => x.startsWith(groupKey + " "));
      col = { key, layer: c.layer, label: g ?? (groupKey === c.layer ? layer?.name ?? c.category ?? c.layer : `${groupKey} ${c.category ?? ""}`), ids: [] };
      cols.push(col);
    }
    col.ids.push(c.id);
  }
  return cols;
}
function layout(cols: Col[]) {
  const pos = new Map<string, { x: number; y: number }>();
  const rows = Math.max(1, ...cols.map((c) => c.ids.length));
  cols.forEach((col, ci) => col.ids.forEach((id, i) => pos.set(id, { x: PAD + ci * COL_W + (COL_W - W) / 2, y: TOP + i * (H + GY) })));
  return { pos, width: PAD * 2 + cols.length * COL_W, height: TOP + rows * (H + GY) + PAD };
}

function reach(start: string, edges: EdgeRow[], dir: "down" | "up") {
  const out = new Set<string>(); const q = [start];
  while (q.length) { const n = q.shift()!; for (const e of edges) { const [f, t] = dir === "down" ? [e.from_id, e.to_id] : [e.to_id, e.from_id]; if (f === n && !out.has(t)) { out.add(t); q.push(t); } } }
  return out;
}

const shipHits = memoBySnapshot((rows: ExtractionRow[]) => {
    const m = new Map<string, { direct: number; downstream: number }>();
    for (const e of latestByReport(rows).values()) {
      const threat = threatComponents(e.validated);
      for (const d of e.validated.direct_components.filter((d) => d.confidence >= 0.6 && threat.has(d.component_id))) { const h = m.get(d.component_id) ?? { direct: 0, downstream: 0 }; h.direct++; m.set(d.component_id, h); }
      for (const p of e.propagation.filter((p) => threat.has(p.from_component_id))) { const h = m.get(p.component_id) ?? { direct: 0, downstream: 0 }; h.downstream++; m.set(p.component_id, h); }
    }
    return m;
  });

function Architecture() {
  const qc = useQueryClient();
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const edgeQ = useQuery({ queryKey: ["edges"], queryFn: fetchEdges });
  const reports = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite });
  const ex = useQuery({ queryKey: ["extractions"], queryFn: fetchExtractions });
  const reviews = useQuery({ queryKey: ["reviews"], queryFn: fetchReviews });
  const imported = useQuery({ queryKey: ["meta", "architecture_import"], queryFn: () => fetchMeta("architecture_import") });
  const baselineMeta = useQuery({ queryKey: ["meta", "baseline_import"], queryFn: () => fetchMeta("baseline_import") });
  const nov = useNovelty();
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [mode, setMode] = useState<"cti" | "risk">("cti");
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [tab, setTab] = useState<"ship" | "graph">("ship");
  const [rotate,setRotate]=useState(false);
  const [showTools,openTools]=useState(false);
  const [partSearch,searchParts]=useState("");
  const [section,setSection]=useState("all");
  const {watch}=useWatch();
  const [deck,setDeck]=useState<VesselType|null>(null);
  const [lighting,setLighting]=useState<"auto"|"day"|"night">("auto");
  const [economy,setEconomy]=useState(false);
  const tr = useT();
  const [webgl, setWebgl] = useState(true);
  const [shown, setShown] = useState(new Set(["1", "2", "3"]));
  const [labels, setLabels] = useState(false);
  const [docked, setDocked] = useState(false);
  // Deck style: flat plates (default) or holographic hull copies; remembered in this browser.
  const [ghost, setGhost] = useState(false);
  useEffect(() => { try { setGhost(localStorage.getItem("deck-style") === "ghost"); } catch { /* storage unavailable */ } }, []);
  const toggleGhost = (v: boolean) => { setGhost(v); try { localStorage.setItem("deck-style", v ? "ghost" : "plates"); } catch { /* storage unavailable */ } };
  const phone = useIsPhone();
  const { item: attackReport = "" } = Route.useSearch();
  const navigate = useNavigate({ from: "/architecture" });
  const setAttackReport = (id: string) => { navigate({ search: id ? { item: id } : {}, replace: true }); if (id) { setTab("ship"); setLive(false); } };
  const [live, setLive] = useState(false);
  const [liveDays, setLiveDays] = useState(7);
  const [resetKey, setResetKey] = useState(0);
  const shipBox = useRef<HTMLDivElement>(null);
  const [fsFallback, setFsFallback] = useState(false);
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const f = () => setIsFs(!!document.fullscreenElement); document.addEventListener("fullscreenchange", f);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setFsFallback(false); }; window.addEventListener("keydown", k);
    return () => { document.removeEventListener("fullscreenchange", f); window.removeEventListener("keydown", k); };
  }, []);
  useEffect(()=>{
    if(!fsFallback)return;
    const prev=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=prev;};
  },[fsFallback]);
  async function toggleFullscreen() {
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (fsFallback) { setFsFallback(false); return; }
    try { if (!document.fullscreenEnabled || !shipBox.current?.requestFullscreen) throw new Error("no fs"); await shipBox.current.requestFullscreen(); }
    catch { setFsFallback(true); } // iframe without allowfullscreen → expand to cover the viewport
  }
  const dark = useIsDark();
  // Phones get the compact 3D ship too; the layered graph is only the no-WebGL fallback.
  useEffect(() => {
    const ok=hasWebGL();
    setWebgl(ok);
    const device=navigator as Navigator & {deviceMemory?:number;connection?:{saveData?:boolean}};
    if(!ok||(!attackReport&&(device.connection?.saveData||(device.deviceMemory??8)<=2)))setTab("graph");
  }, [attackReport]);
  useEffect(()=>{if(attackReport){setSection("all");setShown(new Set(["1","2","3"]));setSel(null);}},[attackReport]);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cs = useMemo(()=>comps.data??[],[comps.data]);
  const layers = useMemo(() => (imported.data?.["layers"] as ArchLayer[] | undefined) ?? [], [imported.data]);
  const edges = useMemo<EdgeRow[]>(() => {
    if (edgeQ.data?.length) return edgeQ.data;
    const ids = new Set(cs.map((c) => c.id)); const m = new Map<string, EdgeRow>();
    for (const c of cs) { c.downstream.forEach((d) => ids.has(d) && m.set(`${c.id}>${d}`, { from_id: c.id, to_id: d, relation: "", notes: "" })); c.upstream.forEach((u) => ids.has(u) && m.set(`${u}>${c.id}`, { from_id: u, to_id: c.id, relation: "", notes: "" })); }
    return [...m.values()];
  }, [edgeQ.data, cs]);
  const cols = useMemo(() => columns(cs, layers), [cs, layers]);
  const L = useMemo(() => layout(cols), [cols]);

  const fit = useCallback(() => {
    const el = box.current; if (!el || !cs.length) return;
    const { width, height } = el.getBoundingClientRect();
    const k = Math.min(width / L.width, height / L.height, 1.4);
    setView({ k, x: (width - L.width * k) / 2, y: (height - L.height * k) / 2 });
  }, [L, cs.length]);
  useEffect(() => {
    fit(); const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => fit()); ro.observe(el); return () => ro.disconnect();
  }, [fit, sel]);

  const hits = shipHits(ex.data ?? []);
  const maxHeat = Math.max(1, ...[...hits.values()].map((h) => h.direct * 2 + h.downstream));
  const maxRisk = Math.max(0.001, ...cs.map((c) => c.risk_summary?.max_residual_risk ?? 0));

  const focus = hover ?? sel;
  const related = useMemo(() => focus ? { down: reach(focus, edges, "down"), up: reach(focus, edges, "up") } : null, [focus, edges]);

  const findings = useMemo(() => {
    if (!nov) return [];
    return reportGaps(ex.data ?? [], reports.data ?? [], reviews.data ?? [], nov);
  }, [nov, ex.data, reports.data, reviews.data]);

  const detail = useMemo(() => {
    if (!sel) return [];
    const byId = new Map(reports.data?.map(r => [r.id, r]));
    const byReport = new Map<string, typeof findings>();
    for (const f of findings) if (f.component_id === sel) {
      const group = byReport.get(f.report.id);
      if (group) group.push(f);
      else byReport.set(f.report.id, [f]);
    }
    const out: { reportId: string; title: string; kind: "direct" | "downstream"; path?: string[]; confidence?: number; counts: Record<string, number>; ttps: { id: string; status?: string | undefined }[] }[] = [];
    for (const e of latestByReport(ex.data ?? []).values()) {
      const r = byId.get(e.report_id); if (!r) continue;
      const fs = byReport.get(e.report_id) ?? [];
      const counts = { ALREADY_MODELLED: 0, COVERED_BY_EQUIVALENT: 0, NEW_FOR_COMPONENT: 0, NEW_TO_MODEL: 0 } as Record<string, number>;
      fs.forEach((f) => counts[f.novelty]!++);
      const ttps = fs.map((f) => ({ id: f.ttp.id, status: f.ttp.status }));
      const d = e.validated.direct_components.find((x) => x.component_id === sel);
      if (d) out.push({ reportId: r.id, title: r.title, kind: "direct", confidence: d.confidence, counts, ttps });
      const p = e.propagation.find((x) => x.component_id === sel);
      if (p) out.push({ reportId: r.id, title: r.title, kind: "downstream", path: p.path, counts, ttps });
    }
    return out;
  }, [sel, ex.data, reports.data, findings]);

  const newIntel = useNewIntel();
  const pulse = useMemo(() => new Set(findings.filter((f) => f.review !== "reject" && (f.novelty === "NEW_TO_MODEL" || f.novelty === "NEW_FOR_COMPONENT")).map((f) => f.component_id)), [findings]);
  const colorOf = useCallback((id: string) => {
    const c = cs.find((x) => x.id === id); const h = hits.get(id);
    if (mode === "risk") { const r = (c?.risk_summary?.max_residual_risk ?? 0) / maxRisk; return r <= 0 ? "#3d6f86" : `hsl(${Math.round(170 - r * 165)}, 85%, ${Math.round(55 + r * 5)}%)`; }
    if (!h) return "#3fb8c4";
    const heat = (h.direct * 2 + h.downstream) / maxHeat;
    return h.direct ? `hsl(8, 90%, ${Math.round(52 + heat * 10)}%)` : `hsl(38, 95%, ${Math.round(52 + heat * 8)}%)`;
  }, [cs, hits, mode, maxHeat, maxRisk]);
  const intelState = useIntelOnShip({ itemId: attackReport, ex: ex.data ?? [], reports: reports.data ?? [], edges });
  const liveIntel = useLiveIntel(intelState, ex.data ?? [], liveDays);
  const areas=useMemo(()=>[
    {key:"all",title:tr("Whole ship"),prefix:/^/,first:""},
    {key:"bridge",title:tr("Bridge"),prefix:/^1\.[34]\./,first:"1.3.1"},
    {key:"engine",title:tr("Engine room"),prefix:/^1\.2\./,first:"1.2.1"},
    {key:"radio",title:tr("Communications"),prefix:/^1\.1\./,first:"1.1.3"}
  ],[tr]);
  const activeSection=attackReport||live?"all":section;
  const shipNodes = useMemo(() => cs.map(c=>({id:c.id,name:c.name})),[cs]);
  const sectionNodes=useMemo(()=>shipNodes.filter(c=>(areas.find(a=>a.key===activeSection)??areas[0]!).prefix.test(c.id)),[areas,shipNodes,activeSection]);
  const partMatches=sectionNodes.filter(n=>(n.id+" "+n.name).toLowerCase().includes(partSearch.trim().toLowerCase()));
  function selectPart(id:string){
    setSel(id||null);
    if(id)setShown(prev=>new Set([...prev,id.split(".")[0]!]));
    searchParts("");
    if(id&&phone)openTools(false);
  }
  const chooseSection=(key:string)=>{
    searchParts("");
    const a=areas.find(x=>x.key===key)!;
    setSection(key);
    setShown(new Set(key==="all"?["1","2","3"]:["1"]));
    setSel(key==="all"?null:cs.find(c=>c.id===a.first)?.id??cs.find(c=>a.prefix.test(c.id))?.id??null);
    if(key==="all")setResetKey(v=>v+1);
  };
  const toggleLayer = (l: string) => setShown((s) => { const n = new Set(s); if (n.has(l)) n.delete(l); else n.add(l); return n; });

  const knownForSel = useMemo(() => (nov?.known ?? []).filter((k) => k.component_id === sel).sort((a, b) => (b.max_residual_risk ?? 0) - (a.max_residual_risk ?? 0)), [nov, sel]);

  const name = (id: string) => cs.find((c) => c.id === id)?.name ?? id;
  useEffect(()=>{setRotate(false);},[sel,attackReport,live]);
  const selected = cs.find((c) => c.id === sel);

  function onWheel(e: RWheelEvent) {
    const k = Math.min(3, Math.max(0.25, view.k * (e.deltaY < 0 ? 1.1 : 0.9)));
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    setView((v) => ({ k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }));
  }
  const onDown = (e: RPointerEvent) => { if ((e.target as Element).closest("[data-node]")) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; (e.currentTarget as Element).setPointerCapture(e.pointerId); };
  const onMove = (e: RPointerEvent) => { const d = drag.current; if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })); };
  const zoom = (f: number) => setView((v) => ({ ...v, k: Math.min(3, Math.max(0.25, v.k * f)) }));

  const layerSpans = useMemo(() => {
    const spans: { layer: string; name: string; start: number; n: number }[] = [];
    cols.forEach((c, i) => { const last = spans[spans.length - 1]; if (last && last.layer === c.layer) last.n++; else spans.push({ layer: c.layer, name: layers.find((l) => l.id === c.layer)?.name ?? c.layer, start: i, n: 1 }); });
    return spans;
  }, [cols, layers]);

  return (
    <div className="page-wide space-y-5">
      {!isMemberView() && !imported.isLoading && !imported.data && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-mismatch/50 bg-mismatch/12 px-4 py-3 text-xs">
          <AlertTriangle className="h-4 w-4 text-mismatch-foreground" />
          <span className="flex-1"><span className="font-semibold">{tr("Placeholder architecture")}</span> — {tr("import your architecture JSON to replace it.")}</span>
        </div>
      )}
      <PageHeader eyebrow={tr("Read")} title={tr("Ship")}
        description={<span className="inline-flex flex-wrap items-center gap-1.5">{String(imported.data?.["architecture"] ?? tr("Ship architecture"))}
          <Tooltip><TooltipTrigger asChild><button aria-label={tr("About this model")} className="hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="text-xs">{tr("{a} components · {b} connections", { a: cs.length, b: edges.length })}{baselineMeta.data ? ` · ${tr("threat model {n} rows (expected threats, not findings)", { n: String(baselineMeta.data["rows"]) })}` : ""}. {!isMemberView() && tr("Import or export the model in Settings → Data.")}</TooltipContent></Tooltip></span>}
        actions={<>
          <div className="seg-track">
            {([["ship", "Ship 3D", Box], ["graph", "Layered graph", Network]] as const).map(([k, l, I]) => (
              <button key={k} type="button" disabled={k === "ship" && !webgl} title={k === "ship" && !webgl ? tr("WebGL is not available in this browser") : undefined} onClick={() => setTab(k)} aria-pressed={tab === k} className="seg-btn"><I className="h-3.5 w-3.5" />{tr(l)}</button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">{tr("Colour by")}</span>
          <div className="seg-track">
            {(["cti", "risk"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className="seg-btn">{m === "cti" ? tr("Recent news") : tr("Threat model risk")}</button>
            ))}
          </div>
        </>} />

      {tab==="ship"&&phone&&<div className="desk-phone-tools">
        <button type="button" className="desk-action" aria-expanded={showTools} aria-controls="ship-tools" onClick={()=>openTools(!showTools)}>
          {tr("Systems and appearance")} {showTools?"⌃":"⌄"}
        </button>
        {selected&&!showTools&&<button type="button" className="desk-action" onClick={()=>document.getElementById("ship-part-details")?.scrollIntoView({block:"start"})}>{tr("Details")} ↓</button>}
      </div>}
      {tab==="ship"&&<div id="ship-tools" hidden={phone&&!showTools}>
      <details className="group rounded-xl border bg-card px-3 py-2 text-xs"><summary className="cursor-pointer font-medium">{tr("Appearance")} · {tr(deck??watch.vesselType??vesselTypes[0])}</summary><div className="mt-2 flex flex-wrap items-center gap-2">
        <select aria-label={tr("Vessel type")} className="min-h-9 rounded-lg border bg-card px-2" value={deck??watch.vesselType??vesselTypes[0]} onChange={e=>setDeck(e.target.value as VesselType)}>{vesselTypes.map(type=><option key={type} value={type}>{tr(type)}</option>)}</select>
        <div className="seg-track">{([["auto",tr("Local time")],["day",tr("Daylight")],["night",tr("Night")]] as const).map(([v,label])=><button type="button" className="seg-btn" key={v} aria-pressed={lighting===v} onClick={()=>setLighting(v)}>{label}</button>)}</div>
        <label className="inline-flex min-h-9 items-center gap-2"><input type="checkbox" checked={phone||economy} disabled={phone} onChange={e=>setEconomy(e.target.checked)}/>{tr("Lightweight 3D")}</label>
        <span className="text-muted-foreground">{tr("Deck appearance only. All views use the same reference systems.")}</span>
              {phone&&<button type="button" className="desk-action" aria-pressed={rotate} onClick={()=>setRotate(!rotate)}>{tr("Auto rotate")}</button>}
      </div></details>
      {!attackReport&&!live&&<div className="desk-filters desk-ship-tools">
        <div className="seg-track" aria-label={tr("Ship systems")} role="group">
          {areas.map(a=><button key={a.key} type="button" className="seg-btn" aria-pressed={section===a.key} onClick={()=>chooseSection(a.key)}>{a.title}</button>)}
        </div>
        <div className="desk-parts">
          <input type="search" value={partSearch} placeholder={tr("Find a ship system")} aria-label={tr("Find a ship system")}
            onChange={e=>searchParts(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter"&&partMatches[0])selectPart(partMatches[0].id);if(e.key==="Escape")searchParts("");}}/>
          <select className="desk-choice" aria-label={tr("Ship part")} value={partSearch?"":sel??""} onChange={e=>selectPart(e.target.value)}>
          <option value="">{partSearch ? tr("Results")+" ("+partMatches.length+")" : tr("Focus on a system")}</option>
          {partMatches.map(n=><option key={n.id} value={n.id}>{n.id} · {n.name}</option>)}
        </select>
        </div>
        {sel&&<button type="button" className="desk-action" onClick={()=>document.getElementById("ship-part-details")?.scrollIntoView({block:"start"})}>{tr("Details")} ↓</button>}
        {sel&&<Link to="/feed" search={{component:sel}} className="rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium text-primary">{tr("News")} →</Link>}
      </div>}
      </div>}
      <div className="flex flex-col gap-4 2xl:flex-row">
        <div className="card-surface relative min-w-0 flex-1 overflow-hidden">
          {tab === "ship" && !comps.isLoading ? (<>
            <div ref={shipBox} data-enlarged={fsFallback||isFs} className={cn("desk-ship-box flex flex-col bg-background", fsFallback ? "fixed inset-0 z-50" : "relative", fsFallback ? "" : isFs ? "h-full w-full" : "h-[clamp(600px,calc(var(--vh)*100-170px),1100px)] max-sm:min-h-[340px]", !fsFallback && !isFs && (attackReport || live ? "max-sm:h-[calc(var(--vh)*52)]" : "max-sm:h-[calc(var(--vh)*68)]"))}>
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-3 py-2.5 text-xs" aria-label={tr("Ship controls")}>
                <div className="seg-track" role="group" aria-label={tr("Visible layers")}>{["1", "2", "3"].map((l) => <button key={l} aria-pressed={shown.has(l)} onClick={() => toggleLayer(l)} className="seg-btn"><span className="h-2 w-2 rounded-full" style={{ background: shown.has(l) ? LAYER_TONE[l] : "transparent", boxShadow: `inset 0 0 0 1.5px ${LAYER_TONE[l]}` }} />{phone ? `L${l}` : tr("Layer {n}", { n: l })}</button>)}</div>
                {phone ? (
                  <details className="group relative">
                    <summary className="cursor-pointer list-none rounded-md border px-2.5 py-1.5 font-medium">{tr("Options")}</summary>
                    <div className="absolute left-0 z-[60] mt-2 w-[min(86vw,320px)] space-y-3 rounded-lg border bg-popover p-3 shadow-xl">
                      <label className="flex items-center gap-2" title={tr("Tap or hover a part to see its name; this shows all names at once")}><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />{tr("All names")}</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={docked} onChange={(e) => setDocked(e.target.checked)} />{tr("Dock layers")}</label>
                <label className="flex items-center gap-2" title={tr("Show Layers 2 and 3 as holographic copies of the hull instead of flat decks")}><input type="checkbox" checked={ghost} onChange={(e) => toggleGhost(e.target.checked)} />{tr("Holographic decks")}</label>
                      <div className="min-w-0 max-w-64"><ItemPicker s={intelState} value={attackReport} onChange={setAttackReport} /></div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={live} onChange={(e) => { setLive(e.target.checked); if (e.target.checked) setAttackReport(""); }} />{tr("Live news")}</label>
                    </div>
                  </details>
                ) : <>
                <label className="flex items-center gap-2" title={tr("Tap or hover a part to see its name; this shows all names at once")}><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />{tr("All names")}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={docked} onChange={(e) => setDocked(e.target.checked)} />{tr("Dock layers")}</label>
                <label className="flex items-center gap-2" title={tr("Show Layers 2 and 3 as holographic copies of the hull instead of flat decks")}><input type="checkbox" checked={ghost} onChange={(e) => toggleGhost(e.target.checked)} />{tr("Holographic decks")}</label>
                <div className="min-w-[20rem] max-w-[36rem] flex-1"><ItemPicker s={intelState} value={attackReport} onChange={setAttackReport} /></div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={live} onChange={(e) => { setLive(e.target.checked); if (e.target.checked) setAttackReport(""); }} />{tr("Live news")}</label>
                </>}
                <div className="ml-auto flex shrink-0 gap-1">
                  {!phone&&<button type="button" className="desk-action" aria-pressed={rotate} onClick={()=>setRotate(!rotate)}>{tr("Auto rotate")}</button>}
                  <Button size="sm" variant="ghost" aria-label={tr("Reset view")} onClick={() => chooseSection("all")}><RotateCcw className="h-3.5 w-3.5" />{!phone && tr("Reset")}</Button>
                  <Button size="sm" variant="outline" aria-label={tr("Fullscreen")} onClick={toggleFullscreen}><Expand className="h-3.5 w-3.5" />{!phone && (fsFallback || isFs ? tr("Exit fullscreen") : tr("Fullscreen"))}</Button>
                </div>
              </div>
              <div className="relative min-h-0 flex-1 overflow-hidden" data-ship-canvas>
                <Suspense fallback={<Skeleton className="absolute inset-4" />}>
                  <ShipScene rotate={rotate} stopRotation={()=>setRotate(false)} vesselKind={deck??watch.vesselType??vesselTypes[0]} lighting={lighting} section={activeSection} nodes={activeSection==="all"?shipNodes:sectionNodes} edges={edges} colorOf={colorOf} pulse={live ? liveIntel.pulse : pulse} glow={live ? liveIntel.glow : newIntel} labels={labels} layers={shown} docked={docked} deckStyle={ghost ? "ghost" : "plates"} intel={attackReport ? intelState.intel : null}
                    selected={sel} onSelect={setSel} interactive dark={dark} resetKey={resetKey} compact={phone||economy} />
                </Suspense>
              {phone && !attackReport && !live && !sel && <div className="pointer-events-none absolute inset-x-3 bottom-3 z-50 rounded-lg bg-card/80 px-3 py-2 text-center text-[11.5px] text-muted-foreground backdrop-blur-md">{tr("Tap a part of the ship to see what it is. Drag to turn, pinch to zoom.")}</div>}
              <div className={cn("desk-ship-key pointer-events-none absolute bottom-3 right-3 z-50 hidden space-y-1 rounded-lg border border-border/60 bg-card/60 p-2.5 text-[10px] backdrop-blur-md sm:block", attackReport && "!hidden")}>
                {(Object.keys(FLOW_COLORS) as FlowType[]).map((k) => <div key={k} className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: FLOW_COLORS[k] }} />{tr(FLOW_LABEL[k])}</div>)}
                <div className="text-muted-foreground">{live ? tr("Glow = intel in window · pulse = just arrived") : tr("Pulsing = new threat for that part")}</div>
              </div>
              {attackReport && !phone && <IntelReplay s={intelState} ex={ex.data ?? []} onClose={() => setAttackReport("")} onExportPng={() => exportShipPng(shipBox.current, `intel-on-ship-${attackReport.slice(0, 8)}`)} />}
              {live && !attackReport && !phone && <LiveTicker live={liveIntel} windowDays={liveDays} setWindowDays={setLiveDays} onShow={setAttackReport} />}
              </div>
            </div>
            {/* Phones: the item panel and scrubber go below the ship so the 3D view stays visible. */}
            {phone && attackReport && <div className="flex flex-col"><IntelReplay inline s={intelState} ex={ex.data ?? []} onClose={() => setAttackReport("")} onExportPng={() => exportShipPng(shipBox.current, `intel-on-ship-${attackReport.slice(0, 8)}`)} /></div>}
            {phone && live && !attackReport && <LiveTicker inline live={liveIntel} windowDays={liveDays} setWindowDays={setLiveDays} onShow={setAttackReport} />}
          </>) : comps.isLoading ? <Skeleton className="m-4 h-[480px]" /> : (
            <div ref={box} className="chart-grid h-[min(640px,calc(var(--vh)*100-220px))] min-h-[380px] cursor-grab touch-none select-none active:cursor-grabbing" onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)}>
              <svg width="100%" height="100%">
                <defs>
                  {[["arr", "var(--color-muted-foreground)"], ["arr-d", "var(--color-downstream)"], ["arr-u", "var(--color-teal)"]].map(([id, c]) => (
                    <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>
                  ))}
                </defs>
                <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
                  {layerSpans.map((s) => (
                    <g key={s.layer}>
                      <rect x={PAD + s.start * COL_W + 3} y={4} width={s.n * COL_W - 6} height={L.height - 8} rx={12} fill="var(--color-muted)" opacity={0.35} />
                      <text x={PAD + s.start * COL_W + 14} y={22} className="fill-foreground text-[11px] font-semibold">{(() => { const t = layerHeading(s.layer,s.name); const max = Math.floor((s.n * COL_W - 24) / 6.4); return t.length > max ? t.slice(0, max - 1) + "…" : t; })()}<title>{layerHeading(s.layer,s.name)}</title></text>
                    </g>
                  ))}
                  {cols.map((c, i) => (
                    <text key={c.key} x={PAD + i * COL_W + (COL_W - W) / 2} y={42} className="fill-muted-foreground font-mono text-[9.5px]">{groupHeading(c.label).map((line,j)=><tspan key={j} x={PAD+i*COL_W+(COL_W-W)/2} dy={j?12:0}>{line.length>28?line.slice(0,27)+"…":line}</tspan>)}<title>{c.label}</title></text>
                  ))}
                  {edges.map((e) => {
                    const p = L.pos.get(e.from_id), q = L.pos.get(e.to_id); if (!p || !q) return null;
                    const a = e.from_id, b = e.to_id;
                    const sameCol = Math.abs(p.x - q.x) < 5;
                    const x1 = sameCol ? p.x + W : p.x + (q.x > p.x ? W : 0), y1 = p.y + H / 2, x2 = sameCol ? q.x + W : q.x + (q.x > p.x ? 0 : W), y2 = q.y + H / 2;
                    const mx = sameCol ? x1 + 22 + Math.abs(y2 - y1) * 0.08 : (x1 + x2) / 2;
                    const isDown = !!focus && (a === focus || related?.down.has(a)) && (related?.down.has(b) ?? false);
                    const isUp = !!focus && (b === focus || related?.up.has(b)) && (related?.up.has(a) ?? false);
                    const dim = !!focus && !isDown && !isUp;
                    const d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
                    return (
                      <g key={a + ">" + b}>
                        <path d={d} fill="none" stroke={isDown ? "var(--color-downstream)" : isUp ? "var(--color-teal)" : "var(--color-border)"}
                          strokeWidth={isDown || isUp ? 2.25 : 1.4} opacity={dim ? 0.25 : 1} markerEnd={`url(#${isDown ? "arr-d" : isUp ? "arr-u" : "arr"})`} />
                        <path d={d} fill="none" stroke="transparent" strokeWidth={10}><title>{`${name(a)} → ${name(b)}\n${e.relation}${e.notes ? `\n\n${e.notes}` : ""}`}</title></path>
                      </g>
                    );
                  })}
                  {cs.map((c) => {
                    const p = L.pos.get(c.id); if (!p) return null;
                    const h = hits.get(c.id); const risk = c.risk_summary?.max_residual_risk ?? 0;
                    const heat = mode === "cti" ? (h ? (h.direct * 2 + h.downstream) / maxHeat : 0) : risk / maxRisk;
                    const hue = mode === "risk" ? "var(--color-destructive)" : h?.direct ? "var(--color-direct)" : "var(--color-downstream)";
                    const dim = !!focus && focus !== c.id && !related?.down.has(c.id) && !related?.up.has(c.id);
                    return (
                      <g key={c.id} data-node transform={`translate(${p.x},${p.y})`} className="cursor-pointer" opacity={dim ? 0.4 : 1}
                        onClick={() => setSel(c.id)} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)}>
                        <title>{`${c.id} ${c.name}`}</title>
                        <rect width={W} height={H} rx={8} strokeWidth={sel === c.id ? 2 : 1}
                          fill={heat ? `color-mix(in oklch, ${hue} ${Math.round(8 + heat * 40)}%, var(--color-card))` : "var(--color-card)"}
                          stroke={sel === c.id ? "var(--color-primary)" : heat ? hue : "var(--color-border)"} />
                        <foreignObject width={W} height={H}>
                          <div className="flex h-full flex-col justify-between px-2 py-1.5">
                            <div className="line-clamp-2 text-[11px] font-medium leading-tight text-card-foreground">{c.name}</div>
                            <div className="flex items-center justify-between font-mono text-[9.5px] text-muted-foreground">
                              <span className="rounded bg-muted px-1">{c.id}</span>
                              {mode === "cti"
                                ? <span className="flex gap-1">{h?.direct ? <span className="rounded bg-direct/20 px-1 text-direct">{h.direct}D</span> : null}{h?.downstream ? <span className="rounded bg-downstream/25 px-1 text-warning-foreground">{h.downstream}↓</span> : null}</span>
                                : <span className={cn(risk >= THRESHOLD && "font-semibold text-destructive")}>{risk.toFixed(2)}</span>}
                            </div>
                          </div>
                        </foreignObject>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          )}
          {tab === "graph" && <>
          <div className="absolute bottom-3 left-3 flex overflow-hidden rounded-md border bg-card shadow-sm">
            <button className="p-1.5 hover:bg-muted" onClick={() => zoom(1.2)} aria-label={tr("Zoom in")}><Plus className="h-4 w-4" /></button>
            <button className="border-x p-1.5 hover:bg-muted" onClick={() => zoom(1 / 1.2)} aria-label={tr("Zoom out")}><Minus className="h-4 w-4" /></button>
            <button className="p-1.5 hover:bg-muted" onClick={fit} aria-label={tr("Fit to view")}><Maximize2 className="h-4 w-4" /></button>
          </div>
          <div className="pointer-events-none absolute bottom-3 right-3 hidden rounded-md bg-card/80 px-2 py-1 text-[10px] text-muted-foreground sm:block">
            {tr("Hover:")} <span className="text-teal">{tr("feeds into it")}</span> / <span className="text-warning-foreground">{tr("depends on it")}</span> · {tr("lines show how systems connect, not proven attack paths")}
          </div>
          </>}
        </div>

        {selected && (
          <aside id="ship-part-details" className="card-surface scroll-mt-24 w-full shrink-0 self-start overflow-hidden 2xl:w-[400px]">
            <div className="flex items-start justify-between gap-2 border-b p-4">
              <div>
                <h3 className="text-sm font-semibold">{selected.name}</h3>
                <label className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">{tr("Short name")}
                  <input readOnly={isMemberView()} key={selected.id} defaultValue={selected.short_name ?? ""} maxLength={40} aria-label={tr("Short name")} className="h-6 w-40 rounded border bg-card px-1.5 text-foreground"
                    onBlur={async (e) => { const v = e.target.value.trim(); if (v === (selected.short_name ?? "")) return; const { error } = await supabase.from("components").update({ short_name: v }).eq("id", selected.id); if (error) toast.error(error.message); else { toast.success("Short name saved"); qc.invalidateQueries({ queryKey: ["components"] }); } }} /></label>
                <div className="mt-1 flex flex-wrap gap-1"><Mono className="text-muted-foreground">{selected.id}</Mono><Badge>{selected.category || selected.layer}</Badge>
                  {selected.component_class?.primary && <Badge tone="info">{[selected.component_class.primary, selected.component_class.secondary].filter(Boolean).join(" / ")}</Badge>}</div>
              </div>
              <button onClick={() => setSel(null)} className="rounded p-1 hover:bg-muted" aria-label={tr("Close panel")}><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-[calc(var(--vh)*100-200px)] space-y-4 overflow-auto p-4 text-xs">
              <p className="text-muted-foreground">{selected.description}</p>
              <Link to="/component/$id" params={{ id: selected.id }} className="mr-2 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted">{tr("Open component page")}</Link>
              <Link to="/feed" search={{ component: selected.id }} className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium hover:bg-muted">
                {tr("Open feed for {id}", { id: selected.id })}{newIntel.has(selected.id) && <Badge tone="info">{tr("new intel")}</Badge>}
              </Link>
              <Block title={tr("Risk in the reference threat model")}>
                <div className="grid grid-cols-4 gap-2 text-center">
                  {[[tr("Records"), selected.risk_summary?.risk_records], [tr("Threats"), selected.risk_summary?.distinct_threats], [tr("Max risk"), selected.risk_summary?.max_residual_risk?.toFixed(2)], [`> ${THRESHOLD}`, selected.risk_summary?.above_threshold_6_37]].map(([l, v]) => (
                    <div key={String(l)} className="rounded-md border p-1.5"><div className="font-mono text-sm font-semibold">{v ?? "—"}</div><div className="text-[10px] text-muted-foreground">{l}</div></div>
                  ))}
                </div>
              </Block>
              <Block title={tr("Dependencies")}>
                <ul className="space-y-1.5">
                  {edges.filter((e) => e.to_id === selected.id).map((e) => <li key={e.from_id}><span className="text-teal">↑</span> <Mono className="text-[11px]">{e.from_id}</Mono> {name(e.from_id)} <span className="text-muted-foreground">— {e.relation}</span></li>)}
                  {edges.filter((e) => e.from_id === selected.id).map((e) => <li key={e.to_id} title={e.notes}><span className="text-warning-foreground">↓</span> {e.relation} <Mono className="text-[11px]">{e.to_id}</Mono> {name(e.to_id)}</li>)}
                  {!edges.some((e) => e.from_id === selected.id || e.to_id === selected.id) && <li className="text-muted-foreground">{tr("None")}</li>}
                </ul>
              </Block>
              <Block title={`${tr("Mapped CTI reports")} · ${detail.length}`}>
                <div className="space-y-2">
                  {detail.map((d, i) => (
                    <div key={i} className="rounded-md border p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={d.kind === "direct" ? "direct" : "downstream"}>{d.kind === "direct" ? tr("named in the news") : tr("could be affected")}</Badge>
                        {d.confidence !== undefined && <Mono className="text-[11px] text-muted-foreground">{d.confidence.toFixed(2)}</Mono>}
                        {d.confidence !== undefined && d.confidence < 0.6 && <Badge tone="mismatch">{tr("low confidence")}</Badge>}
                      </div>
                      <Link to="/reports/$id" params={{ id: d.reportId }} className="mt-1 block font-medium text-primary hover:underline">{d.title}</Link>
                      <button onClick={() => setAttackReport(d.reportId)} className="mt-1 text-[11px] text-primary hover:underline">{tr("View on ship")}</button>
                      {d.path && <p className="mt-1 font-mono text-[10px] text-muted-foreground">{d.path.join(" → ")}</p>}
                      {d.kind === "direct" && <div className="mt-1.5 flex flex-wrap gap-1">
                        <Badge tone="valid">{tr("{n} modelled", { n: d.counts["ALREADY_MODELLED"] ?? 0 })}</Badge>
                        <Badge tone="downstream">{tr("{n} new for component", { n: d.counts["NEW_FOR_COMPONENT"] ?? 0 })}</Badge>
                        <Badge tone="notfound">{tr("{n} new to model", { n: d.counts["NEW_TO_MODEL"] ?? 0 })}</Badge>
                      </div>}
                    </div>
                  ))}
                  {detail.length === 0 && <p className="text-muted-foreground">{tr("No reports mapped to this component.")}</p>}
                </div>
              </Block>
              <Block title={`${tr("Controls in the reference threat model")} · ${selected.baseline_mitigations?.length ?? 0}`}>
                <ul className="list-disc space-y-0.5 pl-4">{(selected.baseline_mitigations ?? []).map((m) => <li key={m}>{m}</li>)}</ul>
              </Block>
              <Block title={`${tr("In the reference threat model")} · ${knownForSel.length}`}>
                <div className="max-h-64 divide-y overflow-auto rounded-md border">
                  {knownForSel.map((k) => {
                    const r = nov?.resolve(k.framework, k.threat_id);
                    const cur = r?.canonical.split("|")[1];
                    return (
                      <div key={k.framework + k.threat_id} className="flex items-center gap-2 px-2 py-1">
                        <Mono className="w-24 shrink-0 text-[11px]">{cur && cur !== k.threat_id ? <>{cur} <span className="text-muted-foreground">({k.threat_id})</span></> : k.threat_id}</Mono>
                        <span className="min-w-0 flex-1 truncate text-muted-foreground" title={k.consequence}>{k.consequence}</span>
                        {r && !r.resolved && <Badge tone="mismatch">{tr("unresolved legacy id")}</Badge>}
                        <Mono className={cn("text-[11px]", (k.max_residual_risk ?? 0) >= THRESHOLD && "font-semibold text-destructive")}>{k.max_residual_risk?.toFixed(2)}</Mono>
                      </div>
                    );
                  })}
                  {knownForSel.length === 0 && <p className="p-2 text-muted-foreground">{tr("None imported.")}</p>}
                </div>
              </Block>
            </div>
          </aside>
        )}
      </div>
      {!selected && <p className="text-xs text-muted-foreground">{tr("Click a part of the ship to see its risk, what it connects to, its controls, the threats the reference model expects and the related news.")}</p>}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h4 className="mb-2 text-[11.5px] font-medium text-muted-foreground">{title}</h4>{children}</div>;
}
