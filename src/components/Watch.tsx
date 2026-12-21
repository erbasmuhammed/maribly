import { createContext, useContext, useState, useMemo, useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Star, Bell, ArrowRight, Check, Compass } from "lucide-react";
import { useFeed } from "@/lib/useFeed";
import { useT } from "@/lib/i18n";
import { fetchVessel } from "@/lib/vessel";
import { readerStory } from "@/lib/shipThreat";
import { isUnverifiedClaim } from "@/lib/feedViews";
import { SEA_AREAS } from "@/lib/gnssMap";
import { collapseStories, storyIndex } from "@/lib/storyCards";
import { isNewItem } from "@/lib/feed";
import { topCount } from "@/lib/briefScope";
import { vesselTypes, type VesselType, emptyWatch, readWatch, watchMatches, arrival, type Watch } from "@/lib/watch";
import { supabase } from "@/integrations/supabase/client";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

function useDesk(){
  const me=useQuery({queryKey:["me"], queryFn:async()=>(await supabase.auth.getUser()).data.user,staleTime:300000});
  const key=me.data?.id?"maribly:watch:"+me.data.id:"";
  const [saved,setSaved]=useState<string[]>([]);
  const [prefs,setPrefs]=useState(emptyWatch);
  const [loaded,setLoaded]=useState("");
  const [previous,setPrevious]=useState(0);
  const [volatile,setVolatile]=useState(false);
  useEffect(()=>{
    if(!key){setLoaded("");setSaved([]);setPrevious(0);return;}
    try{
      let read:unknown=[];
      try{read=JSON.parse(localStorage.getItem(key+":later")||"[]");}catch{setVolatile(true);}
      setSaved(Array.isArray(read)?read.filter(x=>typeof x==="string"):[]);
      setPrefs(readWatch(localStorage.getItem(key)));
      const stamp=Number(localStorage.getItem(key+":visit"));
      setPrevious(stamp>0 && stamp<Date.now()?stamp:0);
    }catch{setVolatile(true);setSaved([]);setPrefs(emptyWatch);setPrevious(0);}
    setLoaded(key);
  },[key]);
  const watch=loaded===key?prefs:emptyWatch;
  const {cards, components, loading,error,loadedAt}=useFeed({passive:!watch.notify});
  useEffect(()=>{
    if(!key || loaded!==key || loading || error || !loadedAt)return;
    try {const k=key+":visit"; localStorage.setItem(k,String(Math.max(Number(localStorage.getItem(k))||0,loadedAt)));}catch{setVolatile(true);}
  },[key,loaded,loadedAt,loading,error]);
  const vessel=useQuery({queryKey:["vessel"],queryFn:fetchVessel,enabled:watch.vessel});
  const matches=useMemo(()=>watchMatches(cards,watch,vessel.data?.equipment??[]),[cards,watch,vessel.data]);
  function save(d:Watch){
    if(!key||key!==loaded)return;
    setPrefs(d);
    try{localStorage.setItem(key,JSON.stringify(d));}catch{setVolatile(true);}
  }
  function toggleLater(id:string){
    if(!key||loaded!==key)return;
    const updated=saved.includes(id)?saved.filter(x=>x!==id):[id,...saved];
    setSaved(updated);
    try{localStorage.setItem(key+":later",JSON.stringify(updated));}catch{setVolatile(true);}
  }
  return {...matches,accountKey:key,saved:key&&loaded===key?saved:[],toggleLater,components,watch,save,previous,ready:!!key&&loaded===key,volatile,waiting:watch.vessel&&vessel.isLoading,emptyShip:watch.vessel&&!vessel.isLoading&&!vessel.data?.equipment.length};
}
const Desk=createContext<ReturnType<typeof useDesk>|null>(null);
export function WatchProvider({children}:{children:ReactNode}){
  const desk=useDesk();
  return <Desk.Provider value={desk}>{children}</Desk.Provider>;
}
export function useWatch(){return useContext(Desk)!;}
export function WatchButton({setup, onSaved}: {setup?: "areas" | "personal"; onSaved?: () => void} = {}){
  const t=useT(), {components,watch,save,ready,volatile}=useWatch();
  const [edit,setEdit]=useState<Watch|null>(null);
  const toggle=(list:string[],x:string)=>list.includes(x)?list.filter(a=>a!==x):[...list,x];
  return <><button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border bg-card px-3 text-xs font-medium hover:border-primary" onClick={()=>setEdit(watch)} disabled={!ready}>
    <Star className="size-3.5 text-primary"/>{setup==="areas"?t("Choose sea areas"):setup?t("Personalise my news"):t("My watchlist")}</button>
    {volatile&&<span className="text-xs">{t("Session only")}</span>}
    {edit&&<Sheet open onOpenChange={v=>{if(!v)setEdit(null);}}><SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
      <SheetHeader className="border-b p-5 text-left"><SheetTitle>{setup==="areas"?t("Choose sea areas"):setup?t("Personalise my news"):t("My watchlist")}</SheetTitle>
        <SheetDescription>{t("Match any choice below. Saved for your account on this browser. Unverified claims stay in All topics.")}</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm">
        <label className="block font-medium">{t("Vessel type")}
          <select className="mt-2 block h-10 w-full rounded-lg border bg-background px-3" value={edit.vesselType??""} onChange={e=>setEdit({...edit,vesselType:(e.target.value||undefined) as VesselType|undefined})}>
            <option value="">{t("Any vessel")}</option>
            {vesselTypes.map(v=><option key={v} value={v}>{t(v)}</option>)}
          </select>
        </label>
        {(["areas","parts"] as const).map(field=><details key={field} open={setup==="areas" && field==="areas" ? true : undefined} className="rounded-xl border p-3">
          <summary className="cursor-pointer font-semibold">{field==="areas"?t("Sea areas"):t("Ship systems")} · {edit[field].length}</summary>
          {(field==="areas"?SEA_AREAS:components).map(p=><label key={p.id} className="mt-1 flex min-h-9 items-center gap-2 border-t pt-1 text-[13px]"><input type="checkbox" checked={edit[field].includes(p.id)} onChange={()=>setEdit({...edit,[field]:toggle(edit[field],p.id)})}/>{field==="areas"?t(p.name):p.name}</label>)}
        </details>)}
        <label className="block font-medium">{t("Keywords separated by commas")}
          <input value={edit.topics} onChange={e=>setEdit({...edit,topics:e.target.value})} maxLength={180} placeholder="GNSS, AIS, ransomware" className="mt-2 block h-10 w-full rounded-lg border bg-background px-3 font-normal"/></label>
        <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" checked={edit.vessel} onChange={e=>setEdit({...edit,vessel:e.target.checked})}/>{t("Include equipment from the shared My ship inventory")}</label>
        <Link className="block text-xs text-primary" to="/vessel">{t("My ship")} →</Link>
        <label className="flex items-start gap-2 rounded-xl bg-primary/5 p-3"><input type="checkbox" className="mt-1" checked={edit.notify} onChange={e=>setEdit({...edit,notify:e.target.checked})}/><Bell className="mt-0.5 size-4 shrink-0 text-primary"/>{t("Notify me in Maribly about urgent matches only")}</label>
      </div>
      <div className="flex justify-between border-t p-4"><Button variant="ghost" onClick={()=>setEdit(emptyWatch)}>{t("Clear all")}</Button><Button onClick={()=>{save(edit);setEdit(null);onSaved?.();}}><Check/>{t("Save")}</Button></div>
    </SheetContent></Sheet>}
  </>;
}

