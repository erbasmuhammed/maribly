import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowUpRight, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { fetchComponents } from "@/lib/data";
import { canExport } from "@/lib/accessMode";
import { archivePage, importAdmiral } from "@/lib/historicalArchive.functions";
import { pageSize } from "@/lib/historicalArchive";
import { Skeleton } from "@/components/Flag";

const inputClass = "min-h-10 rounded-lg border bg-background px-3 text-sm max-w-full";
const base = "https://www.m-cert.fr/admiral/";
export function HistoricalArchive(){
  const {t}=useI18n();
  const {data:components=[]}=useQuery({queryKey:["components"],queryFn:fetchComponents});
  const [page,go]=useState(0);
  const [term,type]=useState("");
  const [q,search]=useState("");
  const [component,choose]=useState("all");
  const [year,select]=useState<number|null>(null);
  const filters=useRef<HTMLFormElement>(null);
  const request={page,component,year,q};
  const results=useQuery({queryKey:["historical-incidents",request],queryFn:()=>archivePage({data:request}),
    staleTime:120000,refetchOnWindowFocus:false,retry:false});
  const importer=useMutation({mutationFn:()=>importAdmiral(),onSuccess:()=>results.refetch()});
  const data=results.data;
  const pages=Math.ceil((data?.count??0)/pageSize);
  const showRecords=(scope:"all"|"linked")=>{type("");search("");select(null);choose(scope);go(0)};
  const jump=(n:number)=>{go(n);filters.current?.scrollIntoView({block:"start"});};
  return <section className="space-y-5" aria-label="ADMIRAL">
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h3 className="text-xl font-semibold tracking-tight">ADMIRAL <span className="ml-1 font-normal text-muted-foreground">1980–2024</span></h3>
      {!!data?.total&&<div className="flex flex-wrap items-baseline gap-x-4 text-sm tabular-nums">
        <button type="button" className="min-h-10 hover:underline aria-pressed:font-semibold" aria-pressed={component==="all"&&!q&&!year} onClick={()=>showRecords("all")}>{t("{n} archive records",{n:data.total})}</button>
        <button type="button" className="min-h-10 font-medium text-primary underline-offset-4 hover:underline aria-pressed:underline" aria-pressed={component==="linked"&&!q&&!year} onClick={()=>showRecords("linked")}>{t("View {n} records linked to ship systems",{n:data.linked})}</button>
      </div>}
    </div>
    <div className="space-y-1.5 text-[13px] leading-relaxed text-muted-foreground">
      <p className="max-w-[85ch]">{t("A link identifies a related ship function. It does not confirm a compromise. Records without sufficient evidence remain unlinked.")}</p>
      <p>© France Cyber Maritime 2024 · <a className="underline" href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a> · {t("Noncommercial research. Maribly normalized the records and added component links.")}</p>
      <p className="text-xs">Advanced Dataset of Maritime cyber Incidents ReleAsed for Litterature, ADMIRAL dataset, retrieved from <a className="text-primary hover:underline" href={base} target="_blank" rel="noopener noreferrer">www.m-cert.fr/admiral/</a></p>
      <p className="pt-1"><a href="https://maritimecybersecurity.nl/" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">MCAD · NHL Stenden <ArrowUpRight aria-hidden size={14} className="inline"/></a> · {t("External archive only. Reuse permission is unconfirmed.")}</p>
    </div>
    {results.isError?<div role="alert">{t("Archive unavailable")} <button className="text-primary" onClick={()=>results.refetch()}>{t("Try again")}</button></div>
    : !data?<Skeleton className="h-52 rounded-lg"/>:!data.total?<div>
      {canExport()?<button className={inputClass} disabled={importer.isPending} onClick={()=>importer.mutate()}>{importer.isPending?t("Importing archive…"):t("Import ADMIRAL for noncommercial research")}</button>:t("Archive unavailable")}
      {importer.isError&&<span role="alert">{t("Archive import failed. Check the source edition and database.")}</span>}
    </div>:<>
      <form ref={filters} className="flex scroll-mt-24 flex-wrap items-center gap-2" onSubmit={e=>{e.preventDefault();search(term.trim());go(0)}}>
        <div className="flex min-w-0 flex-auto items-center rounded-lg border bg-background focus-within:ring-1 focus-within:ring-primary">
          <input type="search" maxLength={64} className="min-h-10 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none" value={term}
            placeholder={t("Search archive by text or ID")} aria-label={t("Search archive by text or ID")} onChange={e=>type(e.target.value)}/>
          <button type="submit" className="p-3 text-primary" aria-label={t("Search")}><Search size={16}/></button>
        </div>
        <select className={inputClass} aria-label={t("All years")} value={year??""} onChange={e=>{select(Number(e.target.value)||null);go(0)}}>
          <option value="">{t("All years")}</option>
          {Array.from({length:45},(_,i)=><option key={i}>{2024-i}</option>)}
        </select>
        <select className={inputClass+" sm:max-w-[21rem]"} aria-label={t("Ship system links")} value={component} onChange={e=>{choose(e.target.value);go(0)}}>
          <option value="all">{t("All records")}</option>
          <option value="linked">{t("Linked to ship systems")}</option>
          <option value="none">{t("No supported link")}</option>
          {components.map(c=><option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}
        </select>
        {(component!=="all"||year||q||term)?<button type="button" className="min-h-10 px-2 text-sm text-primary" onClick={()=>showRecords("all")}>{t("Reset filters")}</button>:null}
      </form>
      <p role="status" className="text-sm text-muted-foreground">{data.count?t("Showing {start}–{end} of {total}",{start:page*pageSize+1,end:page*pageSize+data.rows.length,total:data.count}):t("No archive records match these filters.")}{q?" · “"+q+"”":""}</p>
      <ol className="divide-y border-y">{data.rows.map(r=><li key={r.source_id} className="grid gap-2 py-5 sm:grid-cols-[7rem_1fr] sm:gap-6">
        <div className="flex items-baseline gap-2 sm:block"><div className="font-semibold tabular-nums">{r.event_year}</div>
          <a className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline" href={base+r.source_id+".html"} target="_blank" rel="noopener noreferrer">{r.source_id}<ArrowUpRight aria-hidden size={13}/><span className="sr-only">{t("Opens in a new tab")}</span></a>
        </div>
        <div className="min-w-0 space-y-2"><h4 className="font-medium">{r.incident_type} <span className="font-normal text-muted-foreground">· {r.sector} · {r.country}</span></h4>
          <p className="max-w-[78ch] whitespace-pre-line text-[14px] leading-6 [overflow-wrap:anywhere]">{r.narrative}</p>
          {r.component_ids.length?<p className="text-[13px]"><span className="font-medium text-primary">{r.component_ids.map(id=>id+" · "+(components.find(c=>c.id===id)?.name??"")).join(", ")}</span> <span className="text-muted-foreground">· {t("Evidence")} “{r.evidence}”</span></p>
          :<p className="text-xs text-muted-foreground">{t("No supported link")}</p>}
        </div>
      </li>)}</ol>
      {pages>1&&<div className="flex items-center justify-center gap-4 text-sm">
        <button className={inputClass+" disabled:opacity-40"} disabled={!page} onClick={()=>jump(page-1)}>{t("Previous")}</button>
        <span className="tabular-nums">{page+1} / {pages}</span>
        <button className={inputClass+" disabled:opacity-40"} disabled={page+1>=pages} onClick={()=>jump(page+1)}>{t("Next")}</button>
      </div>}
    </>}
  </section>;
}
