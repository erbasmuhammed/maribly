// Plain-language building blocks for "news -> what it means for a ship -> scenario": glossary-annotated text, the
// urgency pill and the "What this means for a ship" card. Content comes from src/lib/shipImpact.ts (stored data and
// fixed scenario templates only).
import { Fragment, type ReactNode } from "react";
import { ArrowRight, BellPlus, BellRing, Gauge, Play, ShieldCheck, Ship } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { glossaryParts } from "@/lib/glossary";
import { URGENCY_HINT, URGENCY_LABEL, type ShipImpact, type Urgency } from "@/lib/shipImpact";
import { SCENARIOS } from "@/lib/scenario";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Text with glossary terms underlined; pointing at a term shows its one-line explanation. */
export function GlossaryText({ text, className }: { text: string; className?: string }) {
  const t = useT();
  return <span className={className}>{glossaryParts(text).map((p, i) => p.term
    ? <abbr key={i} title={t(p.explanation!)} className="cursor-help underline decoration-dotted decoration-foreground/50 decoration-1 underline-offset-[3px]">{p.text}</abbr>
    : <Fragment key={i}>{p.text}</Fragment>)}</span>;
}

const URGENCY_STYLE: Record<Urgency, string> = {
  act: "bg-destructive/12 text-destructive border-destructive/30",
  watch: "bg-warning/15 text-warning-foreground dark:text-warning border-warning/30",
  background: "bg-muted text-muted-foreground border-border",
};

/** "Look now / Keep an eye on / Background", with the rule and the reasons in its tooltip. */
export function UrgencyPill({ level, reasons = [], className }: { level: Urgency; reasons?: string[]; className?: string }) {
  const t = useT();
  const title = [t(URGENCY_HINT[level]), ...reasons.map((r) => `• ${t(r)}`)].join("\n");
  return <span title={title} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px font-semibold", URGENCY_STYLE[level], className)}>
    <Gauge className="h-3 w-3" aria-hidden />{t(URGENCY_LABEL[level])}
  </span>;
}

function Row({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <div className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-2.5 gap-y-1">
    <span className="mt-0.5 text-primary">{icon}</span>
    <div className="min-w-0"><div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div><div className="mt-1 text-[14px] leading-relaxed text-foreground/90">{children}</div></div>
  </div>;
}

/** The plain-language summary at the top of a news item. */
export function ShipImpactCard({ impact, onPlay, followed, onFollow, shore = false }: {
  impact: ShipImpact; onPlay?: (() => void) | undefined; followed?: (componentId: string) => boolean; onFollow?: (componentId: string, follow: boolean) => void; shore?: boolean;
}) {
  const t = useT();
  const { urgency, systems, scenario, whatIf, checks } = impact;
  return <section aria-label={t("What this means for a ship")} className="card-surface space-y-4 border-primary/25 p-5">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="mr-auto flex items-center gap-2 text-[16px] font-semibold"><Ship className="h-4 w-4 text-primary" />{t("What this means for a ship")}</h3>
      <UrgencyPill level={urgency.level} reasons={urgency.reasons} className="text-[11.5px]" />
    </div>
    {urgency.reasons.length > 0 && <p className="-mt-2 text-[12.5px] text-muted-foreground">{t("Why")}: {urgency.reasons.map((r) => t(r)).join(" · ")}</p>}
    {systems.length ? <Row icon={<Ship className="h-4 w-4" />} title={t("Ship systems involved")}>
      <ul className="space-y-1.5">{systems.map((s) => <li key={s.id} className="flex flex-wrap items-baseline gap-x-2">
        <Link to="/component/$id" params={{ id: s.id }} className="font-medium hover:text-primary hover:underline">{s.name}</Link>
        {!s.evidence && <span className="text-[11.5px] text-muted-foreground">({t("mentioned only")})</span>}
        {s.role && <span className="text-[13px] text-muted-foreground">— <GlossaryText text={t(s.role)} /></span>}
        {onFollow && followed && <button type="button" onClick={() => onFollow(s.id, !followed(s.id))} className={cn("ml-auto inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11.5px] hover:border-primary/40 hover:text-primary", followed(s.id) && "border-primary/40 text-primary")} title={t("Get a notification when new news names this ship system")}>
          {followed(s.id) ? <BellRing className="h-3 w-3" /> : <BellPlus className="h-3 w-3" />}{followed(s.id) ? t("Following") : t("Follow")}</button>}
      </li>)}</ul>
    </Row> : <p className="text-[13.5px] text-muted-foreground">{shore ? t("This happened on shore, in a maritime organisation's company or port IT. The text names no ship system, so nothing is claimed about a ship; shared networks, crew e-mail and remote access are the usual paths from shore to ship.") : t("The stored text does not tie this item to a specific ship system, so nothing is claimed about a ship.")}</p>}
    {whatIf && <Row icon={<Play className="h-4 w-4" />} title={t("On an autonomous ship (hypothetical)")}>
      <GlossaryText text={t(whatIf)} />
    </Row>}
    {checks.length > 0 && <Row icon={<ShieldCheck className="h-4 w-4" />} title={t("What to check")}>
      <ul className="list-disc space-y-1 pl-4 marker:text-muted-foreground">{checks.map((c) => <li key={c}><GlossaryText text={t(c)} /></li>)}</ul>
    </Row>}
    {scenario && <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      {onPlay && <button type="button" onClick={onPlay} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"><Play className="h-3.5 w-3.5" />{t("Play the scenario")}: {t(SCENARIOS[scenario].label)}</button>}
      <Link to="/scenarios" search={{ s: scenario }} className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline">{t("Open in the scenario library")}<ArrowRight className="h-3.5 w-3.5" /></Link>
      <span className="w-full text-[11.5px] text-muted-foreground">{t("The scenario is a fixed training example of the mechanism, not a prediction or a reported incident.")}</span>
    </div>}
  </section>;
}
