import { useQuery } from "@tanstack/react-query";
import { Headline } from "@/components/Headline";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge, Mono } from "@/components/Flag";
import { cveDetails } from "@/lib/feedx.functions";
import { fetchCrosswalk, fetchKnownThreats } from "@/lib/data";
import type { FeedCard } from "@/lib/useFeed";
import type { Component } from "@/lib/analysis";
import type { KbTech } from "@/lib/feedStore";

export type Insight = { type: "cve" | "technique" | "component"; id: string } | null;

export function InsightPanel({ insight, onClose, cards, components, kb, onOpenFeed, onInsight }: {
  insight: Insight; onClose: () => void; cards: FeedCard[]; components: Component[]; kb: KbTech[];
  onOpenFeed: (key: string) => void; onInsight: (i: Insight) => void;
}) {
  return (
    <Sheet open={!!insight} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-auto sm:max-w-lg">
        {insight?.type === "cve" && <CveCard id={insight.id} cards={cards} components={components} onInsight={onInsight} />}
        {insight?.type === "technique" && <TechCard id={insight.id} cards={cards} components={components} kb={kb} onInsight={onInsight} />}
        {insight?.type === "component" && <CompCard id={insight.id} cards={cards} components={components} onOpenFeed={onOpenFeed} onInsight={onInsight} />}
      </SheetContent>
    </Sheet>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><div className="text-[11.5px] font-medium text-muted-foreground">{title}</div>{children}</div>;
}
function Items({ list }: { list: FeedCard[] }) {
  if (!list.length) return <p className="text-xs text-muted-foreground">No items yet.</p>;
  return <ul className="space-y-1 text-xs">{list.slice(0, 15).map((c) => (
    <li key={c.item.id} className="rounded border p-2">
      {c.item.report_id ? <Link to="/news/$id" params={{ id: c.item.id }} className="font-medium hover:underline"><Headline title={c.item.title} /></Link> : <a href={c.item.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{c.item.title}</a>}
      <div className="text-[10px] text-muted-foreground">{c.source?.name} · {new Date(c.date).toLocaleDateString()}</div>
    </li>
  ))}</ul>;
}
const compChips = (ids: string[], components: Component[], onInsight: (i: Insight) => void) => (
  <div className="flex flex-wrap gap-1">{ids.length ? ids.map((id) => (
    <button key={id} onClick={() => onInsight({ type: "component", id })}><Badge tone="direct">{id} {components.find((c) => c.id === id)?.name}</Badge></button>
  )) : <span className="text-xs text-muted-foreground">None mapped.</span>}</div>
);

function CveCard({ id, cards, components, onInsight }: { id: string; cards: FeedCard[]; components: Component[]; onInsight: (i: Insight) => void }) {
  const get = useServerFn(cveDetails);
  const d = useQuery({ queryKey: ["cve", id], queryFn: () => get({ data: { id } }), staleTime: 3600e3 });
  const mentioning = cards.filter((c) => c.cves.includes(id) || c.kev.includes(id) || c.text.includes(id.toLowerCase()));
  const kev = cards.some((c) => c.kev.includes(id));
  const comps = [...new Set(mentioning.filter((c) => c.cves.includes(id)).flatMap((c) => c.direct.map((x) => x.id)))];
  return (
    <div className="space-y-4">
      <SheetHeader><SheetTitle className="font-mono">{id}</SheetTitle></SheetHeader>
      <div className="flex flex-wrap gap-1">
        {kev ? <Badge tone="notfound">CISA KEV</Badge> : <Badge>not in KEV feed</Badge>}
        {d.data?.cvss && <Badge tone={d.data.cvss.score >= 7 ? "notfound" : "mismatch"}>CVSS {d.data.cvss.version} {d.data.cvss.score} {d.data.cvss.severity}</Badge>}
        {d.data?.cwes.map((w) => <Badge key={w} tone="info">{w}</Badge>)}
      </div>
      <Block title="Description">{d.isLoading ? <p className="text-xs text-muted-foreground">Loading from NVD…</p> : <p className="text-xs">{d.data?.description ?? d.data?.error ?? "—"}</p>}</Block>
      {d.data?.cvss && <Block title="Vector"><Mono className="text-[11px]">{d.data.cvss.vector}</Mono></Block>}
      {!!d.data?.products.length && <Block title="Affected products"><div className="flex flex-wrap gap-1">{d.data.products.map((p) => <Badge key={p}>{p}</Badge>)}</div></Block>}
      <Block title="Mapped components">{compChips(comps, components, onInsight)}</Block>
      <Block title={`Items mentioning it (${mentioning.length})`}><Items list={mentioning} /></Block>
    </div>
  );
}

function TechCard({ id, cards, components, kb, onInsight }: { id: string; cards: FeedCard[]; components: Component[]; kb: KbTech[]; onInsight: (i: Insight) => void }) {
  const cw = useQuery({ queryKey: ["crosswalk"], queryFn: fetchCrosswalk, staleTime: 600e3 });
  const bt = useQuery({ queryKey: ["known_threats"], queryFn: fetchKnownThreats, staleTime: 600e3 });
  const t = kb.find((k) => k.technique_id === id);
  const links = (cw.data ?? []).filter((r) => r.old_id === id || r.new_id === id);
  const ids = new Set([id, ...links.map((l) => l.old_id), ...links.map((l) => l.new_id)].filter(Boolean));
  const baseline = new Map<string, number>();
  (bt.data ?? []).filter((r) => ids.has(r.threat_id)).forEach((r) => baseline.set(r.component_id, Math.max(baseline.get(r.component_id) ?? 0, r.max_residual_risk ?? 0)));
  const mapped = cards.filter((c) => c.ttps.some((x) => ids.has(x.id)));
  return (
    <div className="space-y-4">
      <SheetHeader><SheetTitle><Mono>{id}</Mono> {t?.name ?? ""}</SheetTitle></SheetHeader>
      <div className="flex flex-wrap gap-1">{t && <Badge tone="info">{t.framework}</Badge>}{t?.tactics.map((x) => <Badge key={x}>{x}</Badge>)}{t?.deprecated && <Badge tone="mismatch">retired{t.replaced_by ? ` → ${t.replaced_by}` : ""}</Badge>}</div>
      <Block title="Description"><p className="text-xs">{t?.description_short || "Not in the synced knowledge base."}</p></Block>
      {links.length > 0 && <Block title="Legacy ↔ current id"><ul className="text-xs">{links.map((l) => <li key={`${l.old_id}-${l.new_id}`}><Mono>{l.old_id}</Mono> → <Mono>{l.new_id || "—"}</Mono> <span className="text-muted-foreground">({l.relation})</span></li>)}</ul></Block>}
      <Block title="The reference threat model expects it for">
        {baseline.size ? <ul className="space-y-0.5 text-xs">{[...baseline].sort((a, b) => b[1] - a[1]).map(([cid, r]) => (
          <li key={cid} className="flex justify-between"><button className="hover:underline" onClick={() => onInsight({ type: "component", id: cid })}>{cid} {components.find((c) => c.id === cid)?.name}</button><Mono>max risk {r.toFixed(2)}</Mono></li>
        ))}</ul> : <p className="text-xs text-muted-foreground">Not modelled for any component.</p>}
      </Block>
      <Block title={`Items that mapped it (${mapped.length})`}><Items list={mapped} /></Block>
    </div>
  );
}

function CompCard({ id, cards, components, onOpenFeed, onInsight }: { id: string; cards: FeedCard[]; components: Component[]; onOpenFeed: (k: string) => void; onInsight: (i: Insight) => void }) {
  const c = components.find((x) => x.id === id);
  const recent = cards.filter((x) => x.direct.some((d) => d.id === id)).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const gaps = recent.flatMap((x) => x.gaps.filter((g) => g.component_id === id && (g.novelty === "NEW_TO_MODEL" || g.novelty === "NEW_FOR_COMPONENT")));
  const uniq = [...new Map(gaps.map((g) => [g.ttp.id, g])).values()];
  return (
    <div className="space-y-4">
      <SheetHeader><SheetTitle><Mono>{id}</Mono> {c?.name}</SheetTitle></SheetHeader>
      <div className="flex flex-wrap gap-1"><Badge>{c?.category || c?.layer}</Badge>{c?.component_class?.primary && <Badge tone="info">{[c.component_class.primary, c.component_class.secondary].filter(Boolean).join(" / ")}</Badge>}</div>
      <p className="text-xs text-muted-foreground">{c?.description}</p>
      <button onClick={() => onOpenFeed(`c:${id}`)} className="rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted">Open component feed</button>
      <Block title="Risk in the reference threat model">
        <div className="grid grid-cols-3 gap-2 text-center text-xs">{[["Records", c?.risk_summary?.risk_records], ["Threats", c?.risk_summary?.distinct_threats], ["Max risk", c?.risk_summary?.max_residual_risk?.toFixed(2)]].map(([l, v]) => (
          <div key={String(l)} className="rounded border p-1.5"><div className="font-mono font-semibold">{v ?? "—"}</div><div className="text-[10px] text-muted-foreground">{l}</div></div>
        ))}</div>
      </Block>
      <Block title="Upstream">{compChips(c?.upstream ?? [], components, onInsight)}</Block>
      <Block title="Downstream">{compChips(c?.downstream ?? [], components, onInsight)}</Block>
      <Block title={`Open gaps (${uniq.length})`}>
        {uniq.length ? <div className="flex flex-wrap gap-1">{uniq.map((g) => <button key={g.ttp.id} onClick={() => onInsight({ type: "technique", id: g.ttp.id })}><Badge tone={g.novelty === "NEW_TO_MODEL" ? "notfound" : "mismatch"}>{g.ttp.id} · {g.novelty === "NEW_TO_MODEL" ? "new to model" : "new for component"}</Badge></button>)}</div> : <p className="text-xs text-muted-foreground">No open gaps.</p>}
      </Block>
      <Block title={`Recent items (${recent.length})`}><Items list={recent} /></Block>
    </div>
  );
}
