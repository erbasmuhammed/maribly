import { Link } from "@tanstack/react-router";
import { Headline } from "@/components/Headline";
import { Badge } from "@/components/Flag";
import { NEWS_KIND_LABEL } from "@/lib/newsKind";
import { kindOf } from "@/lib/intel";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";
import type { FeedCard } from "@/lib/useFeed";

const TONE = { observed_attack: "mismatch", vulnerability: "direct", guidance: "info", hypothetical: "inferred", security: "direct", general: "neutral", pending: "neutral" } as const;

/** Compact list of news items linking to their news pages. */
export function ItemList({ items, max = 8 }: { items: FeedCard[]; max?: number }) {
  const { t, lang } = useI18n();
  if (!items.length) return null;
  return (
    <ul className="divide-y text-[12.5px]">
      {items.slice(0, max).map((c) => { const k = kindOf(c); return (
        <li key={c.item.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2">
          <Link to="/news/$id" params={{ id: c.item.id }} className="min-w-0 flex-1 font-medium hover:text-primary hover:underline"><Headline title={c.item.title} /></Link>
          <Badge tone={TONE[k]}>{t(NEWS_KIND_LABEL[k])}</Badge>
          <span className="text-[11px] text-muted-foreground">{shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" })}</span>
        </li>
      ); })}
      {items.length > max && <li className="py-2 text-[11.5px] text-muted-foreground">{t("+{n} more", { n: items.length - max })}</li>}
    </ul>
  );
}

/** Tiny weekly bar chart. */
export function Spark({ values, warn }: { values: number[]; warn?: boolean }) {
  const max = Math.max(1, ...values);
  return (
    <span className="inline-flex h-6 items-end gap-[2px]" aria-hidden>
      {values.map((v, i) => <span key={i} className={warn && i >= values.length - 2 ? "w-1.5 rounded-sm bg-destructive/80" : "w-1.5 rounded-sm bg-primary/60"} style={{ height: `${Math.max(8, (v / max) * 100)}%`, opacity: v ? 1 : 0.25 }} />)}
    </span>
  );
}
