import { ResetFilters } from "@/components/WorkspaceDesign";
import { canExport } from "@/lib/accessMode";
import { createFileRoute, Link } from "@tanstack/react-router";
import { download } from "@/lib/download";
import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Flag";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { compliance, E26, FRS } from "@/lib/intel";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/compliance")({
  head: () => ({ meta: [{ title: "Compliance — Maribly" }] }),
  component: CompliancePage,
});

function CompliancePage() {
  const { t } = useI18n();
  const { cards, loading } = useFeed();
  const [checks,mark]=useState<Record<string,string>>({});
  const check=(id:string)=> <label className="my-3 flex flex-wrap items-center gap-2 text-xs">
    {t("Review status for this session")}
    <select aria-label={id} className="min-h-9 rounded-lg border bg-background px-2" value={checks[days+"-"+id]||"open"} onChange={e=>mark({...checks,[days+"-"+id]:e.target.value})}>
      <option value="open">{t("Unreviewed")}</option>
      <option value="follow_up">{t("Needs follow-up")}</option>
      <option value="reviewed">{t("Evidence reviewed")}</option>
    </select>
  </label>;
  const [focus,setFocus]=useState<(typeof E26)[number]|null>(null);
  const [days, setDays] = useState(90);
  const data = useMemo(() => compliance(cards, days), [cards, days]);
  const session=Object.entries(checks).filter(([id])=>id.startsWith(days+"-")).map(([,value])=>value);
  const max = Math.max(1, ...[...data.fr.values()].map((c) => c.items.length));
  const maxE = Math.max(1, ...[...data.e26.values()].map((c) => c.items.length));
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow={t("Research")} title={t("Compliance")} description={t("Which control areas the reported attacks and vulnerabilities touch: the IEC 62443-3-3 foundational requirements that IACS UR E27 builds on, and the five functional elements of IACS UR E26.")} />
      <p className="flex gap-2 rounded-xl border border-dashed px-4 py-3 text-xs leading-relaxed text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("Indicative only: each technique is placed by its ATT&CK tactic. It shows where to look, not whether a specific requirement is met; check the standard's text for the actual requirements.")}</p>
      <div className="toolbar"><span className="text-muted-foreground">{t("Period")}</span><div className="seg-track">{[30, 90, 365].map((d) => <button key={d} type="button" className="seg-btn" aria-pressed={days === d} onClick={() => setDays(d)}>{t("{n} days", { n: d })}</button>)}</div></div>
      <div className="desk-review">
        <span>{t("Evidence reviewed")} <b>{session.filter(x=>x==="reviewed").length}</b></span>
        <span>{t("Needs follow-up")} <b>{session.filter(x=>x==="follow_up").length}</b></span>
        {(focus||days!==90)&&<ResetFilters onReset={()=>{setFocus(null);setDays(90);}}/>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p>{t("Review marks are kept until you leave this page. They do not certify compliance.")}</p>
        {canExport() && <><button type="button" className="rounded-lg border px-3 py-2 text-primary" disabled={loading} onClick={()=>download("control-review.json",JSON.stringify({generated:new Date().toISOString(),days,scope:"review of reported evidence",areas:[...E26,...FRS.map(f=>f.id)].map(id=>({id,review:checks[days+"-"+id]||"open"}))},null,2),"application/json")}>{t("Export review")} · JSON</button></>}
      </div>
      {loading ? <Skeleton className="h-96 rounded-xl" /> : <>
        <section className="card-surface p-4">
          <h3 className="mb-3 text-[14px] font-semibold">{t("IACS UR E26 functional elements")}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {E26.map((e) => { const n = data.e26.get(e)!.items.length; return (
              <button type="button" key={e} aria-pressed={focus===e} onClick={()=>setFocus(focus===e?null:e)} className="rounded-lg border p-3 text-center aria-pressed:ring-2 aria-pressed:ring-primary" style={{ background: `color-mix(in oklch, var(--color-destructive) ${Math.round((n / maxE) * 22)}%, transparent)` }}>
                <div className="text-[12px] text-muted-foreground">{t(e)}</div><div className="font-mono text-xl font-semibold">{n}</div>
              </button>
            ); })}
          </div>
          {focus&&<div className="mt-3 border-t pt-3"><h4 className="text-sm font-semibold">{t(focus)} · {t("Sources")}</h4>
            {check(focus)}
            {data.e26.get(focus)!.items.length?<ItemList items={data.e26.get(focus)!.items}/>:<p className="text-sm text-muted-foreground">{t("No items match")}</p>}
          </div>}
        </section>
        <div className="grid gap-3 md:grid-cols-2">
          {FRS.map((f) => { const cell = data.fr.get(f.id)!; const n = cell.items.length; return (
            <details key={f.id} className="card-surface group p-4">
              <summary className="cursor-pointer list-none">
                <div className="flex items-center gap-2"><span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px]">{f.id}</span><span className="font-medium">{t(f.name)}</span><span className="ml-auto font-mono text-lg font-semibold">{n}</span></div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", n ? "bg-destructive/70" : "")} style={{ width: `${(n / max) * 100}%` }} /></div>
                {cell.techniques.size > 0 && <div className="mt-2 flex flex-wrap gap-1">{[...cell.techniques.entries()].slice(0, 6).map(([id, nm]) => <Link key={id} to="/technique/$id" params={{ id }} onClick={(e) => e.stopPropagation()} className="rounded-full border px-2 py-0.5 text-[11px] hover:text-primary"><span className="font-mono">{id}</span> {nm}</Link>)}{cell.techniques.size > 6 && <span className="text-[11px] text-muted-foreground">+{cell.techniques.size - 6}</span>}</div>}
              </summary>
              {check(f.id)}
              {n > 0 && <div className="mt-2 border-t pt-1"><ItemList items={cell.items} /></div>}
            </details>
          ); })}
        </div>
      </>}
    </div>
  );
}
