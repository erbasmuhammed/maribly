import { versionedTitle, arxivEdition } from "@/lib/paperExamples";
import { canExport } from "@/lib/accessMode";
// Controls, replay scrubber, evidence panel and live mode for "Intel on ship". Renders as HTML overlays over the 3D canvas.
import { useT } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, FileJson, ImageDown, Pause, Play, Radio, SkipForward, X } from "lucide-react";
import { latestByReport, type EdgeRow, type ExtractionRow, type Report } from "@/lib/data";
import { fetchFeedItems } from "@/lib/feedData";
import { noveltyFindings, threatComponents } from "@/lib/analysis";
import { buildIntelPath, pathJson, stepCount, type IntelPath } from "@/lib/intelPath";
import { flowHopsFromParts } from "@/lib/pathFlow";
import { whyComponent, whyTechnique } from "@/lib/decision";
import { getCveFacts, type CveFacts } from "@/lib/intel.functions";
import { useNovelty } from "@/lib/useNovelty";
import { download, brandedName } from "@/lib/download";
import { Why } from "@/components/Why";
import { Badge, Mono } from "@/components/Flag";
import { cn } from "@/lib/utils";
import type { ShipIntel } from "./ShipScene";

const fmtDate = (d: string) => d.slice(0, 10);

export function useIntelOnShip({ itemId, ex, reports, edges }: { itemId: string; ex: ExtractionRow[]; reports: Report[]; edges: EdgeRow[] }) {
  const nov = useNovelty();
  const items = useQuery({ queryKey: ["feed_items"], queryFn: fetchFeedItems });
  const [depth, setDepth] = useState(1);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dateOf = useMemo(() => { const m = new Map<string, string>(); for (const i of items.data ?? []) if (i.report_id && !m.has(i.report_id)) m.set(i.report_id, i.published_at ?? i.fetched_at); return m; }, [items.data]);
  const list = useMemo(() => [...latestByReport(ex).keys()].map((id) => reports.find((r) => r.id === id)).filter((r): r is Report => !!r)
    .map((r) => ({ r, date: dateOf.get(r.id) ?? r.published_date ?? r.created_at })).sort((a, b) => b.date.localeCompare(a.date)), [ex, reports, dateOf]);
  // The picker only offers items that actually touch the ship: at least one component backed by security
  // evidence (threatComponents). Repeated titles from different feeds appear once (newest kept).
  const criterionOf = useMemo(() => { const m = new Map<string, string | null>(); for (const i of items.data ?? []) if (i.report_id && !m.has(i.report_id)) m.set(i.report_id, i.triage_criterion ?? null); return m; }, [items.data]);
  const pickList = useMemo(() => {
    const latest = latestByReport(ex); const seen = new Set<string>();
    return list.flatMap((x) => {
      const e = latest.get(x.r.id); if (!e) return [];
      const comps = [...threatComponents(e.validated)].filter((cid) => e.validated.direct_components.some((d) => d.component_id === cid && d.component_known !== false));
      const key = (arxivEdition(x.r.url)?x.r.url!:x.r.title).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!comps.length || seen.has(key)) return [];
      seen.add(key);
      const named = new Set(e.validated.direct_components.filter(d=>d.component_known!==false).map(d=>d.component_id)).size;
      return [{ ...x, named, comps, shared: criterionOf.get(x.r.id) === "technology" }];
    });
  }, [list, ex, criterionOf]);
  const path = useMemo<IntelPath | null>(() => {
    const e = latestByReport(ex).get(itemId); const it = list.find((x) => x.r.id === itemId); if (!e || !it || !nov) return null;
    return buildIntelPath(e, it.r, edges, noveltyFindings(e.validated, [], nov.idx, nov.resolve, nov.equiv, true), depth, it.date);
  }, [ex, itemId, list, nov, edges, depth]);
  const total = path ? stepCount(path) : 0;
  useEffect(() => { setStep(path?.direct.length ? total - 1 : 0); setPlaying(false); }, [path?.reportId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!playing) return; const t = setTimeout(() => { if (step >= total - 1) setPlaying(false); else setStep((s) => s + 1); }, 3200); return () => clearTimeout(t); }, [playing, step, total]);

  const cveIds = useMemo(() => [...new Set(path?.direct.flatMap((d) => d.cves) ?? [])].slice(0, 20), [path]);
  const facts = useServerFn(getCveFacts);
  const cveQ = useQuery({ queryKey: ["cve_facts", cveIds.join(",")], queryFn: () => facts({ data: { ids: cveIds } }), enabled: cveIds.length > 0, staleTime: 3_600_000 });
  const factOf = useMemo(() => new Map((cveQ.data ?? []).map((f) => [f.id, f])), [cveQ.data]);

  const intel = useMemo<ShipIntel | null>(() => {
    if (!path || !path.direct.length) return null;
    const lit = new Set(path.direct.slice(0, Math.max(0, step)).map((d) => d.id));
    const showInferred = step >= path.direct.length + 1;
    const cards = new Map(path.direct.map((d) => [d.id, { badge: d.badge, techniques: d.techniques.map((t) => `${t.id} ${t.name}`), cves: d.cves.map((c) => cveLabel(c, factOf.get(c))) }]));
    const focus = step >= 1 && step <= path.direct.length ? path.direct[step - 1]!.id : null;
    // From step 1 on, arrows grow along the replay (entry -> part, or stated movement part -> part, then the
    // nearest dependency reach) and the camera follows them.
    const parts = path.direct.map((d) => d.id);
    const reach = path.inferred.filter((x) => x.depth <= 2).sort((a, b) => a.depth - b.depth).slice(0, 10).map((x) => ({ id: x.id, via: x.via }));
    const flow = step >= 1 ? { step: step - 1, stages: [], reach, hops: flowHopsFromParts(parts, path.links, reach) } : undefined;
    return { litDirect: lit, inferred: new Map(path.inferred.map((x) => [x.id, x])), showInferred, inferredEdges: path.inferredEdges, links: path.links, cards, focus, ...(flow ? { flow } : {}) };
  }, [path, step, factOf]);

  return { nov, items, list, pickList, path, depth, setDepth, step, setStep, total, playing, setPlaying, intel, factOf };
}
export type IntelState = ReturnType<typeof useIntelOnShip>;

