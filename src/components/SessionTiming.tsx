import {useState} from "react";
import {useT} from "@/lib/i18n";
export function SessionTiming(){
  const t=useT(),[open,setOpen]=useState(false);
  return <details className="rounded-xl border bg-card p-3 text-xs" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{t("Performance on this device")}</summary>
    {open&&<><p className="my-3 text-muted-foreground">{t("Median time in this tab. Measurements stay on your device.")}</p>
      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {([["first-contentful-paint",t("First content")],["maribly:navigation",t("Menu to page frame")],["feed:readable",t("First news after mount")],["feed:ready",t("News ready after mount")],["maribly:reader-data",t("News data requests")],["feed:cards",t("Building news cards")],["feed:first-commit",t("First news layout")],["maribly:filter",t("News topic change")]] as const).map(([name,label])=>{
          const values=(performance.getEntriesByName?.(name)??[]).map(e=>e.entryType==="paint"?e.startTime:e.duration).sort((a,b)=>a-b);
          const n=values.length;
          const median=n?(values[Math.floor(n/2)]!+values[Math.floor((n-1)/2)]!)/2:0;
          return <div key={name} className="rounded-lg bg-muted/40 p-3"><dt>{label}</dt><dd className="mt-2 text-base font-semibold tabular-nums">{n?Math.round(median)+" ms · n="+n:"—"}</dd></div>;
        })}
      </dl></>}
  </details>;
}
