import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import type { Cell } from "@/lib/decision";
import { tacticLabel } from "@/lib/decision";
import { CELL_STYLE } from "@/components/CoverageMatrix";
import { cn } from "@/lib/utils";

const STATE_ORDER: Record<string, number> = { gap: 0, equivalent: 1, covered: 2, quiet: 3, none: 4 };
const fmt = (d: string) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "date unknown");

/** Technique-first reading of coverage: which technique the news used, how often, on which parts, in which articles. */
export function TechniqueNewsList({ cells, framework, name }: { cells: Cell[]; framework: string; name: (cid: string) => string }) {
  const rows = [...cells].sort((a, b) => b.count - a.count || STATE_ORDER[a.state]! - STATE_ORDER[b.state]! || a.tech.technique_id.localeCompare(b.tech.technique_id));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {rows.map((c) => {
        const st = CELL_STYLE[c.state];
        const expanded = open.has(c.tech.technique_id);
        const items = expanded ? c.items : c.items.slice(0, 3);
        return (
          <li key={c.tech.technique_id} className="p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: st.fill }} aria-hidden />
              <Link to="/technique/$id" params={{ id: c.tech.technique_id }} search={{ framework }} className="font-mono text-[13px] font-semibold hover:text-primary">{c.tech.technique_id}</Link>
              <span className="font-medium">{c.tech.name}</span>
              <span className="text-xs text-muted-foreground">{c.tech.tactics.map(tacticLabel).join(", ")}</span>
              <span className="flex w-full items-center gap-2 text-xs sm:ml-auto sm:w-auto">
                <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: `color-mix(in oklch, ${st.fill} 18%, transparent)` }}>{st.label}</span>
                <span className="tabular-nums text-muted-foreground">{c.count ? `${c.count} news item${c.count === 1 ? "" : "s"}` : "no news yet"}</span>
              </span>
            </div>
            {c.components.length > 0 && <p className="mt-1.5 text-[12px] text-muted-foreground">On {c.components.map(name).join(", ")}</p>}
            {c.items.length > 0 && (
              <ul className="mt-2 space-y-1">
                {items.map((it) => (
                  <li key={it.reportId} className="flex items-baseline gap-2 text-[13px]">
                    <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-[11.5px] tabular-nums text-muted-foreground sm:w-24">{fmt(it.date)}</span>
                    <Link to="/reports/$id" params={{ id: it.reportId }} className="min-w-0 line-clamp-2 hover:text-primary hover:underline sm:line-clamp-1" title={it.title}>{it.title || "Untitled item"}</Link>
                  </li>
                ))}
              </ul>
            )}
            {c.items.length > 3 && (
              <button type="button" onClick={() => toggle(c.tech.technique_id)} className="mt-1.5 inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
                <ChevronDown className={cn("h-3.5 w-3.5 ease-ui", expanded && "rotate-180")} />{expanded ? "Show fewer" : `Show all ${c.items.length}`}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
