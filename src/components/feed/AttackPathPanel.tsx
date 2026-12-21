import { Link } from "@tanstack/react-router";
import { ArrowDown, Info, Play, ShieldCheck, Square } from "lucide-react";
import type { AttackPath } from "@/lib/attackPath";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

/** Attack path drawn from the stored analysis only: phases in order, the parts each step touches, a quote per step,
 * parts that depend on them (dashed, not reported) and the threat model's defences for the entry parts. */
export function AttackPathPanel({ path, name, onQuote, onSelect, active = null, playing = false, onPlay, onStop }: {
  path: AttackPath; name: (cid: string) => string; onQuote: (q: string) => void; onSelect: (cid: string) => void;
  /** Replay position on the 3D ship: stage index, or stages.length for the "could reach next" step. */
  active?: number | null; playing?: boolean; onPlay?: (() => void) | undefined; onStop?: () => void;
}) {
  const tr = useT();
  if (!path.stages.length) return null;
  const Part = ({ id, dashed }: { id: string; dashed?: boolean }) => (
    <button type="button" onClick={() => onSelect(id)} title={`${name(id)} (${id}) — ${tr("show on the ship")}`}
      className={cn("inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[11.5px] ease-ui hover:border-primary/50 hover:text-foreground",
        dashed ? "border-dashed text-muted-foreground" : "border-[#f08a4b]/50 bg-[#f08a4b]/10 text-foreground/90")}>
      {name(id)}
    </button>
  );
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold">{tr("Attack path")}</h3>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">{path.stages.length > 1 ? tr("{n} phases", { n: path.stages.length }) : tr("1 phase")}
          {onPlay && (active == null
            ? <button type="button" onClick={onPlay} className="inline-flex items-center gap-1 rounded-full border border-primary/40 px-2.5 py-1 font-medium text-primary ease-ui hover:bg-primary/10"><Play className="h-3 w-3" />{tr("Play on ship")}</button>
            : <button type="button" onClick={onStop} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium ease-ui hover:bg-muted"><Square className="h-3 w-3" />{playing ? tr("Stop") : tr("Close replay")}</button>)}
        </span>
      </div>
      <p className="flex max-w-[68ch] gap-2 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {path.basis === "observed"
          ? tr("Built only from what this article reports, ordered by MITRE ATT&CK phase. Nothing is added.")
          : tr("The article describes a possible attack (research, advisory or hypothetical), not one that was observed. Built only from its text, ordered by MITRE ATT&CK phase.")}
        {onPlay && ` ${tr("On the ship, arrows follow this phase order; parts of the same phase are hit together.")}`}
      </p>
      {path.stages.length>1&&<div className="mb-3 flex gap-1" aria-hidden>{path.stages.map((s,i)=><div key={s.key} className={cn("h-1 flex-1 rounded-full transition-colors duration-300",active!==null&&i<=active?"bg-primary":"bg-muted")}/>)}</div>}
      <ol className="relative space-y-0">
        {path.stages.map((s, i) => (
          <li key={s.key}>
            <div className={cn("border-l-2 py-2 pl-4 ease-ui", active === i ? "border-primary bg-primary/5" : "border-border")}>
              <div className="mb-2 flex items-center gap-2">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/12 text-[11px] font-semibold tabular-nums text-primary">{i + 1}</span>
                <span className="text-[13px] font-semibold">{tr(s.label)}</span>
              </div>
              <ul className="space-y-2.5">
                {s.steps.map((t) => (
                  <li key={`${t.framework}|${t.id}`} className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                      <Link to="/technique/$id" params={{ id: t.id }} search={{ framework: t.framework }} className="font-mono text-[12.5px] font-semibold hover:text-primary">{t.id}</Link>
                      <span>{t.name}</span>
                      <span className="text-[11px] text-muted-foreground">{t.stated ? tr("stated in the article") : tr("inferred by AI")}</span>
                    </div>
                    {t.components.length > 0 && <div className="flex flex-wrap gap-1.5"><span className="text-[11px] text-muted-foreground">{tr("on")}</span>{t.components.map((c) => <Part key={c} id={c} />)}</div>}
                    {t.quote && <button type="button" onClick={() => onQuote(t.quote)} className="block w-full border-l-2 border-border pl-2.5 text-left text-[12px] italic leading-relaxed text-muted-foreground hover:border-primary/60 hover:text-foreground/80">“{t.quote.length > 220 ? `${t.quote.slice(0, 220)}…` : t.quote}”</button>}
                  </li>
                ))}
              </ul>
              {s.defences.length > 0 && (
                <details className="mt-2.5 border-t pt-2 text-[12px]">
                  <summary className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground"><ShieldCheck className="h-3.5 w-3.5 text-success" />{s.defences.length === 1 ? tr("Defences for this part in the reference threat model") : tr("Defences for these parts in the reference threat model")}</summary>
                  <ul className="mt-1.5 space-y-1">{s.defences.map((d) => <li key={d.component}><span className="font-medium">{name(d.component)}</span><span className="text-muted-foreground"> — {d.items.join(" · ")}</span></li>)}</ul>
                </details>
              )}
            </div>
            {i < path.stages.length - 1 && <div className="flex justify-center py-1 text-muted-foreground/70" aria-hidden><ArrowDown className="h-4 w-4" /></div>}
          </li>
        ))}
      </ol>
      {path.reach.length > 0 && (
        <div className={cn("border-l-2 border-dashed py-2 pl-4 ease-ui", active === path.stages.length && "border-[#ffb347] bg-[#ffb347]/5")}>
          <p className="text-[13px] font-medium">{tr("Could reach next")} <span className="font-normal text-muted-foreground">· {tr("depends on the parts above, not reported")}</span></p>
          <ul className="mt-2 space-y-1.5">{path.reach.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground"><Part id={r.id} dashed /> {tr("via {part}", { part: name(r.via) })}</li>
          ))}</ul>
        </div>
      )}
      {path.defences.length > 0 && (
        <div className="border-l-2 border-success/50 py-2 pl-4">
          <p className="flex items-center gap-1.5 text-[13px] font-medium"><ShieldCheck className="h-4 w-4 text-success" />{tr("Where to break the path")}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">{path.defences.length > 1 ? tr("Defences the reference threat model already lists for the entry points.") : tr("Defences the reference threat model already lists for the entry point.")}</p>
          <ul className="mt-2 space-y-2">{path.defences.map((d) => (
            <li key={d.component} className="text-[12.5px]"><span className="font-medium">{name(d.component)}</span><span className="text-muted-foreground"> — {d.items.join(" · ")}</span></li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}
