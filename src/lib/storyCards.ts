import { arxivEdition } from "./paperExamples";
import { isSectorTrend } from "./readerSignals";
import type { FeedCard } from "./useFeed";
import { groupStories, type StoryDoc } from "./stories";
import { isPaperSource, isUnverifiedClaim } from "./feedViews";
import { topicGroup } from "./topicFilter";

const NEWS_GROUPS = new Set(["maritime_news", "security_news", "gnss_news"]);
const LIVE = new Set(["queued", "triaging", "relevant", "extracting", "done", "failed"]);
// ICS/OT security outlets and research blogs report the same incidents as the news; their vendor advisory feeds
// (Zero Day Initiative, product CERTs) are advisories and stay apart.
const ICS_ADVISORY_FEED = /zerodayinitiative|productcert|\/advisor(?:y|ies)\b/i;
const icsNews = (src: { category?: string | null; url?: string | null }) => /^D ·/.test(src.category ?? "") && !ICS_ADVISORY_FEED.test(src.url ?? "");
/** Only news outlets' reports are grouped into stories: advisories, CVE records, papers and leak-site claims repeat a
 * vendor or product in their titles by nature, and rejected items are not shown as news. */
export const storyEligible = (c: FeedCard) => !!c.source && (NEWS_GROUPS.has(topicGroup(c.source) ?? "") || icsNews(c.source) || isSectorTrend(c.item.title)) && LIVE.has(c.item.status) && !isPaperSource(c.source) && !isUnverifiedClaim(c);
export const storyDoc = (c: FeedCard, eligible = storyEligible(c)): StoryDoc => ({ id: c.item.id, title: c.item.title, summary: c.item.ai_summary || c.item.summary || "", date: c.date, source: c.source?.name ?? "", eligible });
/** The report shown for a story: the highest priority, then an analysed one, then the earliest. */
const lead = (g: FeedCard[]) => [...g].sort((a, b) => b.priority - a.priority || Number(!!b.ext) - Number(!!a.ext) || a.date.localeCompare(b.date))[0]!;

const cache = new WeakMap<readonly FeedCard[], Map<string, FeedCard[]>>();
/** For every item that shares its story with other reports: all reports of that story (see stories.ts). */
export function storyIndex(cards: readonly FeedCard[]): Map<string, FeedCard[]> {
  const hit = cache.get(cards); if (hit) return hit;
  const index = new Map<string, FeedCard[]>();
  for (const s of groupStories(cards.filter((c) => storyEligible(c)), (c) => storyDoc(c, true))) if (s.items.length > 1) for (const c of s.items) index.set(c.item.id, s.items);
  const editions = new Map<string,FeedCard[]>();
  for (const c of cards) {
    const paper = arxivEdition(c.item.url);
    if (!paper) continue;
    const group = editions.get(paper.key) ?? [];
    group.push(c);
    editions.set(paper.key,group);
  }
  for(const group of editions.values()) if(group.length>1){
    group.sort((a,b)=>arxivEdition(b.item.url)!.version-arxivEdition(a.item.url)!.version);
    for(const c of group) index.set(c.item.id,group);
  }
  cache.set(cards, index);
  return index;
}

/** `list` with each story reduced to one card, at the place of its first report; `also` holds the other reports of the
 * story that are in `list` too (so a filter never brings in reports it excluded), newest first. */
export function collapseStories(list: readonly FeedCard[], index: Map<string, FeedCard[]>): { leads: FeedCard[]; also: Map<string, FeedCard[]> } {
  const inList = new Set(list.map((c) => c.item.id));
  const seen = new Set<string>(), leads: FeedCard[] = [], also = new Map<string, FeedCard[]>();
  for (const c of list) {
    if (seen.has(c.item.id)) continue;
    const members = (index.get(c.item.id) ?? [c]).filter((m) => inList.has(m.item.id));
    members.forEach((m) => seen.add(m.item.id));
    const l = members.length > 1 ? arxivEdition(c.item.url) ? members[0]! : lead(members) : c;
    leads.push(l);
    if (members.length > 1) also.set(l.item.id, members.filter((m) => m !== l).sort((a, b) => b.date.localeCompare(a.date)));
  }
  return { leads, also };
}