export function DailyDesk(){
  const t=useT(), {cards,loading,error}=useFeed(), {configured,ids,previous,waiting,emptyShip}=useWatch();
  const [step,setStep]=useState<number|null>(null);
  const guide=[
    [t("News"),t("Open Quick view to compare sources and check which system the report names."),"/feed"],
    [t("Incident map"),t("Select an area to see the reports behind its count. A marker can represent a whole sea."),"/map"],
    [t("Ship"),t("Select a ship system and compare the reported evidence with the installed equipment."),"/architecture"],
    [t("Scenario library"),t("Try a decision in a simulated exercise and review the outcome."),"/scenarios"]
  ] as const;
  const summary=useMemo(()=>{
    const list=cards.filter(c=>readerStory(c)&&!isUnverifiedClaim(c)&&(!configured||ids.has(c.item.id))).sort((a,b)=>arrival(b)-arrival(a));
    const stories=collapseStories(list,storyIndex(cards));
    const freshItems=list.filter(c=>isNewItem(c.item));
    const focus=topCount(freshItems.flatMap(c=>[...new Set(c.direct.filter(d=>d.confidence>=.6).map(d=>d.name))]));
    return {focus,links:focus?freshItems.filter(c=>c.direct.some(d=>d.name===focus[0]&&d.confidence>=.6)):freshItems,today:list.filter(c=>isNewItem(c.item)).length, fresh:previous?list.filter(c=>arrival(c)>previous).length:0,top:stories.leads.slice(0,3)};
  },[cards,ids,configured,previous]);
  return <section className="card-surface overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-primary/10 to-transparent p-4">
      <div><h3 className="text-lg font-semibold tracking-tight">{t(!loading&&!summary.today?"Latest maritime news":"Daily brief")} {configured&&<span className="text-sm text-primary">· {t("For you")}</span>}</h3>
      {!loading&&!error&&!waiting&&<p className="text-xs text-muted-foreground">{t("{n} new articles in 24 h",{n:summary.today})}{previous>0&&" · "+t("{n} since your last visit",{n:summary.fresh})}</p>}</div>
      <div className="flex flex-wrap items-center gap-2"><WatchButton/><button type="button" className="flex min-h-9 items-center gap-1.5 px-2 text-xs font-medium text-primary" onClick={()=>setStep(step===null?0:null)}><Compass className="size-4"/>{t("Quick tour")}</button></div>
    </div>
    {!loading&&!waiting&&!error&&summary.links.length>0&&<div className="border-b px-4 py-3 text-sm"><strong>{summary.focus?t("Today’s most mentioned system · {name}",{name:summary.focus[0]}):t("Today")}</strong><div className="mt-2 flex flex-wrap gap-2">{summary.links.map((c,i)=><Link key={c.item.id} to="/news/$id" params={{id:c.item.id}} className="rounded-lg bg-primary/10 px-2 py-1 text-xs text-primary">{i+1} · {c.source?.name}</Link>)}</div></div>}
    {step!==null&&<div className="border-b bg-muted/40 p-4 text-sm"><div className="flex justify-between gap-2"><strong>{step+1} / 4 · {guide[step]![0]}</strong><button onClick={()=>setStep(null)}>{t("Close")}</button></div><p className="my-2">{guide[step]![1]}</p><div className="flex items-center justify-between"><Link to={guide[step]![2]} className="text-primary">{guide[step]![0]} →</Link><Button size="sm" onClick={()=>setStep(step<3?step+1:null)}>{step<3?t("Continue"):t("Close")}</Button></div></div>}
    {!loading&&!waiting&&!error&&<div className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">{summary.top.map(c=><Link key={c.item.id} to="/news/$id" params={{id:c.item.id}} className="group min-w-0 p-4 hover:bg-muted/40"><span className="flex items-center justify-between gap-1 text-xs text-muted-foreground"><span className="truncate">{c.source?.name} · {c.date.slice(0,10)}</span><ArrowRight className="size-4 shrink-0 group-hover:text-primary"/></span><span className="mt-2 line-clamp-3 text-sm font-medium">{c.item.title}</span></Link>)}
    {!summary.top.length&&<p className="col-span-full p-4 text-sm text-muted-foreground">{t("No items match")}</p>}</div>}
    {emptyShip&&<Link className="block p-3 text-xs text-primary" to="/vessel">{t("No equipment listed yet")} →</Link>}
  </section>;
}
