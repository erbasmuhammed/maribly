import { memberIndex } from "@/lib/accessMode";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Ship } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Mono, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { ReportAnalysis } from "@/components/feed/ReportAnalysis";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/reports/$id")({
  head: () => ({
    meta: [
      { title: "Report analysis — Maribly" },
      { name: "description", content: "Attack techniques, vulnerabilities and affected parts of the ship found in this report, with the evidence." },
    ],
  }),
  // A report that came from a feed lives on its news page ("Full analysis" tab); only reports without a
  // news item (for example manual imports before mirroring) are shown here on their own.
  beforeLoad: async ({ params }) => {
    const idx=memberIndex();
    if(idx){
      const item=idx.items.find(i=>i.report_id===params.id);
      if(item) throw redirect({to:"/news/$id",params:{id:item.id},search:{view:"analysis"},replace:true});
      throw redirect({to:"/feed",replace:true});
    }
    const { data } = await supabase.from("feed_items").select("id").eq("report_id", params.id).limit(1);
    const itemId = data?.[0]?.id;
    if (itemId) throw redirect({ to: "/news/$id", params: { id: itemId }, search: { view: "analysis" }, replace: true });
  },
  component: ReportView,
});

function ReportView() {
  const { id } = Route.useParams();
  const t = useT();
  const nav = useNavigate();
  const report = useQuery({ queryKey: ["report", id], queryFn: async () => {
    const r = await supabase.from("reports").select("*").eq("id", id).single(); if (r.error) throw r.error; return r.data; } });
  const r = report.data;
  return (
    <div className="page-wide space-y-5">
      <header className="space-y-3">
        <Link to="/feed" className="inline-flex items-center gap-1 text-xs text-muted-foreground ease-ui hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />{t("All news")}</Link>
        {r ? <>
          <h2 className="max-w-4xl text-[22px] font-semibold leading-tight tracking-[-0.02em]">{r.title}</h2>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground/80">{r.source || t("Unknown source")}</span><span aria-hidden>·</span>
            <Mono className="text-[11px]">{r.published_date ?? t("date unknown")}</Mono>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline"><Link to="/architecture" search={{ item: r.id }}><Ship className="h-3.5 w-3.5" />{t("View on ship")}</Link></Button>
            {r.url && <Button asChild size="sm" variant="ghost"><a href={r.url} target="_blank" rel="noreferrer">{t("Read the original")}<ExternalLink className="h-3.5 w-3.5" /></a></Button>}
          </div>
        </> : report.isLoading && <Skeleton className="h-8 w-2/3" />}
      </header>
      <ReportAnalysis reportId={id} onDeleted={() => nav({ to: "/feed" })} />
    </div>
  );
}
