import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { generateBrief, sanitizeBrief, type BriefContent } from "@/lib/feedx.functions";
import { fetchBriefs } from "@/lib/feedStore";
import type { FeedCard } from "@/lib/useFeed";

export function BriefPanel({ open, onOpenChange, feedKey, feedLabel, cards }: { open: boolean; onOpenChange: (o: boolean) => void; feedKey: string; feedLabel: string; cards: FeedCard[] }) {
  const qc = useQueryClient();
  const gen = useServerFn(generateBrief);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const past = useQuery({ queryKey: ["briefs", feedKey], queryFn: () => fetchBriefs(feedKey), enabled: open });
  const inRange = cards.filter((c) => c.item.status === "done" && Date.now() - Date.parse(c.date) <= days * 86400e3).sort((a, b) => b.priority - a.priority).slice(0, 40);
  const latest = past.data?.[0];
  const byId = new Map(cards.map((c) => [c.item.id.toLowerCase(), c]));
  // Re-validate stored briefs too (older briefs may contain raw ids); citations must point to items in this brief's input set.
  const content = latest ? sanitizeBrief(structuredClone(latest.content as BriefContent), latest.item_ids) : undefined;
  const order: string[] = [];
  if (content) for (const b of [...content.whats_new, ...content.components, ...content.new_vs_baseline]) for (const id of b.item_ids) if (!order.includes(id)) order.push(id);
  const num = (id: string) => order.indexOf(id) + 1;

  async function run() {
    setBusy(true);
    try {
      await gen({ data: { feedKey, feedLabel, days, items: inRange.map((c) => ({ id: c.item.id, gapNotes: c.gaps.filter((g) => g.novelty === "NEW_TO_MODEL" || g.novelty === "NEW_FOR_COMPONENT").map((g) => `${g.ttp.id} on ${g.component_id}: ${g.novelty === "NEW_TO_MODEL" ? "new to model" : "new for this component"}`).slice(0, 30) })) } });
      await qc.invalidateQueries({ queryKey: ["briefs", feedKey] });
      qc.invalidateQueries({ queryKey: ["feed_usage"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const cite = (ids: string[]) => ids.map((id) => (
    <a key={id} href={`#brief-ref-${num(id)}`} title={byId.get(id)?.item.title ?? ""} className="ml-0.5 font-mono text-[10px] text-teal hover:underline">[{num(id)}]</a>
  ));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-auto sm:max-w-lg">
        <SheetHeader><SheetTitle>Brief · {feedLabel}</SheetTitle></SheetHeader>
        <div className="mt-3 flex items-center gap-2 text-xs">
          <select aria-label="Time range" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-8 rounded-md border bg-background px-2">
            {[1, 7, 30, 90].map((d) => <option key={d} value={d}>Last {d} day{d > 1 ? "s" : ""}</option>)}
          </select>
          <span className="text-muted-foreground">{inRange.length} analysed items</span>
          <Button size="sm" className="ml-auto" disabled={busy || !inRange.length} onClick={run}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Generate brief</Button>
        </div>
        <p className="mt-1 text-[10px] text-muted-foreground">Uses one analysis from the daily AI cap. Only the listed items are given to the AI.</p>
        {content ? (
          <div className="mt-4 space-y-4 text-sm">
            <div className="text-[10px] text-muted-foreground">Generated {new Date(latest!.created_at).toLocaleString()} · last {latest!.range_days} days · {latest!.item_ids.length} items</div>
            <p className="font-medium">{content.headline}</p>
            <Part title="What is new">{content.whats_new.map((b, i) => <li key={i}>{b.text}{cite(b.item_ids)}</li>)}</Part>
            <Part title="Affected components">{content.components.map((b, i) => <li key={i}><span className="font-mono text-xs">{b.component_id}</span> — {b.text}{cite(b.item_ids)}</li>)}</Part>
            <Part title="New compared with the reference threat model">{content.new_vs_baseline.map((b, i) => <li key={i}>{b.text}{cite(b.item_ids)}</li>)}</Part>
            {order.length > 0 && (
              <div className="border-t pt-3">
                <div className="mb-1 text-[11.5px] font-medium text-muted-foreground">Sources</div>
                <ol className="space-y-1 text-xs">{order.map((id, i) => {
                  const c = byId.get(id);
                  const t = c?.item.title ?? "Item no longer in this feed";
                  return (
                    <li key={id} id={`brief-ref-${i + 1}`} className="flex gap-1.5">
                      <span className="font-mono text-teal">[{i + 1}]</span>
                      <span>{c?.item.report_id ? <Link to="/news/$id" params={{ id: c.item.id }} className="font-medium hover:underline">{t}</Link> : c ? <a href={c.item.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{t}</a> : t}
                        <span className="text-muted-foreground"> · {c?.source?.name ?? "—"} · {c ? new Date(c.date).toLocaleDateString() : ""}</span></span>
                    </li>
                  );
                })}</ol>
              </div>
            )}
          </div>
        ) : <p className="mt-6 text-sm text-muted-foreground">{inRange.length ? "No brief yet for this feed." : "No analysed items in this range."}</p>}
      </SheetContent>
    </Sheet>
  );
}
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><div className="mb-1 text-[11.5px] font-medium text-muted-foreground">{title}</div><ul className="list-disc space-y-1 pl-4">{children}</ul></div>;
}
