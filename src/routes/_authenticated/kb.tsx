import { ResetFilters } from "@/components/WorkspaceDesign";
import { isMemberView } from "@/lib/accessMode";
import { memberCatalog } from "@/lib/workspace.functions";
import { useT } from "@/lib/i18n";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { PageGuide } from "@/components/PageGuide";
import { useRole } from "@/lib/useRole";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Database, Loader2, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { syncKnowledgeBase } from "@/lib/extract.functions";
import { fetchEquivalence, fetchKbSync } from "@/lib/data";
import { Badge, EmptyState, Mono, Section, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConceptsEditor } from "@/components/ConceptsEditor";

export const Route = createFileRoute("/_authenticated/kb")({
  head: () => ({
    meta: [
      { title: "Knowledge base — Maribly" },
      { name: "description", content: "MITRE ATT&CK Enterprise, ICS, ATLAS and EMB3D techniques used to validate extracted TTPs." },
      { property: "og:title", content: "Knowledge base — Maribly" },
      { property: "og:description", content: "MITRE ATT&CK Enterprise, ICS, ATLAS and EMB3D techniques used to validate extracted TTPs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: KbPage,
});

const FRAMEWORKS = ["ATT&CK Enterprise", "ATT&CK ICS", "ATLAS", "EMB3D"];

function KbPage() {
  return <KbPageInner />;
}

function KbPageInner() {
  const tr=useT();
  const [framework,setFramework]=useState("");
  const qc = useQueryClient();
  const sync = useServerFn(syncKnowledgeBase);
  // Everyone can browse the catalogs; syncing them from MITRE stays with the owner (checked on the server too).
  const { isOwner } = useRole();
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const meta = useQuery({ queryKey: ["kb_sync"], queryFn: fetchKbSync });
  const search = useQuery({
    queryKey: ["kb_search", q,framework], enabled: q.trim().length >= 2,
    queryFn: async () => {
      const s = q.trim().replace(/[%,()]/g, "");
      if(isMemberView())return memberCatalog({data:{q:s,framework}});
      const request = supabase.from("kb_techniques").select("framework,technique_id,name,tactics,deprecated").or(`technique_id.ilike.%${s}%,name.ilike.%${s}%`).order("technique_id").limit(50);
      const r=await (framework?request.eq("framework",framework):request);
      if (r.error) throw r.error; return r.data;
    },
  });

  async function runSync() {
    setBusy(true);
    try { const res = await sync(); toast.success(`Synced ${res.map((r) => `${r.framework}: ${r.count}`).join(" · ")}`); qc.invalidateQueries({ queryKey: ["kb_sync"] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Sync failed"); }
    finally { setBusy(false); }
  }

  return (
    <div className="page-wide space-y-6">
      <PageHeader eyebrow="Research" title="Knowledge base" description="The official technique lists every AI finding is checked against — MITRE ATT&CK (Enterprise and ICS), ATLAS for AI systems and EMB3D for embedded devices. A technique that is not here, or has the wrong name, is flagged for review. CVEs are checked against the U.S. National Vulnerability Database."
        actions={isOwner && <Button onClick={runSync} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{busy ? "Syncing… (≈1 min)" : "Sync now"}</Button>} />
      <PageGuide id="kb" steps={["These are the official MITRE technique lists that every AI answer is checked against.", "Press Sync now about once a month to pick up MITRE updates.", "Search by ID or name. A technique the AI names that is missing here, or misnamed, is flagged for review."]} />
      <details className="card-surface p-3"><summary className="cursor-pointer text-sm font-medium">{tr("Catalogue versions and sync dates")}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {FRAMEWORKS.map((f) => {
          const m = meta.data?.find((x) => x.framework === f);
          return (
            <div key={f} className="card-surface p-4">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-muted-foreground">{f}<Database className="h-4 w-4 text-teal" /></div>
              {meta.isLoading ? <Skeleton className="mt-2 h-7 w-20" /> : <div className="mt-1.5 font-mono text-2xl font-semibold">{m?.technique_count ?? 0}</div>}
              <div className="mt-1 text-[11px] text-muted-foreground">{meta.isLoading ? "Loading…" : m ? <>version <Mono className="text-[11px]">{m.kb_version || "?"}</Mono> · {new Date(m.synced_at).toLocaleString()}</> : "Not synced yet"}</div>
            </div>
          );
        })}
      </div>
      </details>
      <Tabs defaultValue="techniques">
      <TabsList className="scroll-row justify-start"><TabsTrigger value="techniques">Techniques</TabsTrigger><TabsTrigger value="equivalences">Equivalences</TabsTrigger><TabsTrigger value="concepts">Concepts</TabsTrigger></TabsList>
      <TabsContent value="techniques">
      <Section title="Browse techniques">
        <div className="border-b p-3">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label={tr("Find technique or tactic")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by ID or name, e.g. T0856 or spoof" className="pl-9" /></div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs"><select aria-label={tr("Framework")} value={framework} onChange={e=>setFramework(e.target.value)} className="h-9 rounded-lg border bg-background px-2"><option value="">{tr("All")}</option>{FRAMEWORKS.map(f=><option key={f}>{f}</option>)}</select>
          {["T0856","spoof","T1078"].map(s=><button type="button" className="min-h-8 rounded-lg border px-3 text-primary" key={s} onClick={()=>setQ(s)}>{s}</button>)}
            {q.trim().length>=2&&search.data&&<span className="text-muted-foreground">{tr("Results")} · {search.data.length}{search.data.length===50?"+":""}</span>}
            {(framework||q)&&<ResetFilters onReset={()=>{setQ("");setFramework("");}}/>}
          </div>
        </div>
        {q.trim().length < 2 ? <EmptyState title="Type at least 2 characters to search" /> : search.isLoading ? <div className="p-4"><Skeleton className="h-24" /></div> : (
          <div className="overflow-x-auto"><table className="w-full text-[13px]">
            <tbody className="divide-y">
              {(search.data ?? []).map((t) => (
                <tr key={t.framework + t.technique_id} className="hover:bg-muted/40">
                  <td className="w-32 px-4 py-2"><Link className="text-primary hover:underline" to="/technique/$id" params={{id:t.technique_id}} search={{framework:t.framework}}><Mono className="font-semibold">{t.technique_id}</Mono></Link></td>
                  <td className="px-4 py-2">{t.name}{t.deprecated && <Badge tone="mismatch" className="ml-2">deprecated</Badge>}</td>
                  <td className="px-4 py-2 text-[11px] text-muted-foreground">{t.tactics.join(", ")}</td>
                  <td className="px-4 py-2 text-right"><Badge>{t.framework}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {search.data?.length === 0 && <EmptyState title="No techniques match" />}
      </Section>
      </TabsContent>
      <TabsContent value="equivalences"><EquivalenceEditor /></TabsContent>
      <TabsContent value="concepts"><ConceptsEditor /></TabsContent>
      </Tabs>
    </div>
  );
}

function EquivalenceEditor() {
  const qc = useQueryClient();
  const eq = useQuery({ queryKey: ["equivalence"], queryFn: fetchEquivalence });
  const [f, setF] = useState({ enterprise_id: "", ics_id: "", relation: "related", notes: "" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["equivalence"] });
  async function add() {
    const row = { ...f, enterprise_id: f.enterprise_id.trim().toUpperCase(), ics_id: f.ics_id.trim().toUpperCase(), source: "curated" };
    if (!/^T1\d{3}(\.\d{3})?$/.test(row.enterprise_id) || !/^T0\d{3}$/.test(row.ics_id)) { toast.error("Use an Enterprise id (T1xxx) and an ICS id (T0xxx)"); return; }
    const { error } = await supabase.from("technique_equivalence").upsert(row);
    if (error) toast.error(error.message); else { setF({ enterprise_id: "", ics_id: "", relation: "related", notes: "" }); refresh(); }
  }
  async function remove(e: string, i: string) {
    const { error } = await supabase.from("technique_equivalence").delete().eq("enterprise_id", e).eq("ics_id", i);
    if (error) toast.error(error.message); else refresh();
  }
  const rows = [...(eq.data ?? [])].sort((a, b) => (a.source === b.source ? a.enterprise_id.localeCompare(b.enterprise_id) : a.source === "curated" ? -1 : 1));
  return (
    <Section title="Enterprise ↔ ICS equivalences">
      <p className="border-b px-4 py-2.5 text-[11px] text-muted-foreground">The reference threat model uses ATT&CK for ICS, EMB3D and ATLAS. Enterprise techniques are compared with it through these ICS equivalents. "Same name" pairs are rebuilt automatically on every sync; curated pairs are yours to edit.</p>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Input value={f.enterprise_id} onChange={(e) => setF({ ...f, enterprise_id: e.target.value })} placeholder="Enterprise id, e.g. T1190" className="w-44" />
        <Input value={f.ics_id} onChange={(e) => setF({ ...f, ics_id: e.target.value })} placeholder="ICS id, e.g. T0866" className="w-36" />
        <select value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} className="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="related">related</option><option value="same name">same name</option>
        </select>
        <Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Notes (optional)" className="min-w-40 flex-1" />
        <Button size="sm" onClick={add}><Plus className="h-3.5 w-3.5" />Add</Button>
      </div>
      {eq.isLoading ? <div className="p-4"><Skeleton className="h-24" /></div> : rows.length === 0 ? <EmptyState title="No equivalences yet — run Sync now" /> : (
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full text-[13px]"><tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.enterprise_id + r.ics_id} className="hover:bg-muted/40">
                <td className="w-28 px-4 py-2"><Mono className="font-semibold">{r.enterprise_id}</Mono></td>
                <td className="w-10 text-muted-foreground">↔</td>
                <td className="w-24 px-2 py-2"><Mono className="font-semibold">{r.ics_id}</Mono></td>
                <td className="px-2 py-2"><Badge tone={r.relation === "same name" ? "valid" : "info"}>{r.relation}</Badge> <Badge tone="neutral">{r.source}</Badge></td>
                <td className="px-2 py-2 text-[11px] text-muted-foreground">{r.notes}</td>
                <td className="px-4 py-2 text-right">{r.source === "curated" && <Button size="sm" variant="ghost" onClick={() => remove(r.enterprise_id, r.ics_id)} aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></Button>}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      )}
    </Section>
  );
}
