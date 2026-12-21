import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_CONCEPTS, fetchConcepts, saveConcepts, type ConceptEntry } from "@/lib/concepts";
import { Section } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

/** Editable concept dictionary used to expand search terms and AI-feed keywords. */
export function ConceptsEditor() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["concepts"], queryFn: fetchConcepts });
  const [rows, setRows] = useState<{ key: string; synonyms: string; related: string }[]>([]);
  const [dirty, setDirty] = useState(false);
  const load = (c: ConceptEntry[]) => setRows(c.map((x) => ({ key: x.key, synonyms: x.synonyms.join(", "), related: x.related.join(", ") })));
  useEffect(() => { if (q.data && !dirty) load(q.data); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i: number, k: "key" | "synonyms" | "related", v: string) => { setDirty(true); setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };
  async function save() {
    const out = rows.filter((r) => r.key.trim()).map((r) => ({ key: r.key.trim(), synonyms: split(r.synonyms), related: split(r.related) }));
    try { await saveConcepts(out); setDirty(false); await qc.invalidateQueries({ queryKey: ["concepts"] }); qc.invalidateQueries({ queryKey: ["search"] }); toast.success("Concepts saved"); }
    catch (e) { toast.error((e as Error).message); }
  }
  return (
    <Section title="Concepts">
      <p className="border-b px-4 py-2.5 text-[11px] text-muted-foreground">
        Search terms and AI-feed keywords are expanded through these concepts, e.g. searching GNSS also finds GPS. "Related" concepts are also included, with their synonyms.
        Component keywords from the architecture and technique IDs from the knowledge base are added automatically. Searches in "quotes" are never expanded.
      </p>
      <div className="divide-y">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Input aria-label="Concept" value={r.key} onChange={(e) => set(i, "key", e.target.value)} className="w-36 font-medium" />
            <span className="text-muted-foreground">≈</span>
            <Input aria-label="Synonyms" value={r.synonyms} onChange={(e) => set(i, "synonyms", e.target.value)} placeholder="Synonyms, comma separated" className="min-w-56 flex-[3]" />
            <Input aria-label="Related" value={r.related} onChange={(e) => set(i, "related", e.target.value)} placeholder="Related concepts" className="min-w-32 flex-1" />
            <Button size="sm" variant="ghost" aria-label="Remove concept" onClick={() => { setDirty(true); setRows(rows.filter((_, j) => j !== i)); }}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 border-t p-3">
        <Button size="sm" variant="outline" onClick={() => { setDirty(true); setRows([...rows, { key: "", synonyms: "", related: "" }]); }}><Plus className="h-3.5 w-3.5" />Add concept</Button>
        <Button size="sm" variant="ghost" onClick={() => { setDirty(true); load(DEFAULT_CONCEPTS); }}><RotateCcw className="h-3.5 w-3.5" />Restore defaults</Button>
        <Button size="sm" className="ml-auto" disabled={!dirty} onClick={save}><Save className="h-3.5 w-3.5" />Save concepts</Button>
      </div>
    </Section>
  );
}
