// Public references only. No private link or workspace identifiers.
export const paperExamples = [
  { key: "lwip", label: "lwIP · MQTT client", source: "CISA · 22 Sep 2026", path: "2.6 → 2.1 / 3.1" },
  { key: "gps", label: "Maritime GPS spoofing · v2", source: "arXiv · 29 Sep 2026", path: "1.3.4 → 1.3.1  /  1.3.2 → 3.3" },
] as const;
export const lwipTitle = "lwIP TCP/IP Stack MQTT Client Application";
export const gpsUrl = "https://arxiv.org/abs/2609.37676v2";
export function paperKey(item: {url?:string|null;title?:string|null}) {
  if (!item.url || !URL.canParse(item.url)) return;
  const url = new URL(item.url);
  if (url.protocol !== "https:" || url.port || url.username || url.password) return;
  const path = url.pathname.replace(/\/$/,"").toLowerCase();
  if (["www.cisa.gov","cisa.gov"].includes(url.hostname) &&
      path === "/news-events/ics-advisories/icsa-26-265-01" && item.title?.trim() === lwipTitle) return "lwip";
  if (url.origin === "https://arxiv.org" && path === "/abs/2609.37676v2") return "gps";
  return undefined;
}
export function arxivEdition(value?:string|null) {
  const match=value?.match(/^https?:\/\/(?:www\.)?arxiv\.org\/abs\/(\d{4}\.\d{4,5})v(\d+)(?:[?#/]|$)/i);
  return match ? { key:match[1]!, version:Number(match[2]) } : undefined;
}
export function versionedTitle(title:string,url?:string|null) {
  const edition=arxivEdition(url);
  return edition ? `v${edition.version} · ${title}` : title;
}
