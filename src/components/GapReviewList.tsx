import { useEffect, useRef, useState } from "react";
import { shortSource } from "@/lib/plain";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NoveltyBadge } from "@/components/Novelty";
import { relatedReviewChanges, type GapFinding } from "@/lib/gapSummary";
import type { Review } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Why } from "@/components/Why";
import { whyGap } from "@/lib/decision";
import { useNovelty } from "@/lib/useNovelty";
import { useT } from "@/lib/i18n";
import { useRole } from "@/lib/useRole";
import { addToThreatModel, modelTarget, removeAdditions } from "@/lib/threatModel";
import { ShieldPlus, Sparkles } from "lucide-react";

const keyOf = (f: GapFinding) => `${f.extraction_id}|${f.component_id}|${f.ttp.framework}|${f.ttp.id}`;
export function GapReviewList({ findings, allFindings = findings, names, reviews = [], only: onlyP, grouped: groupedP, suggested }: { findings: GapFinding[]; allFindings?: GapFinding[]; names: Record<string,string>; reviews?: Review[]; only?: boolean; grouped?: boolean; suggested?: Map<string, number> }) {
  const byKeys = useRef(false);
  const t = useT(); const qc = useQueryClient(); const nov = useNovelty(); const { canEdit } = useRole(); const [adding,setAdding]=useState(false); const [onlyS, setOnly] = useState(false); const only = onlyP ?? onlyS; const [cursor, setCursor] = useState(0); const [expanded, setExpanded] = useState<Record<string,boolean>>({}); const [selected,setSelected]=useState<Set<string>>(new Set());
  const saving = useRef(false);
  const [pending,setPending]=useState<Record<string,string>>({});
  const decision=(f:GapFinding)=>pending[keyOf(f)] ?? (f.review !== "pending" ? f.review : reviews.some(r=>r.extraction_id===f.extraction_id && r.decision==="unsure" && ((r.mapping_type==="ttp" && r.mapping_key===`${f.ttp.framework}|${f.ttp.id}`)||(r.mapping_type==="direct_component" && r.mapping_key===f.component_id))) ? "unsure" : "pending");
  const [groupedS,setGrouped]=useState(false); const grouped = groupedP ?? groupedS;
  useEffect(()=>{setCursor(0);setSelected(new Set());},[only,grouped]);
  const gkey=(f:GapFinding)=>`${f.component_id}|${f.ttp.framework}|${f.ttp.id}`;
  const units:GapFinding[][]=(grouped?[...findings.reduce((m,f)=>m.set(gkey(f),[...(m.get(gkey(f))??[]),f]),new Map<string,GapFinding[]>()).values()]:findings.map(f=>[f])).map((u,i)=>({u,i,s:suggested?.get(gkey(u[0]!))??0})).sort((a,b)=>b.s-a.s||a.i-b.i).map(x=>x.u);
  const udec=(u:GapFinding[])=>{const ds=new Set(u.map(decision));return ds.size===1?[...ds][0]!:"pending";};
  const ukey=(u:GapFinding[])=>grouped?gkey(u[0]!):keyOf(u[0]!);
  const shownU=units.filter(u=>!only||udec(u)==="pending");
  const shown=shownU.map(u=>u[0]!);
  async function save(items: GapFinding[], d: string) {
    if (!canEdit || saving.current || !items.length || items.some(f => f.context_only)) return;
    const related = relatedReviewChanges(allFindings, items, reviews, d);
    if (related.length) {
      const pairs = related.slice(0, 5).map(f => `${f.component_id} · ${f.ttp.id} · ${f.report.title.slice(0,80)}`).join("\n");
      if (!window.confirm(t("Shared technique or component decisions will also change {n} other findings. Continue?", {n: related.length}) + "\n\n" + pairs)) return;
    }
    if (items.length > 1) {
      const action = d === "accept" ? t("Confirm") : d === "reject" ? t("Dismiss") : t("Not sure");
      const reports = new Set(items.map(f => f.report.id)).size;
      const preview = items.slice(0, 5).map(f => `${f.component_id} · ${f.ttp.id} · ${f.report.title.slice(0,90)}`).join("\n");
      if (!window.confirm(t("{action} — apply to {n} findings across {r} reports?", { action, n: items.length, r: reports }) + "\n\n" + preview + (items.length > 5 ? "\n…" : ""))) return;
    }
    saving.current = true;
    try {
    const before={...pending}; const writes=new Map<string,{extraction_id:string;report_id:string;mapping_type:string;mapping_key:string;decision:string;corrected_component_id:null;updated_at:string}>();
    for(const f of items) for(const [type,key] of [["ttp",`${f.ttp.framework}|${f.ttp.id}`],["direct_component",f.component_id]] as const) writes.set(`${f.extraction_id}|${type}|${key}`,{extraction_id:f.extraction_id,report_id:f.report.id,mapping_type:type,mapping_key:key,decision:d,corrected_component_id:null,updated_at:new Date().toISOString()});
    const previous=[...writes.values()].map(w=>reviews.find(r=>r.extraction_id===w.extraction_id && r.mapping_type===w.mapping_type && r.mapping_key===w.mapping_key));
    setPending(p=>({...p,...Object.fromEntries(items.map(f=>[keyOf(f),d]))})); setSelected(new Set());
    const {error}=await supabase.from("expert_reviews").upsert([...writes.values()],{onConflict:"extraction_id,mapping_type,mapping_key"});
    if(error){setPending(before);toast.error(error.message);return;}
    await qc.invalidateQueries({queryKey:["reviews"]});
    setPending({});
    toast.success(t(d === "unsure" ? "{n} finding(s) marked not sure" : d === "accept" ? "{n} finding(s) confirmed" : "{n} finding(s) dismissed", { n: items.length }),{action:{label:t("Undo"),onClick:async()=>{
      for(const [i,w] of [...writes.values()].entries()) {
        const old=previous[i];
        const r=old ? await supabase.from("expert_reviews").upsert(old,{onConflict:"extraction_id,mapping_type,mapping_key"}) : await supabase.from("expert_reviews").delete().eq("extraction_id",w.extraction_id).eq("mapping_type",w.mapping_type).eq("mapping_key",w.mapping_key);
        if(r.error){toast.error(t("Could not undo"));return;}
      }
      setPending(before);qc.invalidateQueries({queryKey:["reviews"]});
    }}});
    } finally { saving.current = false; }
  }
  // A confirmed gap can go straight into the threat model; it then stops being a gap on every page.
  async function addModel(units: GapFinding[][]) {
    if (!canEdit || units.some(u => u.some(f => f.context_only || f.low_confidence))) return;
    if (units.length > 1 && !window.confirm(t("Add {n} confirmed groups to the threat model?", {n: units.length}))) return;
    setAdding(true);
    try {
      const added = await addToThreatModel(units.flat());
      const refresh = () => { qc.invalidateQueries({ queryKey: ["known_threats"] }); qc.invalidateQueries({ queryKey: ["threat_model_additions"] }); };
      refresh();
      if (!added.length) { toast.message(t("Already in the reference threat model.")); return; }
      toast.success(t("{n} added to the reference threat model", { n: added.length }), { action: { label: t("Undo"), onClick: async () => { try { await removeAdditions(added); refresh(); } catch { toast.error(t("Could not undo")); } } } });
    } catch (e) { toast.error((e as Error).message); }
    finally { setAdding(false); }
  }
  const addable = shownU.filter(u=>udec(u)==="accept" && !u.some(f=>f.low_confidence || f.context_only) && modelTarget(u[0]!));
  useEffect(()=>{const h=(e:KeyboardEvent)=>{if((e.target as HTMLElement).closest("input,textarea,select,[role=dialog]")||e.ctrlKey||e.metaKey||e.altKey)return;const f=shown[cursor];if(e.key==="j"||e.key==="k"){e.preventDefault();byKeys.current=true;setCursor(i=>Math.max(0,Math.min(shown.length-1,i+(e.key==="j"?1:-1))));}else if(!e.repeat&&canEdit&&f&&["a","r","u"].includes(e.key)){e.preventDefault();save(shownU[cursor]!,e.key==="a"?"accept":e.key==="r"?"reject":"unsure");}else if(f&&e.key==="e"){setExpanded(v=>({...v,[keyOf(f)]:!v[keyOf(f)]}));}else if(f&&e.key==="o"&&f.report.url)window.open(f.report.url,"_blank","noopener");};window.addEventListener("keydown",h);return()=>window.removeEventListener("keydown",h);});
  // Follow the cursor only when j/k moved it, so the page does not jump when the list appears or a row is clicked.
  useEffect(()=>{if(!byKeys.current)return;byKeys.current=false;document.querySelector(`[data-gap-index="${cursor}"]`)?.scrollIntoView({block:"nearest"});},[cursor]);
  return <div className="space-y-3"><div className="flex flex-wrap items-center gap-3 border-y py-3 text-xs">{onlyP===undefined && <><label className="flex items-center gap-2"><input type="checkbox" checked={only} onChange={e=>{setOnly(e.target.checked);}}/>{t("Hide checked")}</label><div className="flex rounded-md border p-0.5" role="group" aria-label={t("Review mode")}>{([["Per finding",false],["Per distinct gap",true]] as const).map(([l,v])=><button key={l} aria-pressed={grouped===v} onClick={()=>setGrouped(v)} className={cn("rounded px-2 py-1",grouped===v&&"bg-muted font-medium")}>{t(l)}</button>)}</div></>}<span className="mr-auto" role="status">{t("{gaps} distinct gap(s) · {findings} finding(s) · {confirmed} confirmed", { gaps: new Set(findings.map(gkey)).size, findings: findings.length, confirmed: units.filter(u=>udec(u)==="accept").length })}</span>{canEdit&&<><label className="flex items-center gap-1"><input type="checkbox" checked={shownU.length>0&&shownU.every(u=>selected.has(ukey(u)))} onChange={e=>setSelected(e.target.checked?new Set(shownU.map(ukey)):new Set())}/>{t("Select all")}</label><Button size="sm" variant="outline" disabled={!canEdit||!selected.size} onClick={()=>save(shownU.filter(u=>selected.has(ukey(u))).flat(),"accept")}>{t("Confirm selected")}</Button><Button size="sm" variant="outline" disabled={!canEdit||!selected.size} onClick={()=>save(shownU.filter(u=>selected.has(ukey(u))).flat(),"reject")}>{t("Dismiss selected")}</Button></>}{canEdit&&addable.length>0&&<Button size="sm" disabled={adding} onClick={()=>addModel(addable)} title={t("Write the confirmed findings into the reference threat model so they stop counting as gaps")}><ShieldPlus className="h-3.5 w-3.5"/>{t("Add confirmed to threat model ({n})", { n: addable.length })}</Button>}</div>
    {!shown.length && <div className="py-12 text-center text-sm text-muted-foreground">{findings.length?t("Nothing left unchecked. Turn off ‘Hide checked’ to see everything."):t("No findings match these filters.")}</div>}
    {shownU.map((u,i)=>{const f=u[0]!;const k=ukey(u);const d=udec(u);return <article key={k} data-gap-index={i} onFocus={()=>setCursor(i)} className={cn("rounded-md border bg-card p-4 ease-ui",i===cursor&&"border-primary")}><div className={canEdit?"grid grid-cols-[auto_minmax(0,1fr)] gap-3":"grid min-w-0"}>{canEdit&&<input aria-label={`Select ${f.component_id} ${f.ttp.id}`} type="checkbox" className="mt-1" checked={selected.has(k)} onChange={e=>setSelected(s=>{const n=new Set(s);e.target.checked?n.add(k):n.delete(k);return n;})}/>}<div className="min-w-0"><div className="flex flex-wrap gap-2 text-sm"><Link to="/component/$id" params={{id:f.component_id}} className="font-semibold hover:underline">{f.component_id} · {names[f.component_id] ?? f.component_id}</Link><NoveltyBadge n={f.novelty}/>{suggested?.has(gkey(f))&&<span title={t("Reported by at least two distinct outlets with high confidence")} className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"><Sparkles className="h-3 w-3"/>{t("Suggested · {n} sources", { n: suggested.get(gkey(f)) ?? 0 })}</span>}{nov&&<Why title={t("Why this label?")} lines={()=>whyGap(f,{nov})}/>}{grouped&&<span className="text-xs text-muted-foreground">{t("{n} finding(s) · {r} report(s) · one decision applies to all", { n: u.length, r: new Set(u.map(x=>x.report.id)).size })}</span>}</div><p className="mt-1 text-sm font-medium">{f.ttp.id} · {f.ttp.official_name ?? f.ttp.name}</p><Link to="/reports/$id" params={{id:f.report.id}} className="mt-1 block text-xs text-primary hover:underline">{shortSource(f.report.source)} · {f.report.title}</Link>{f.low_confidence&&<p className="mt-1 text-xs text-warning-foreground">{t("Low confidence")}</p>}<p className={cn("mt-3 text-sm italic text-muted-foreground",!expanded[keyOf(f)]&&"line-clamp-2")}>“{f.ttp.evidence_text}”</p><div className="mt-3 flex flex-wrap items-center gap-2">{grouped && u.length>1 && <details className="w-full"><summary className="cursor-pointer text-primary">{t("Review all evidence")}</summary>{u.map(x=><div key={keyOf(x)} className="border-b py-2 text-xs"><Link to="/reports/$id" params={{id:x.report.id}} className="font-medium">{x.report.title}</Link><p className="mt-1 text-muted-foreground">{x.ttp.evidence_text}</p></div>)}</details>}{canEdit && <><Button size="sm" variant="outline" className={cn(d==="accept"&&"bg-success text-success-foreground")} onClick={()=>save(u,"accept")}>{t("Confirm")}</Button><Button size="sm" variant="outline" className={cn(d==="reject"&&"bg-destructive text-destructive-foreground")} onClick={()=>save(u,"reject")}>{t("Dismiss")}</Button><Button size="sm" variant="outline" onClick={()=>save(u,"unsure")}>{t("Not sure")}</Button></>}{canEdit&&d==="accept"&&!u.some(x=>x.low_confidence || x.context_only)&&<Button size="sm" variant="outline" disabled={adding||!modelTarget(f)} title={modelTarget(f)?t("Write this into the reference threat model so it stops counting as a gap"):t("Enterprise technique without an ATT&CK ICS equivalent: add it in the threat-model file instead")} onClick={()=>addModel([u])}><ShieldPlus className="h-3.5 w-3.5"/>{t("Add to threat model")}</Button>}<Button size="sm" variant="ghost" onClick={()=>setExpanded(v=>({...v,[keyOf(f)]:!v[keyOf(f)]}))}>{expanded[keyOf(f)]?t("Show less"):t("Show more")}</Button></div></div></div></article>;})}
  </div>;
}