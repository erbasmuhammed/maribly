import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { runExtraction } from "@/lib/extract.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { PipelineProgress } from "@/components/PipelineProgress";
import { PageHeader } from "@/components/PageHeader";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/reports/new")({
  head: () => ({
    meta: [
      { title: "Add a report — Maribly" },
      { name: "description", content: "Paste a cyber threat intelligence report and analyse it against the ship architecture." },
      { property: "og:title", content: "Add a report — Maribly" },
      { property: "og:description", content: "Paste a cyber threat intelligence report and analyse it against the ship architecture." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewReport,
});

function NewReport() {
  const nav = useNavigate();
  const t = useT();
  const run = useServerFn(runExtraction);
  const [f, setF] = useState({ title: "", source: "", url: "", published_date: "", content: "" });
  const [busy, setBusy] = useState<"idle" | "saving" | "analysing">("idle");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function save(analyse: boolean) {
    if (!f.title.trim() || !f.content.trim()) { toast.error("Title and report text are required."); return; }
    setBusy("saving");
    const { data, error } = await supabase.from("reports").insert({
      title: f.title.trim(), source: f.source.trim(), url: f.url.trim() || null, published_date: f.published_date || null, content: f.content,
    }).select("id").single();
    if (error) { setBusy("idle"); toast.error(error.message); return; }
    if (analyse) {
      setBusy("analysing");
      try { await run({ data: { reportId: data.id } }); toast.success("Analysis complete"); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Analysis failed — you can re-run it from the report."); }
    } else toast.success("Report saved");
    nav({ to: "/reports/$id", params: { id: data.id } });
  }

  const chars = f.content.length;
  return (
    <div className="page-read space-y-6">
    <PageHeader eyebrow={t("Workspace")} title={t("New report")} description={t("Add the source and report text. You can save the report before running the analysis.")} />
    <form onSubmit={(e) => { e.preventDefault(); save(true); }}>
      <div className="desk-report card-surface space-y-5 p-4 sm:p-6">
        <h3><span>01</span>{t("Source details")}</h3>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2"><Label htmlFor="t">{t("Title")} *</Label><Input id="t" required value={f.title} onChange={set("title")} maxLength={300} placeholder="Report title" /></div>
          <div className="space-y-1.5"><Label htmlFor="s">{t("Source")}</Label><Input id="s" value={f.source} onChange={set("source")} placeholder="e.g. Mandiant, CISA, Dragos" maxLength={200} /></div>
          <div className="space-y-1.5"><Label htmlFor="d">{t("Published date")}</Label><Input id="d" type="date" value={f.published_date} onChange={set("published_date")} /></div>
          <div className="space-y-1.5 md:col-span-2"><Label htmlFor="u">URL</Label><Input id="u" type="url" value={f.url} onChange={set("url")} maxLength={1000} placeholder="https://" /></div>
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-end justify-between gap-2"><h3><span>02</span><Label htmlFor="c">{t("Report text")} *</Label></h3><span className="font-mono text-[11px] text-muted-foreground">{chars.toLocaleString()} chars · ~{Math.ceil(chars / 4).toLocaleString()} tokens</span></div>
          <Textarea id="c" required value={f.content} onChange={set("content")} rows={16} className="resize-y bg-background p-4 text-sm leading-relaxed" placeholder="Paste the full report or article text here…" />
        </div>
        {f.content.trim()&&<details className="desk-preview"><summary>{t("Preview")}</summary><article>
          <h4>{f.title}</h4>
          <small>{[f.source,f.published_date].filter(Boolean).join(" · ")}</small>
          <p>{f.content}</p>
        </article></details>}
        <div className="flex flex-wrap items-center gap-3 border-t pt-5">
          <Button type="submit" disabled={busy !== "idle"}>{busy === "analysing" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy === "analysing" ? "Analysing…" : "Analyse"}</Button>
          <Button type="button" variant="outline" disabled={busy !== "idle"} onClick={() => save(false)}>{t("Save without analysing")}</Button>
          <div className="ml-auto"><PipelineProgress active={busy === "analysing"} done={false} /></div>
        </div>
      </div>
    </form>
    </div>
  );
}
