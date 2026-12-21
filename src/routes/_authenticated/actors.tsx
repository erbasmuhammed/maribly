import { ResetFilters, SummaryStrip } from "@/components/WorkspaceDesign";
import { Users as ActorsIcon, Bug as MalwareIcon, Files as ReportsIcon, Network as LinkedIcon } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EyeOff, Eye } from "lucide-react";
import { Bug, Search, UserRound } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge, EmptyState, Skeleton } from "@/components/Flag";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { entities } from "@/lib/intel";
import { LOCALE, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useRole } from "@/lib/useRole";
import { fetchHiddenEntities, saveHiddenEntities, toggleHidden } from "@/lib/hiddenEntities";

export const Route = createFileRoute("/_authenticated/actors")({
  head: () => ({ meta: [{ title: "Threat actors & malware — Maribly" }] }),
  component: ActorsPage,
});

function ActorsPage() {
  const { t, lang } = useI18n();
  const { cards, components, loading: fetching, readerLoading, error: feedError } = useFeed();
  const loading = fetching || (readerLoading && !feedError);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"all" | "actor" | "malware">("all");
  const { canEdit } = useRole();
  const qc = useQueryClient();
  const hiddenQ = useQuery({ queryKey: ["hidden_entities"], queryFn: fetchHiddenEntities });
  // Keys saved before spellings were merged ("actor:space bears") still match the merged entry ("actor:spacebears").
  const hidden = useMemo(() => new Set((hiddenQ.data ?? []).map((k) => k.replace(/ /g, ""))), [hiddenQ.data]);
  const [latest,setLatest]=useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const everything = useMemo(() => entities(cards), [cards]);
  const hiddenCount = everything.filter((e) => hidden.has(e.key)).length;
  const all = showHidden ? everything : everything.filter((e) => !hidden.has(e.key));
  const shown = all.filter((e) => (type === "all" || e.type === type) && (!q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase())));
  async function setHidden(key: string, hide: boolean) {
    try { await saveHiddenEntities(toggleHidden(hiddenQ.data ?? [], key, hide)); await qc.invalidateQueries({ queryKey: ["hidden_entities"] }); toast.success(hide ? t("Hidden from this list") : t("Shown again")); }
    catch (err) { toast.error((err as Error).message); }
  }
  const name = (id: string) => components.find((c) => c.id === id)?.name ?? id;
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow={t("Research")} title={t("Threat actors & malware")} description={t("Groups and malicious tools named in the analysed news, with the techniques and ship parts reported alongside them. Names are as the articles give them.")} />
      {!loading&&!feedError&&<SummaryStrip items={[
        {label:t("Threat actors"),value:shown.filter(x=>x.type==="actor").length,icon:ActorsIcon},
        {label:t("Malware"),value:shown.filter(x=>x.type==="malware").length,icon:MalwareIcon,tone:"amber"},
        {label:t("Reports"),value:new Set(shown.flatMap(x=>x.items.map(c=>c.item.id))).size,icon:ReportsIcon,tone:"blue"},
        {label:t("Linked systems"),value:new Set(shown.flatMap(x=>[...x.parts.keys()])).size,icon:LinkedIcon,tone:"green"}
      ]}/>}
      <div className="toolbar">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search a name")} aria-label={t("Search a name")} className="h-8 w-full rounded-md border bg-background pl-8 pr-2 text-[13px] outline-none focus:border-primary/50" /></div>
        <div className="seg-track">
          {(["all", "actor", "malware"] as const).map((k) => <button key={k} type="button" className="seg-btn" aria-pressed={type === k} onClick={() => setType(k)}>{t(k === "all" ? "All" : k === "actor" ? "Threat actors" : "Malware")}{!loading && !feedError && <span className="seg-count">{k === "all" ? all.length : all.filter((e) => e.type === k).length}</span>}</button>)}
        </div>
        <select className="h-9 rounded-lg border bg-card px-2.5 text-[13px]" aria-label={t("Sort")} value={latest?"recent":"count"} onChange={event=>setLatest(event.target.value==="recent")}><option value="count">{t("Most reported")}</option><option value="recent">{t("Most recent")}</option></select>
        {hiddenCount > 0 && <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />{t("Show hidden ({n})", { n: hiddenCount })}</label>}
        {(q||latest||type!=="all"||showHidden)&&<ResetFilters onReset={()=>{setType("all");setLatest(false);setShowHidden(false);setQ("");}}/>}
      </div>
      {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="h-80 rounded-xl" /> : !shown.length ? <div className="card-surface"><EmptyState title={t("No names found")}>{t("No analysed article names a threat actor or malware that matches.")}</EmptyState></div> : (
        <div className="grid gap-3 md:grid-cols-2">
          {[...shown].sort((a,b)=>latest ? b.last.localeCompare(a.last) : b.items.length-a.items.length).map((e) => (
            <details key={e.key} className="card-surface group p-4 open:md:col-span-2">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
                <span className={cn("grid h-8 w-8 place-items-center rounded-lg", e.type === "actor" ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning-foreground")}>{e.type === "actor" ? <UserRound className="h-4 w-4" /> : <Bug className="h-4 w-4" />}</span>
                <span className={cn("text-[15px] font-semibold", hidden.has(e.key) && "text-muted-foreground line-through")}>{e.name}</span>
                <Badge tone={e.type === "actor" ? "mismatch" : "inferred"}>{t(e.type === "malware" ? "Malware" : e.country ? "Country" : "Threat actor")}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">{e.items.length===1?t("1 item"):t("{n} items", { n: e.items.length })} · {t("last seen {date}", { date: new Date(e.last).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" }) })}</span>
              </summary>
              <div className="mt-3 space-y-3">
                <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-xs">
                  {[[t("Sources"),new Set(e.items.map(c=>c.item.source_id)).size],[t("Ship systems"),e.parts.size],[t("Attack techniques"),e.techniques.size]].map(([label,value])=><div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="text-lg font-semibold">{value}</dd></div>)}
                </dl>
                <p className="text-xs text-muted-foreground">{t("These names occur in reports. Verify attribution with the original sources.")}</p>
                {canEdit && <div className="flex justify-end">{hidden.has(e.key)
                  ? <button type="button" onClick={() => void setHidden(e.key, false)} className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:border-primary/40 hover:text-primary"><Eye className="h-3.5 w-3.5" />{t("Show again")}</button>
                  : <button type="button" onClick={() => void setHidden(e.key, true)} title={t("For a company, agency or other name the AI listed by mistake. The stored analysis is not changed.")} className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs text-muted-foreground hover:border-primary/40 hover:text-primary"><EyeOff className="h-3.5 w-3.5" />{e.type === "actor" ? t("Not a threat actor") : t("Not malware")}</button>}</div>}
                {e.techniques.size > 0 && <div className="flex flex-wrap gap-1.5">{[...e.techniques.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, x]) => <Link key={k} to="/technique/$id" params={{ id: x.id }} search={{ framework: k.split("|")[0]! }} className="rounded-full border px-2 py-0.5 text-[11.5px] hover:border-primary/40 hover:text-primary"><span className="font-mono">{x.id}</span> {x.name}</Link>)}</div>}
                {e.parts.size > 0 && <p className="text-xs text-muted-foreground">{t("Ship parts")}: {[...e.parts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => <Link key={id} to="/component/$id" params={{ id }} className="mr-2 text-foreground hover:text-primary hover:underline">{name(id)}</Link>)}</p>}
                {(()=>{const ids=new Set(e.items.map(c=>c.item.id));
                  const links=all.filter(other=>other.key!==e.key&&other.items.some(c=>ids.has(c.item.id))).slice(0,8);
                  return links.length>0&&<div className="flex flex-wrap items-center gap-2 text-xs"><span>{t("Named in the same reports")}</span>
                  {links.map(other=><button type="button" className="rounded-full border px-3 py-1.5 hover:border-primary" key={other.key} onClick={()=>{setType("all");setQ(other.name);}}>{other.name} · {other.items.filter(c=>ids.has(c.item.id)).length}</button>)}</div>;})()}
                <ItemList items={e.items} />
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