const cveLabel = (id: string, f?: CveFacts) => `${id}${f?.cvss != null ? ` · CVSS ${f.cvss.toFixed(1)}` : ""}${f?.kev ? " · KEV" : ""}`;

/** Searchable picker: items with security evidence on at least one ship component, newest first, maritime first. */
export function ItemPicker({ s, value, onChange }: { s: IntelState; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState("");
  const tr = useT();
  const shown = s.pickList.filter((x) => !q || `${x.r.title} ${x.r.source}`.toLowerCase().includes(q.toLowerCase()));
  const maritime = shown.filter((x) => !x.shared), shared = shown.filter((x) => x.shared);
  const extra = value && !s.pickList.some((x) => x.r.id === value) ? s.list.find((x) => x.r.id === value) : undefined;
  const label = (x: (typeof shown)[number]) => {
    const title = versionedTitle(x.r.title,x.r.url);
    return `${fmtDate(x.date)} · ${title.slice(0,70)}${title.length>70?"…":""} (${tr("{n} named",{n:x.named})} · ${tr("{n} with security evidence",{n:x.comps.length})})`;
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:flex-nowrap" title={tr("Only items whose evidence links them to a ship component are listed.")}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search {n} items that touch the ship…", { n: s.pickList.length })} aria-label={tr("Search intel items")} className="h-8 w-40 min-w-0 shrink rounded-md border bg-background px-2 text-[11.5px]" />
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={tr("Intel item")} className="h-8 min-w-[10rem] flex-1 basis-56 rounded-md border bg-background px-1.5 text-[11.5px]">
        <option value="">{tr("Show a news item on the ship")}</option>
        {extra && <option value={extra.r.id}>{fmtDate(extra.date)} · {extra.r.title.slice(0, 70)}</option>}
        {maritime.length > 0 && <optgroup label={`${tr("Maritime")} (${maritime.length})`}>{maritime.map((x) => <option key={x.r.id} value={x.r.id}>{label(x)}</option>)}</optgroup>}
        {shared.length > 0 && <optgroup label={`${tr("Shared technology on ships")} (${shared.length})`}>{shared.map((x) => <option key={x.r.id} value={x.r.id}>{label(x)}</option>)}</optgroup>}
      </select>
      {!shown.length && <p className="w-full text-[11px] text-muted-foreground">{q ? tr("No item matches this search.") : tr("No analysed item is linked to a ship component yet.")}</p>}
      {s.path && (
        <label className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground" title={tr("How far to follow dependencies")}>{tr("Depth")}
          <select value={s.depth} onChange={(e) => s.setDepth(Number(e.target.value))} aria-label={tr("How far to follow dependencies")} className="h-8 rounded-md border bg-background px-1 text-[11.5px] text-foreground">{[1, 2, 3, 4].map((d) => <option key={d}>{d}</option>)}</select>
        </label>
      )}
    </div>
  );
}

