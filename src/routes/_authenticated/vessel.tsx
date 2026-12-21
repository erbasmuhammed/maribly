import { ResetFilters, SummaryStrip } from "@/components/WorkspaceDesign";
import { Boxes as GearIcon, Network as SystemIcon, Newspaper as NewsIcon, Tag as VersionIcon } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { WatchButton, useWatch } from "@/components/Watch";
import { SCENARIO_KINDS,scenarioDefinition } from "@/lib/scenario";
import { mentionsVersion } from "@/lib/briefScope";
import { SEA_AREAS } from "@/lib/gnssMap";
import { equipmentMatches, type Equipment } from "@/lib/intel";
import { fetchVessel, saveVessel, type VesselProfile } from "@/lib/vessel";
import { useRole } from "@/lib/useRole";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/vessel")({
  head: () => ({ meta: [{ title: "My ship — Maribly" }] }),
  component: VesselPage,
});

const input = "h-8 w-full rounded-md border bg-background px-2 text-[12.5px] outline-none focus:border-primary/50 disabled:opacity-70";

function VesselPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const {watch,accountKey}=useWatch();
  const key=accountKey?accountKey+":fleet":"";
  const [local,setLocal]=useState<{key:string;profiles:VesselProfile[]}>({key:"",profiles:[]});
  const fleet=local.key===key?local.profiles:[];
  useEffect(()=>{if(!key)return;
    try{
      const items=JSON.parse(localStorage.getItem(key)??"[]");
      if(Array.isArray(items))setLocal({key,profiles:items.filter(p=>p&&typeof p.name==="string"&&Array.isArray(p.equipment)&&p.equipment.every((e:Equipment)=>e&&typeof e.component_id==="string"&&typeof e.vendor==="string"&&typeof e.product==="string"&&(!e.version||typeof e.version==="string")))});
    }catch{setLocal({key,profiles:[]});}
  },[key]);
  function saveLocal(profiles:VesselProfile[]){
    try{localStorage.setItem(key,JSON.stringify(profiles));setLocal({key,profiles});}
    catch{toast.error(t("Storage unavailable"));}
  }
  const { canEdit } = useRole();
  const { cards, components, loading } = useFeed();
  const stored = useQuery({ queryKey: ["vessel"], queryFn: fetchVessel });
  const [draft, setDraft] = useState<VesselProfile | null>(null);
  useEffect(() => { if (stored.data && !draft) setDraft(stored.data); }, [stored.data, draft]);
  const [query,search]=useState("");
  const [matchesOnly,filterMatches]=useState(false);
  const [saving, setSaving] = useState(false);
  const v = draft ?? stored.data ?? { name: "", equipment: [] };
  const dirty = JSON.stringify(v) !== JSON.stringify(stored.data ?? { name: "", equipment: [] });
  const matches = useMemo(() => new Map(v.equipment.map((e) => [e.id, equipmentMatches(e, cards)])), [v.equipment, cards]);
  const hits = new Set([...matches.values()].flat().map((c) => c.item.id)).size;
  const set = (patch: Partial<VesselProfile>) => setDraft({ ...v, ...patch });
  const setEq = (id: string, patch: Partial<Equipment>) => set({ equipment: v.equipment.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const add = () => {search("");filterMatches(false);set({ equipment: [...v.equipment, { id: crypto.randomUUID(), component_id: components[0]?.id ?? "", vendor: "", product: "" }] });};
  const save = async () => {
    setSaving(true);
    try { const clean = { name: v.name.trim(), equipment: v.equipment.filter((e) => e.vendor.trim() || e.product.trim()).map((e) => ({ ...e, vendor: e.vendor.trim(), product: e.product.trim() })) }; await saveVessel(clean); setDraft(clean); await qc.invalidateQueries({ queryKey: ["vessel"] }); toast.success(t("Saved")); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  const name = (id: string) => components.find((c) => c.id === id)?.name ?? id;
  const shown=v.equipment.filter(e=>(!matchesOnly||!!matches.get(e.id)?.length)&&
    [name(e.component_id),e.vendor,e.product,e.version].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="page-read space-y-5">
      <PageHeader eyebrow={t("Workspace")} title={t("My ship")} description={t("List the equipment actually fitted on your vessel (maker, model, version) per part of the reference ship. Maribly then shows the news and vulnerabilities that name it.")}
        actions={canEdit && <Button size="sm" onClick={save} disabled={!dirty || saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{t("Save")}</Button>} />
      <details className="card-surface p-4 text-sm"><summary className="cursor-pointer font-semibold">{t("Local fleet")} · {fleet.length}</summary>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{t("Saved on this device for your account")}</p>
          <button type="button" className="lab-button" disabled={!key||!v.name.trim()||!v.equipment.length} onClick={()=>saveLocal([{name:v.name.trim(),equipment:v.equipment},...fleet.filter(f=>f.name!==v.name.trim())])}>{t("Save a local copy")}</button></div>
        {fleet.map((f,i)=>{
          const relevant=[...new Map(f.equipment.flatMap(e=>equipmentMatches(e,cards)).map(c=>[c.item.id,c])).values()];
          return <div key={f.name} className="mt-3 border-t pt-3">
            <div className="flex items-center justify-between"><strong>{f.name} · {f.equipment.length} / {relevant.length} {t("News")}</strong><button type="button" aria-label={t("Remove")+" "+f.name} className="p-2" onClick={()=>saveLocal(fleet.filter((_,idx)=>idx!==i))}><Trash2 size={15}/></button></div>
            <p className="mb-2 text-xs text-muted-foreground">{f.equipment.map(e=>[e.vendor,e.product,e.version].filter(Boolean).join(" ")).join(" · ")}</p>
            {relevant.length>0&&<ItemList items={relevant} max={5}/>}
          </div>;
        })}
      </details>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{t("Shared inventory · visible to workspace members")}</span><Link className="font-medium text-primary" to="/vulnerabilities">{t("Vulnerabilities")} →</Link></div>
      <section className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <div><h3 className="font-semibold">{t("My operating profile")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{[t(watch.vesselType||"Any vessel"),...SEA_AREAS.filter(x=>watch.areas.includes(x.id)).map(x=>t(x.name)),...components.filter(c=>watch.parts.includes(c.id)).map(c=>c.name)].join(" · ")}</p>
        <p className="mt-1 text-xs text-muted-foreground">{t("Personal filters on this device. Equipment below is shared.")}</p></div><WatchButton/>
      </section>
      {stored.isLoading || loading ? <Skeleton className="h-80 rounded-xl" /> : <>
        <div className="toolbar">
          <label className="flex min-w-[260px] flex-1 items-center gap-2"><span className="shrink-0 text-muted-foreground">{t("Vessel name")}</span><input className={input} value={v.name} disabled={!canEdit} onChange={(e) => set({ name: e.target.value })} placeholder={t("e.g. the vessel or class name")} /></label>
        {!!v.equipment.length&&<input type="search" className="desk-choice" value={query} onChange={e=>search(e.target.value)} aria-label={t("Find equipment")} placeholder={t("Find equipment")}/>}
        {!!v.equipment.length&&<label className="inline-flex items-center gap-2"><input type="checkbox" checked={matchesOnly} onChange={()=>filterMatches(!matchesOnly)}/>{t("With matching news")}</label>}
        {(matchesOnly||query)&&<ResetFilters onReset={()=>{search("");filterMatches(false);}}/>}
        </div>
        {!v.equipment.length ? <div className="card-surface"><EmptyState title={t("No equipment listed yet")}>{canEdit ? t("Add the main systems first: GNSS receiver, radar, AIS, ECDIS, autopilot, engine control, remote-control link.") : t("The owner or an editor can add the vessel's equipment.")}{canEdit && <div className="mt-3"><Button size="sm" onClick={add}><Plus className="h-4 w-4" />{t("Add equipment")}</Button></div>}</EmptyState></div> : (
          <div className="space-y-2">
        <SummaryStrip items={[
          {label:t("Equipment"),value:v.equipment.length,icon:GearIcon},
          {label:t("Systems"),value:new Set(v.equipment.map(e=>e.component_id).filter(Boolean)).size,icon:SystemIcon,tone:"blue"},
          {label:t("Version recorded"),value:v.equipment.filter(e=>e.version?.trim()).length,icon:VersionIcon,tone:"green"},
          {label:t("Matching news"),value:hits,icon:NewsIcon,tone:"amber"}
        ]}/>
        {!shown.length&&<EmptyState title={t("No matching results")}/>}
        {shown.map((e) => { const m = matches.get(e.id) ?? []; return (
          <div key={e.id} className="desk-equipment card-surface p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{name(e.component_id)}</strong>
              <span className="text-xs text-muted-foreground">{t("Matching news")} · {m.length}</span>
            </div>
            <div className="mb-2 flex flex-wrap gap-1">{SCENARIO_KINDS.filter(k=>scenarioDefinition(k).components.some(id=>id===e.component_id)).slice(0,3).map(k=><Link className="lab-button" key={k} to="/scenarios" search={{s:k}}>{t(scenarioDefinition(k).label)} →</Link>)}</div>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_110px_auto] sm:items-center">
                  <select aria-label={t("Ship part")} className={input} value={e.component_id} disabled={!canEdit} onChange={(ev) => setEq(e.id, { component_id: ev.target.value })}>{components.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}</select>
                  <input aria-label={t("Maker")} className={input} placeholder={t("Maker, e.g. Furuno")} value={e.vendor} disabled={!canEdit} onChange={(ev) => setEq(e.id, { vendor: ev.target.value })} />
                  <input aria-label={t("Model")} className={input} placeholder={t("Model, e.g. FAR-3000")} value={e.product} disabled={!canEdit} onChange={(ev) => setEq(e.id, { product: ev.target.value })} />
                  <input aria-label={t("Version")} className={input} placeholder={t("Version")} value={e.version ?? ""} disabled={!canEdit} onChange={(ev) => setEq(e.id, { version: ev.target.value })} />
                  {canEdit && <button type="button" aria-label={t("Remove")} onClick={() => set({ equipment: v.equipment.filter((x) => x.id !== e.id) })} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
                <details className="mt-2" open={m.length > 0 && m.length <= 3}>
                  <summary className="cursor-pointer text-xs text-muted-foreground">{m.length ? t("{n} news items name this equipment", { n: m.length }) : t("No news names this equipment yet")} · <Link to="/component/$id" params={{ id: e.component_id }} className="hover:underline">{name(e.component_id)}</Link></summary>
                  {e.version?.trim()&&<div className="my-2 rounded-lg bg-muted/50 p-3 text-xs">
                    <p>{t("An exact version mention still requires an applicability check.")}</p>
                    {m.map(c=><Link className="mt-2 block text-primary" key={c.item.id} to="/news/$id" params={{id:c.item.id}}>
                    {mentionsVersion(c.text+" "+c.evidence,e.version)?t("Version mentioned"):t("Version not stated exactly")} · {e.version} · {c.item.title}</Link>)}
                  </div>}
                  <ItemList items={m} />
                </details>
              </div>
            ); })}
            {canEdit && <Button size="sm" variant="outline" onClick={add}><Plus className="h-4 w-4" />{t("Add equipment")}</Button>}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("Matching looks for the model name (and the maker for short model names) as whole words in the article, its analysis and NVD descriptions. A match is a pointer to read, not proof that your unit is affected.")}</p>
      </>}
    </div>
  );
}
