import { isMaritimeCyberNews } from "./topicFilter";
import type { FeedCard } from "./useFeed";
import { relatedComponents } from "./newsKind";

type Story = Pick<FeedCard, "item" | "ext">;

/** Reader scope only. Keep shared technology in the archive and in the explicit technology view. */
export function maritimeStory(c: Story): boolean {
  return c.item.status === "done" && !!c.ext && isMaritimeCyberNews(c.item);
}

export function threatensShip(c: Story): boolean {
  return maritimeStory(c) && c.item.triage_criterion === "maritime" && relatedComponents(c.ext?.validated).evidence.length > 0;
}

export function readerStory(c: Story): boolean {
  return c.item.triage_criterion === "shore" ? maritimeStory(c) : threatensShip(c);
}