/** Bottom scrubber + current-step evidence panel. */
/** `inline` (phones): the panel and scrubber sit below the ship instead of covering it. */
export function IntelReplay({ s, ex, onClose, onExportPng, inline = false }: { s: IntelState; ex: ExtractionRow[]; onClose: () => void; onExportPng: () => void; inline?: boolean }) {
  const tr = useT();
  const p = s.path; if (!p) return null;
  const e = latestByReport(ex).get(p.reportId);
  if (!p.direct.length) return (
    <div data-scene-occluder={inline ? undefined : "bottom"} className={cn("z-50 flex items-center gap-3 border-border/60 bg-card/90 p-3 text-xs", inline ? "relative border-t" : "absolute inset-x-3 bottom-3 rounded-lg border shadow-lg backdrop-blur-md")}>
      <span className="flex-1"><strong>{tr("No ship component mapped for this item.")}</strong> <span className="text-muted-foreground">{p.title} — {tr("nothing is drawn because the extraction found no direct component evidence.")}</span></span>
      <button onClick={onClose} className="rounded p-1 hover:bg-muted" aria-label={tr("Close")}><X className="h-4 w-4" /></button>
    </div>
  );
  const cur = s.step >= 1 && s.step <= p.direct.length ? p.direct[s.step - 1] : null;
  const inferredStep = s.step === p.direct.length + 1;
  const labels = [tr("Item"), ...p.direct.map((d) => d.id), ...(p.inferred.length ? [tr("Inferred")] : [])];
  return (
    <>
      <aside data-scene-occluder={inline ? undefined : "right"} className={cn("z-50 space-y-2 overflow-auto", inline ? "relative w-full border-t bg-card p-3 text-[12px]" : "absolute right-3 top-3 max-h-[calc(100%-130px)] w-[min(20rem,calc(100%-1.5rem))] rounded-lg border border-border/60 bg-card/92 p-3 text-[11px] shadow-lg backdrop-blur-md")}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] text-muted-foreground">{p.source} · {fmtDate(p.date)}</div>
            <Link to="/reports/$id" params={{ id: p.reportId }} className="font-medium text-primary hover:underline">{p.title}</Link>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-muted" aria-label={tr("Close")}><X className="h-3.5 w-3.5" /></button>
        </div>
        {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><ExternalLink className="h-3 w-3" />{tr("Original source")}</a>}
        {s.step === 0 && <p className="text-muted-foreground">{tr("{a} part(s) named in the news, {b} more that could be affected. Press Play to replay.", { a: p.direct.length, b: p.inferred.length })}</p>}
        {cur && e && (
          <div className="space-y-1.5 border-t pt-2">
            <div className="flex flex-wrap items-center gap-1.5"><Badge tone="direct">{tr("named in the news")}</Badge><Mono className="font-semibold">{cur.id}</Mono>{cur.badge && <Badge>{tr(cur.badge)}</Badge>}<Why title={`Why ${cur.id}?`} lines={whyComponent(e, cur.id)} /></div>
            <blockquote className="border-l-2 border-direct pl-2 italic">“{cur.evidence}”</blockquote>
            <div className="text-muted-foreground">{tr("Confidence")} {cur.confidence.toFixed(2)}{cur.confidence < 0.6 ? ` · ${tr("low confidence")}` : ""}</div>
            {cur.techniques.map((t) => { const vt = e.validated.ttps.find((x) => x.id === t.id && x.framework === t.framework); return (
              <div key={t.framework + t.id} className="rounded border p-1.5">
                <div className="flex flex-wrap items-center gap-1"><Mono className="font-semibold">{t.id}</Mono><span>{t.name}</span>{t.tactic && <span className="text-muted-foreground">· {t.tactic}</span>}{t.badge && <Badge>{t.badge}</Badge>}{vt && <Why title={`Why ${t.id}?`} lines={whyTechnique(vt, cur.id)} />}</div>
                <p className="mt-0.5 line-clamp-3 text-muted-foreground">“{t.evidence.join(" … ")}”</p>
              </div>
            ); })}
            {cur.cves.map((c) => <div key={c}><Badge tone="notfound">{cveLabel(c, s.factOf.get(c))}</Badge></div>)}
          </div>
        )}
        {inferredStep && (
          <div className="space-y-1 border-t pt-2">
            <Badge tone="downstream">{tr("could be affected")}</Badge>
            <p className="text-muted-foreground">{tr("These parts depend on the ones above. Worked out from the ship design; the article does not mention them.")}</p>
            {p.inferred.map((x) => <div key={x.id}><Mono>{x.via} → {x.id}</Mono> <span className="text-muted-foreground">{x.relation} · {tr("depth")} {x.depth}</span></div>)}
          </div>
        )}
        {!!p.links.length && <div className="border-t pt-2"><div className="text-[11.5px] text-muted-foreground">{tr("Evidence links (stated movement)")}</div>{p.links.map((l) => <div key={l.from + l.to}><Mono>{l.from} → {l.to}</Mono> <span className="text-muted-foreground">“{l.phrase}” — {l.evidence.slice(0, 140)}</span></div>)}</div>}
        {!!p.together.length && <div className="border-t pt-2"><div className="text-[11.5px] text-muted-foreground">{tr("Affected together (same vulnerability)")}</div>{p.together.map((g) => <div key={g.evidence}><Mono>{g.components.join(" · ")}</Mono> <span className="text-muted-foreground">“{g.evidence.slice(0, 140)}”</span> <span className="text-muted-foreground">— {tr("no movement stated, no path drawn")}</span></div>)}</div>}
      </aside>
      <div data-scene-occluder={inline ? undefined : "bottom"} className={cn("z-50 space-y-2 p-2.5 text-[11px]", inline ? "relative order-first border-t bg-card" : "absolute inset-x-3 bottom-3 rounded-lg border border-border/60 bg-card/90 shadow-lg backdrop-blur-md")}>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { if (s.step >= s.total - 1) s.setStep(0); s.setPlaying(!s.playing); }} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted" aria-label={s.playing ? tr("Pause") : tr("Play")}>{s.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{s.playing ? tr("Pause") : tr("Play")}</button>
          <button onClick={() => s.setStep(Math.min(s.total - 1, s.step + 1))} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted" aria-label={tr("Step")}><SkipForward className="h-3.5 w-3.5" />{tr("Step")}</button>
          <input type="range" min={0} max={s.total - 1} value={s.step} onChange={(e) => { s.setPlaying(false); s.setStep(Number(e.target.value)); }} aria-label={tr("Replay step")} className="min-w-0 flex-1 accent-primary" />
          <span className="font-mono">{labels[s.step]}</span>
          {canExport() && <><button onClick={onExportPng} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted"><ImageDown className="h-3.5 w-3.5" />PNG</button>
          <details className="relative"><summary className="cursor-pointer list-none rounded border px-2 py-1 hover:bg-muted">{tr("Advanced")}</summary><div className="absolute right-0 z-10 mt-1 rounded border bg-popover p-1 shadow"><button onClick={() => download(`intel-path-${p.reportId.slice(0, 8)}.json`, JSON.stringify(pathJson(p, s.depth), null, 2), "application/json")} className="flex items-center gap-1 rounded border px-2 py-1 hover:bg-muted"><FileJson className="h-3.5 w-3.5" />JSON</button></div></details></>}
        </div>
        <div className="hidden flex-wrap items-center gap-3 text-[10px] text-muted-foreground sm:flex">
          <span className="flex items-center gap-1"><span className="h-0.5 w-5" style={{ background: "#ff5a4e" }} />{tr("solid coral = named in the news")}</span>
          <span className="flex items-center gap-1"><span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: "#ffb347" }} />{tr("dashed amber = could be affected (depends on it)")}</span>
          <span>{tr("Compared with the reference threat model:")} {[tr("New threat"), tr("New for this part"), tr("Expected (similar)"), tr("Already expected")].join(" · ")}</span>
        </div>
      </div>
    </>
  );
}

