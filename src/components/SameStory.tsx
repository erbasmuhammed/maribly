import { Link } from "@tanstack/react-router";
import { Newspaper } from "lucide-react";
import type { FeedCard } from "@/lib/useFeed";
import { storyIndex } from "@/lib/storyCards";
import { shortSource } from "@/lib/plain";
import { useHeadline } from "@/lib/useHeadline";
import { useT } from "@/lib/i18n";

/** The other outlets' reports of the story this item belongs to (stories.ts); each opens that report's own page. */
export function SameStory({ id, cards }: { id: string; cards: FeedCard[] }) {
  const t = useT(); const headlineOf = useHeadline();
  const others = (storyIndex(cards).get(id) ?? []).filter((c) => c.item.id !== id).sort((a, b) => b.date.localeCompare(a.date));
  if (!others.length) return null;
  return <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-muted-foreground">
    <Newspaper className="h-3.5 w-3.5 shrink-0" /><span>{t("Also covered by")}</span>
    {others.map((m) => <Link key={m.item.id} to="/news/$id" params={{ id: m.item.id }} title={headlineOf(m.item.title)}
      className="rounded-full border px-2 py-px text-foreground/85 hover:border-primary/60 hover:text-primary">{shortSource(m.source?.name).split(" · ")[0] || t("Source")}</Link>)}
  </div>;
}
