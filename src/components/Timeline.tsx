import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { EventType, TimelineEvent } from "@/lib/decision";
import { cn } from "@/lib/utils";

const LABEL: Record<EventType, string> = { intel: "New intel", gap: "Gap found", review: "Review", kb: "KB update" };
const DOT: Record<EventType, string> = { intel: "bg-primary", gap: "bg-destructive", review: "bg-success", kb: "bg-teal" };

export function Timeline({ events }: { events: TimelineEvent[] }) {
  const [types, setTypes] = useState<Set<EventType>>(new Set(["intel", "gap", "review", "kb"]));
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const shown = events.filter((e) => types.has(e.type) && (!from || e.date >= from) && (!to || e.date.slice(0, 10) <= to));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(Object.keys(LABEL) as EventType[]).map((t) => <button key={t} aria-pressed={types.has(t)} onClick={() => setTypes((s) => { const n = new Set(s); n.has(t) ? n.delete(t) : n.add(t); return n; })} className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-1", types.has(t) ? "bg-muted font-medium" : "opacity-60")}><span className={cn("h-2 w-2 rounded-full", DOT[t])} />{LABEL[t]} <span className="text-muted-foreground">{events.filter((e) => e.type === t).length}</span></button>)}
        <label className="ml-auto flex items-center gap-1">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-7 rounded-md border bg-card px-1" /></label>
        <label className="flex items-center gap-1">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-7 rounded-md border bg-card px-1" /></label>
      </div>
      <ol className="relative space-y-3 border-l pl-4 text-xs">
        {shown.map((e, i) => (
          <li key={i} className="relative">
            <span className={cn("absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-background", DOT[e.type])} />
            <div className="text-[11.5px] text-muted-foreground">{LABEL[e.type]} · {new Date(e.date).toLocaleDateString()}</div>
            {e.reportId ? <Link to="/reports/$id" params={{ id: e.reportId }} className="font-medium hover:underline">{e.title}</Link> : <div className="font-medium">{e.title}</div>}
            {e.detail && <div className="text-muted-foreground">{e.detail}</div>}
          </li>
        ))}
        {!shown.length && <li className="text-muted-foreground">No events match these filters.</li>}
      </ol>
    </div>
  );
}
