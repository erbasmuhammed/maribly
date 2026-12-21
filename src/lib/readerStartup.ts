import type { FeedCard } from "./useFeed";

// This list is only an optimization. All screens still own their queries.
const readers = new Set(["/", "/feed", "/incidents", "/map", "/overview", "/scenarios",
  "/trends", "/actors", "/vulnerabilities", "/compliance", "/vessel", "/weekly", "/boards", "/briefs"]);
export function readsArchive(path: string) {
  return readers.has(path.replace(/\/$/, "") || "/") || path.startsWith("/news/");
}

// Renderable public titles only, never article text, flags, evidence or auth data.
// A snapshot is neither query data nor an input to counts, filters or exports.
const key = "maribly:news:titles:v1";
const ttl = 5 * 60_000;
type Headline = { id: string; title: string; date: string; source: string };
export function clearTitles() {
  try { sessionStorage.removeItem(key); } catch { /* optional */ }
}
export function saveTitles(owner: string, cards: FeedCard[], at: number) {
  if (!owner || !at) return;
  const titles = cards.filter(c => c.source && !c.manual && c.item.url?.startsWith("https://"))
    .slice(0, 4).map(c => ({ id: c.item.id, title: c.item.title.slice(0, 400), date: c.date, source: c.source!.name.slice(0, 120) }));
  try { sessionStorage.setItem(key, JSON.stringify({ owner, at, titles })); } catch { /* optional */ }
}
export function readTitles(owner: string, now = Date.now()): Headline[] {
  if (!owner) return [];
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (saved?.owner !== owner || !Number.isFinite(saved.at) || saved.at > now || now - saved.at >= ttl ||
        !Array.isArray(saved.titles) || saved.titles.length > 4) return [];
    return saved.titles.filter((h: Headline) => h && typeof h.id === "string" && /^[\da-f-]{36}$/i.test(h.id) &&
      typeof h.title === "string" && h.title.length <= 400 && typeof h.source === "string" &&
      h.source.length <= 120 && typeof h.date === "string" && Number.isFinite(Date.parse(h.date)));
  } catch { return []; }
}
