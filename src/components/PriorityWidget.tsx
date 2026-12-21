import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { computePriorities, useDecisionData } from "@/lib/decision";
import { PriorityMatrix } from "@/components/PriorityMatrix";
import { Section, Skeleton } from "@/components/Flag";

/** Compact dashboard version of the Priorities matrix (30 days, combined impact). */
export function PriorityWidget() {
  const { data } = useDecisionData();
  const pr = useMemo(() => data && computePriorities(data, { window: 30, downstream: false, impact: "combined" }), [data]);
  const act = pr?.rows.filter((r) => r.quadrant === "Act now") ?? [];
  return (
    <Section title="Component priorities · 30 days" action={<Link to="/priorities" className="inline-flex items-center gap-1 text-xs text-primary">Open Priorities <ArrowRight className="h-3 w-3" /></Link>}>
      {!pr ? <Skeleton className="m-3 h-64" /> : (
        <div className="grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_14rem]">
          <PriorityMatrix rows={pr.rows} medianImpact={pr.medianImpact} medianActivity={pr.medianActivity} xLabel="risk + reach" compact />
          <div className="text-xs"><div className="mb-1 font-medium">Act now</div>
            <ul className="space-y-1">{act.map((r) => <li key={r.c.id}><Link to="/component/$id" params={{ id: r.c.id }} className="hover:underline">{r.c.id} {r.c.short_name || r.c.name}</Link></li>)}{!act.length && <li className="text-muted-foreground">Nothing in this quadrant.</li>}</ul>
          </div>
        </div>
      )}
    </Section>
  );
}
