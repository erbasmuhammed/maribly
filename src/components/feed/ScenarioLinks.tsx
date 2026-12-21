import { Link } from "@tanstack/react-router";
import { Clapperboard } from "lucide-react";
import { SCENARIO_KINDS, scenarioDefinition, type ScenarioKind } from "@/lib/scenario";
import { useT } from "@/lib/i18n";
import { scenarioIcon } from "./scenarioMeta";

/** Library families whose reference parts include any of these components (most specific first). */
export function scenariosForComponents(ids: string[]): ScenarioKind[] {
  const set = new Set(ids);
  return SCENARIO_KINDS
    .map((k) => ({ k, hits: scenarioDefinition(k).components.filter((c) => set.has(c)).length, first: set.has(scenarioDefinition(k).components[0] ?? "") }))
    .filter((x) => x.hits > 0 && x.k !== "system_compromise")
    .sort((a, b) => Number(b.first) - Number(a.first) || b.hits - a.hits)
    .map((x) => x.k);
}

/** Chips that open the scenario library at one family. */
export function ScenarioChips({ kinds, max = 8 }: { kinds: ScenarioKind[]; max?: number }) {
  const t = useT();
  if (!kinds.length) return <p className="text-xs text-muted-foreground">{t("No library scenario uses this part yet.")}</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {kinds.slice(0, max).map((k) => { const Icon = scenarioIcon(k); return (
        <Link key={k} to="/scenarios" search={{ s: k }} className="inline-flex items-center gap-1.5 rounded-full border bg-background/50 px-2.5 py-1 text-xs ease-ui hover:border-primary/40 hover:bg-primary/5 hover:text-primary">
          <Icon className="h-3.5 w-3.5" />{t(scenarioDefinition(k).label)}
        </Link>
      ); })}
      {kinds.length > max && <Link to="/scenarios" className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-primary"><Clapperboard className="h-3.5 w-3.5" />{t("+{n} more", { n: kinds.length - max })}</Link>}
    </div>
  );
}
