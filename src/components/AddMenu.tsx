import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FilePlus2, Link2, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { runExtraction } from "@/lib/extract.functions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

const sourceFor = (host: string) => (/maritime\.dot\.gov$/.test(host) ? "MARAD" : /cisa\.gov$/.test(host) ? "CISA" : host.replace(/^www\./, ""));

/** Header "+" menu: new report, or quick add from a pasted URL + text (e.g. MARAD advisories the site blocks from automated fetching). */
export function AddMenu() {
  const [open, setOpen] = useState(false), [dlg, setDlg] = useState(false), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ url: "", title: "", date: "", text: "" });
  const run = useServerFn(runExtraction), nav = useNavigate(), qc = useQueryClient();
  useEffect(() => { const h = () => setDlg(true); window.addEventListener("open-add-from-url", h); return () => window.removeEventListener("open-add-from-url", h); }, []);
  async function save() {
    let host: string;
    try { host = new URL(f.url).hostname; } catch { toast.error("Enter a valid URL"); return; }
    if (f.text.trim().length < 40) { toast.error("Paste the advisory text"); return; }
    const title = f.title.trim() || f.text.trim().split("\n")[0]!.slice(0, 200);
    setBusy(true);
    const { data, error } = await supabase.from("reports").insert({ title, source: sourceFor(host), url: f.url.trim(), published_date: f.date || null, content: f.text }).select("id").single();
    if (error) { setBusy(false); toast.error(error.message); return; }
    try { await run({ data: { reportId: data.id } }); toast.success("Report added and analysed"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Saved; analysis failed — re-run it from the report."); }
    setBusy(false); setDlg(false); setF({ url: "", title: "", date: "", text: "" });
    qc.invalidateQueries();
    nav({ to: "/reports/$id", params: { id: data.id } });
  }
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><Button size="icon" variant="ghost" aria-label="Add" title="Add"><Plus /></Button></PopoverTrigger>
        <PopoverContent align="end" className="w-56 p-1 text-sm">
          <Link to="/reports/new" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"><FilePlus2 className="h-4 w-4" />New report</Link>
          <button onClick={() => { setOpen(false); setDlg(true); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-muted"><Link2 className="h-4 w-4" />Add report from URL</button>
        </PopoverContent>
      </Popover>
      <Dialog open={dlg} onOpenChange={(o) => !busy && setDlg(o)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Add report from URL</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="space-y-1"><Label htmlFor="au">URL</Label><Input id="au" type="url" required value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://www.maritime.dot.gov/msci/2026-…" /></div>
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
              <div className="space-y-1"><Label htmlFor="at">Title (optional)</Label><Input id="at" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="First line of the text if empty" /></div>
              <div className="space-y-1"><Label htmlFor="ad">Published</Label><Input id="ad" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label htmlFor="ax">Text</Label><Textarea id="ax" rows={10} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className="font-mono text-xs" placeholder="Paste the advisory text…" /></div>
            <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{busy ? "Analysing…" : "Add and analyse"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
