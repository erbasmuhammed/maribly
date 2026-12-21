import { useT } from "@/lib/i18n";

export function ColorLegend() {
  const t = useT();
  return <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label={t("Colour legend")}>{[
    ["Named in the news", "bg-direct", "The article itself ties the event to this part, with a quote."],
    ["Could be affected", "bg-downstream", "This part depends on a part named in the news. Worked out from the ship design, not from the article."],
    ["Already expected", "bg-success", "The reference threat model already lists this for this part."],
    ["New threat", "bg-destructive", "The reference threat model does not list this, or anything similar."],
    ["Expected (similar)", "bg-teal", "The reference threat model lists a closely related technique."],
  ].map(([label, color, help]) => <span key={label} title={t(help!)} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${color}`} />{t(label!)} ⓘ</span>)}</div>;
}