/** Live mode: glow components that received intel recently; ticker of items arriving while the page is open. */
export function useLiveIntel(s: IntelState, ex: ExtractionRow[], windowDays: number) {
  const latest = useMemo(() => latestByReport(ex), [ex]);
  const since = Date.now() - windowDays * 86_400_000;
  const counts = useMemo(() => {
    const m = new Map<string, { n: number; items: { reportId: string; title: string; date: string }[] }>();
    for (const i of s.items.data ?? []) {
      const t = Date.parse(i.processed_at ?? i.integrated_at ?? ""); if (!i.report_id || !(t >= since)) continue;
      const e = latest.get(i.report_id); if (!e) continue;
      const threat = threatComponents(e.validated);
      for (const d of e.validated.direct_components.filter((d) => threat.has(d.component_id))) { const c = m.get(d.component_id) ?? { n: 0, items: [] }; c.n++; c.items.push({ reportId: i.report_id, title: i.title, date: i.processed_at ?? "" }); m.set(d.component_id, c); }
    }
    return m;
  }, [s.items.data, latest, since]);
  const seen = useRef<Set<string> | null>(null);
  const [ticker, setTicker] = useState<{ id: string; title: string; reportId: string | null }[]>([]);
  const [pulse, setPulse] = useState<Set<string>>(new Set());
  useEffect(() => {
    const data = s.items.data; if (!data) return;
    if (!seen.current) { seen.current = new Set(data.map((i) => i.id)); return; }
    const fresh = data.filter((i) => !seen.current!.has(i.id)); fresh.forEach((i) => seen.current!.add(i.id));
    if (!fresh.length) return;
    setTicker((t) => [...fresh.map((i) => ({ id: i.id, title: i.title, reportId: i.report_id })), ...t].slice(0, 5));
    const comps = new Set(fresh.flatMap((i) => (i.report_id ? latest.get(i.report_id)?.validated.direct_components.map((d) => d.component_id) ?? [] : [])));
    setPulse(comps); const t = setTimeout(() => setPulse(new Set()), 4000); return () => clearTimeout(t);
  }, [s.items.data, latest]);
  return { counts, ticker, pulse, glow: new Set(counts.keys()) };
}

