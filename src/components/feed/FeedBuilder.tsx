import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EMPTY_DEF, matchDefinition, type Concept, type ConceptType, type FeedDefinition, type Group, type AlertRule } from "@/lib/feedQuery";
import type { FeedCard } from "@/lib/useFeed";
import type { Component } from "@/lib/analysis";
import type { FeedSource } from "@/lib/feedData";
import type { KbTech } from "@/lib/feedStore";
import { cn } from "@/lib/utils";

const TYPES: [ConceptType, string][] = [["component", "Component"], ["technique", "Technique"], ["cve", "CVE"], ["vendor", "Vendor / product"], ["actor", "Threat actor"], ["malware", "Malware"], ["keyword", "Keyword"]];
const ICONS = ["sparkles", "radar", "satellite", "anchor", "shield", "zap"];

export type BuilderValue = { id?: string; name: string; icon: string; definition: FeedDefinition; alert: AlertRule };

export function FeedBuilder({ open, onOpenChange, initial, cards, components, sources, kb, onSave, onDelete }: {
  open: boolean; onOpenChange: (o: boolean) => void; initial: BuilderValue | null; cards: FeedCard[]; components: Component[]; sources: FeedSource[]; kb: KbTech[];
  onSave: (v: BuilderValue) => void; onDelete?: (id: string) => void;
}) {
  const [v, setV] = useState<BuilderValue>(initial ?? { name: "", icon: "sparkles", definition: EMPTY_DEF, alert: {} });
  const [key, setKey] = useState(initial?.id ?? "new");
  if ((initial?.id ?? "new") !== key) { setKey(initial?.id ?? "new"); setV(initial ?? { name: "", icon: "sparkles", definition: EMPTY_DEF, alert: {} }); }
  const def = v.definition;
  const setDef = (p: Partial<FeedDefinition>) => setV({ ...v, definition: { ...def, ...p } });
  const setGroup = (i: number, g: Group | null) => setDef({ groups: g ? def.groups.map((x, j) => (j === i ? g : x)) : def.groups.filter((_, j) => j !== i) });
  const preview = useMemo(() => cards.filter((c) => matchDefinition(c, def)).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)), [cards, def]);
  const entityOptions = useMemo(() => ({
    vendor: [...new Set(cards.flatMap((c) => c.tech))], actor: [...new Set(cards.flatMap((c) => c.actors))], malware: [...new Set(cards.flatMap((c) => c.malware))],
    cve: [...new Set(cards.flatMap((c) => [...c.cves, ...c.kev]))],
  }), [cards]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(var(--vh)*90)] max-w-4xl overflow-auto">
        <DialogHeader><DialogTitle>{v.id ? "Edit saved search" : "New saved search"}</DialogTitle></DialogHeader>
        <div className="grid gap-5 md:grid-cols-[1fr_300px]">
          <div className="space-y-3 text-xs">
            <div className="flex gap-2">
              <Input placeholder="Feed name, e.g. GNSS & AIS spoofing" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
              <select aria-label="Icon" value={v.icon} onChange={(e) => setV({ ...v, icon: e.target.value })} className="h-9 rounded-md border bg-background px-2">{ICONS.map((i) => <option key={i}>{i}</option>)}</select>
            </div>
            {def.groups.map((g, i) => (
              <div key={i} className="rounded-md border p-2.5">
                <div className="mb-2 flex items-center gap-2">
                  {i > 0 && <span className="font-mono text-[10px] text-muted-foreground">AND</span>}
                  <select aria-label="Group operator" value={g.op} onChange={(e) => setGroup(i, { ...g, op: e.target.value as Group["op"] })} className="h-7 rounded border bg-background px-1.5">
                    <option value="ANY">any of (OR)</option><option value="ALL">all of (AND)</option><option value="NOT">none of (NOT)</option>
                  </select>
                  {def.groups.length > 1 && <button onClick={() => setGroup(i, null)} className="ml-auto text-muted-foreground hover:text-foreground" aria-label="Remove group"><X className="h-3.5 w-3.5" /></button>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {g.concepts.map((k, j) => (
                    <span key={j} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", g.op === "NOT" && "border-destructive/40 text-destructive")}>
                      <span className="text-[11px] text-muted-foreground">{k.type}</span>{k.label}
                      <button aria-label={`Remove ${k.label}`} onClick={() => setGroup(i, { ...g, concepts: g.concepts.filter((_, x) => x !== j) })}><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
                <ConceptAdder components={components} kb={kb} entities={entityOptions} onAdd={(k) => setGroup(i, { ...g, concepts: [...g.concepts, k] })} />
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setDef({ groups: [...def.groups, { op: "ALL", concepts: [] }] })}>+ Add condition group</Button>

            <div className="grid grid-cols-2 gap-2 rounded-md border p-2.5">
              <label className="flex items-center gap-1.5">Match in
                <select value={def.matchIn} onChange={(e) => setDef({ matchIn: e.target.value as "title" | "all" })} className="h-7 rounded border bg-background px-1.5"><option value="all">title & content</option><option value="title">title only</option></select></label>
              <label className="flex items-center gap-1.5">Min relevance <input type="number" min={0} max={1} step={0.05} value={def.minRelevance} onChange={(e) => setDef({ minRelevance: Number(e.target.value) })} className="h-7 w-16 rounded border bg-background px-1.5" /></label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.gapsOnly} onChange={(e) => setDef({ gapsOnly: e.target.checked })} />Only items with new attack paths</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.kevOnly} onChange={(e) => setDef({ kevOnly: e.target.checked })} />Only KEV CVEs</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.includeDownstream} onChange={(e) => setDef({ includeDownstream: e.target.checked })} />Include parts that depend on them</label>
            </div>
            <div className="rounded-md border p-2.5">
              <div className="mb-1 font-medium">Sources <span className="font-normal text-muted-foreground">(none selected = all)</span></div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">{sources.map((s) => (
                <label key={s.id} className="flex items-center gap-1"><input type="checkbox" checked={def.sources.includes(s.id)} onChange={(e) => setDef({ sources: e.target.checked ? [...def.sources, s.id] : def.sources.filter((x) => x !== s.id) })} />{s.name}</label>
              ))}</div>
            </div>
            <div className="rounded-md border p-2.5">
              <div className="mb-1 font-medium">Alerts</div>
              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!v.alert.enabled} onChange={(e) => setV({ ...v, alert: { ...v.alert, enabled: e.target.checked, onGap: v.alert.onGap ?? true, onKev: v.alert.onKev ?? true } })} />Notify me</label>
                <label className="flex items-center gap-1"><input type="checkbox" disabled={!v.alert.enabled} checked={!!v.alert.onGap} onChange={(e) => setV({ ...v, alert: { ...v.alert, onGap: e.target.checked } })} />new attack paths</label>
                <label className="flex items-center gap-1"><input type="checkbox" disabled={!v.alert.enabled} checked={!!v.alert.onKev} onChange={(e) => setV({ ...v, alert: { ...v.alert, onKev: e.target.checked } })} />KEV CVE</label>
                <label className="flex items-center gap-1">relevance ≥ <input type="number" disabled={!v.alert.enabled} min={0} max={1} step={0.05} value={v.alert.minRelevance ?? ""} onChange={(e) => setV({ ...v, alert: { ...v.alert, minRelevance: e.target.value === "" ? null : Number(e.target.value) } })} className="h-6 w-14 rounded border bg-background px-1" /></label>
              </div>
            </div>
          </div>
          <div className="text-xs">
            <div className="mb-1.5 font-medium">Live preview <span className="font-normal text-muted-foreground">· {preview.length} matching</span></div>
            <ol className="space-y-1.5">
              {preview.slice(0, 10).map((c) => (
                <li key={c.item.id} className="rounded border p-2"><div className="line-clamp-2 font-medium">{c.item.title}</div><div className="text-[10px] text-muted-foreground">{c.source?.name} · {new Date(c.date).toLocaleDateString()}</div></li>
              ))}
              {!preview.length && <li className="text-muted-foreground">Add concepts to see matching items.</li>}
            </ol>
          </div>
        </div>
        <DialogFooter>
          {v.id && onDelete && <Button variant="ghost" className="mr-auto text-destructive" onClick={() => onDelete(v.id!)}>Delete feed</Button>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!v.name.trim()} onClick={() => onSave(v)}>Save feed</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConceptAdder({ components, kb, entities, onAdd }: { components: Component[]; kb: KbTech[]; entities: Record<"vendor" | "actor" | "malware" | "cve", string[]>; onAdd: (k: Concept) => void }) {
  const [type, setType] = useState<ConceptType>("component");
  const [q, setQ] = useState("");
  const lq = q.toLowerCase();
  const opts: Concept[] = !q ? [] :
    type === "component" ? components.filter((c) => `${c.id} ${c.name}`.toLowerCase().includes(lq)).slice(0, 8).map((c) => ({ type, value: c.id, label: `${c.id} ${c.name}` }))
    : type === "technique" ? kb.filter((t) => !t.deprecated && `${t.technique_id} ${t.name}`.toLowerCase().includes(lq)).slice(0, 8).map((t) => ({ type, value: t.technique_id, label: `${t.technique_id} ${t.name}` }))
    : type === "keyword" ? [] : entities[type].filter((x) => x.toLowerCase().includes(lq)).slice(0, 8).map((x) => ({ type, value: x, label: x }));
  const free = () => { if (q.trim()) { onAdd({ type, value: type === "cve" ? q.trim().toUpperCase() : q.trim(), label: q.trim() }); setQ(""); } };
  return (
    <div className="relative mt-2 flex gap-1.5">
      <select aria-label="Concept type" value={type} onChange={(e) => setType(e.target.value as ConceptType)} className="h-7 rounded border bg-background px-1.5">{TYPES.map(([t, l]) => <option key={t} value={t}>{l}</option>)}</select>
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (opts[0] && type !== "keyword") { onAdd(opts[0]); setQ(""); } else free(); } }}
        placeholder="Type to add…" className="h-7 flex-1 rounded border bg-background px-2" />
      {opts.length > 0 && (
        <div className="absolute left-0 right-0 top-8 z-10 rounded-md border bg-popover p-1 shadow-md">
          {opts.map((o) => <button key={o.value} onClick={() => { onAdd(o); setQ(""); }} className="block w-full truncate rounded px-2 py-1 text-left hover:bg-muted">{o.label}</button>)}
          {type !== "component" && type !== "technique" && <button onClick={free} className="block w-full rounded px-2 py-1 text-left text-muted-foreground hover:bg-muted">Add “{q}”</button>}
        </div>
      )}
    </div>
  );
}
