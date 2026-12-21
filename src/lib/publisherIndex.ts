/** Supported official publisher indexes store title/link only;
 * it never fetches article bodies or guesses publication dates. */
export function isPublisherIndex(url: string): boolean {
  try {
    const u = new URL(url);
    return (["www.nozominetworks.com", "www.dragos.com", "www.sans.org"].includes(u.hostname) && /^\/blog\/?$/.test(u.pathname)) ||
      (u.hostname === "www.claroty.com" && /^\/team82\/research\/?$/.test(u.pathname)) ||
      (u.hostname === "www.hiddenlayer.com" && u.pathname === "/innovation-hub/research");
  } catch { return false; }
}
export function parsePublisherIndex(html: string, base: string) {
  if (!isPublisherIndex(base)) throw new Error("Unsupported publisher index");
  const clean = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g," ").replace(/\s+/g," ").trim();
  const items = new Map<string, { url: string; title: string; summary: string; content: string; published_at: null }>();
  const origin = new URL(base).origin;
  if (new URL(base).hostname === "www.hiddenlayer.com") {
    // Webflow titles and empty overlay links belong to the same card.
    for (const card of html.split(/(?=<div\b[^>]*\bfs-readtime-instance=")/i).slice(1)) {
      const title = clean(card.match(/<p\b[^>]*\bfs-list-field="title"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "");
      const href = card.match(/<a\b[^>]*\bhref="(\/research\/[^"/]+)"/i)?.[1];
      if (!href || title.length < 20) continue;
      const url = new URL(href, base).toString();
      items.set(url, { url, title, summary: "", content: title, published_at: null });
    }
  }
  for (const m of html.matchAll(/<a\b([^>]+)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1]!.match(/\bhref="([^"]+)"/i)?.[1];
    if (!href) continue;
    let url: URL;
    try { url = new URL(href, base); } catch { continue; }
    const claroty = new URL(base).hostname === "www.claroty.com";
    if (url.origin !== origin || !(claroty ? /^\/team82\/research\/[^/]+\/?$/ : /^\/blog\/[^/]+\/?$/).test(url.pathname)) continue;
    // Preserve the ICS source's scope instead of importing the whole SANS blog.
    if (url.hostname === "www.sans.org" && !/Industrial Control Systems Security/i.test(clean(m[2]!))) continue;
    const heading = m[2]!.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
    const title = clean(heading ?? m[1]!.match(/aria-label="([^"]+)"/i)?.[1] ?? m[2]!);
    if (title.length < 20 || /^(read (the |this )?(blog|more)|learn more)\b/i.test(title)) continue;
    items.set(url.toString(), { url: url.toString(), title, summary: "", content: title, published_at: null });
  }
  if (!items.size) throw new Error("No article titles found on publisher index (layout may have changed)");
  return [...items.values()].slice(0, 50);
}