export function LiveTicker({ live, windowDays, setWindowDays, onShow, inline = false }: { live: ReturnType<typeof useLiveIntel>; windowDays: number; setWindowDays: (d: number) => void; onShow: (reportId: string) => void; inline?: boolean }) {
  const top = [...live.counts.entries()].sort((a, b) => b[1].n - a[1].n);
  return (
    <div data-scene-occluder={inline ? undefined : "right"} className={cn("z-50 space-y-2", inline ? "relative w-full border-t bg-card p-3 text-[12px]" : "absolute right-3 top-3 w-[min(18rem,calc(100%-1.5rem))] rounded-lg border border-border/60 bg-card/90 p-3 text-[11px] shadow-lg backdrop-blur-md")}>
      <div className="flex items-center gap-1.5 font-medium"><Radio className="h-3.5 w-3.5 text-direct" />Live intel
        <span className="ml-auto inline-flex overflow-hidden rounded border">{[1, 7].map((d) => <button key={d} onClick={() => setWindowDays(d)} className={cn("px-1.5 py-0.5", windowDays === d ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>{d === 1 ? "24 h" : "7 d"}</button>)}</span>
      </div>
      {top.length ? top.slice(0, 6).map(([cid, c]) => (
        <details key={cid} className="rounded border px-1.5 py-1">
          <summary className="cursor-pointer"><Mono className="font-semibold">{cid}</Mono> · {c.n} item(s)</summary>
          {c.items.slice(0, 4).map((i) => <div key={i.reportId + cid} className="mt-1 flex items-center gap-1"><span className="min-w-0 flex-1 truncate">{i.title}</span><button onClick={() => onShow(i.reportId)} className="shrink-0 text-primary hover:underline">View on ship</button></div>)}
        </details>
      )) : <p className="text-muted-foreground">No analysed intel in the last {windowDays === 1 ? "24 hours" : "7 days"}.</p>}
      <div className="border-t pt-1.5"><div className="text-[11.5px] text-muted-foreground">Arriving now</div>
        {live.ticker.length ? live.ticker.map((t) => <div key={t.id} className="truncate">{t.reportId ? <button onClick={() => onShow(t.reportId!)} className="text-primary hover:underline">{t.title}</button> : t.title}</div>) : <p className="text-muted-foreground">Waiting for new items (checks every minute).</p>}
      </div>
    </div>
  );
}

/** Composites the WebGL canvas with the HTML intel labels into a PNG. */
export async function exportShipPng(box: HTMLElement | null, name: string) {
  if(!canExport())return;
  const canvas = box?.querySelector("canvas"); if (!box || !canvas) return;
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const scale = Math.max(2,canvas.width/r.width);
  const out = document.createElement("canvas");
  out.width = Math.ceil(r.width*scale); out.height = Math.ceil((r.height+54)*scale);
  const ctx=out.getContext("2d"); if(!ctx) return;
  ctx.fillStyle="#ffffff"; ctx.fillRect(0,0,out.width,out.height);
  ctx.scale(scale,scale);
  ctx.drawImage(canvas,0,0,r.width,r.height);
  ctx.save();ctx.beginPath();ctx.rect(0,0,r.width,r.height);ctx.clip();
  for (const el of box.querySelectorAll<HTMLElement>("[data-intel-label]")) {
    const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue;
    ctx.font="bold 11px Arial, sans-serif";
    const lines=el.innerText.split("\n").filter(Boolean).map(line=>{
      let n=Math.min(line.length,100);
      while(n>1 && ctx.measureText(line.slice(0,n)+(n<line.length?"…":"")).width>Math.min(r.width-4,Math.max(b.width,96))-10) n--;
      return n===line.length ? line : line.slice(0,n)+"…";
    });
    const w=Math.min(r.width-4,Math.max(b.width,96)),h=Math.max(b.height,lines.length*14+8);
    const x=Math.max(2,Math.min(b.left-r.left,r.width-w-2)),y=Math.max(2,Math.min(b.top-r.top,r.height-h-2));
    ctx.fillStyle="#ffffff"; ctx.strokeStyle="#315b73"; ctx.lineWidth=1.5;
    ctx.beginPath(); ctx.roundRect(x,y,w,h,4);ctx.fill();ctx.stroke();
    ctx.fillStyle="#112c42";
    lines.forEach((line,i)=>ctx.fillText(line,x+5,y+14+i*14,w-10));
  }
  ctx.restore();
  ctx.font="bold 12px Arial, sans-serif";
  ctx.fillStyle="#9f2d25";ctx.fillText("— Reported in source",12,r.height+21,r.width-24);
  ctx.fillStyle="#714607";ctx.fillText("- - Architecture inference (not reported)",12,r.height+41,r.width-24);
  const a = document.createElement("a"); a.href = out.toDataURL("image/png"); a.download = brandedName(`${name}.png`); a.click();
}
