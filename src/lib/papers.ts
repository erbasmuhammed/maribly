/**
 * Extra paper indexes next to OpenAlex and arXiv:
 * - Semantic Scholar (kind "semantic_scholar"): bulk paper search with boolean queries, newest first. Free; the
 *   shared anonymous pool is often rate-limited, so SEMANTIC_SCHOLAR_API_KEY (free on request) is recommended.
 * - Crossref (kind "crossref"): newly registered journal and conference DOIs with a deposited abstract. Free, no key.
 *
 * Both keep only title, DOI/link, authors, venue, date and abstract (content policy "summary", like OpenAlex).
 * A stored query may carry a `match` parameter (never sent): groups separated by ";" with alternatives separated by
 * "|". Every group needs one alternative at a word start in the title or abstract. Crossref has no boolean search,
 * so `match` is how its query says "maritime AND cyber"; it is part of the source query, not a keyword gate.
 */
import { plainText } from "./headline";
type Raw = { url: string; title: string; summary: string; content: string; published_at: string | null };

export type MatchGroups = string[][];
export function parseMatch(spec: string | null | undefined): MatchGroups {
  return (spec ?? "").split(";").map((g) => g.split("|").map((t) => t.trim().toLowerCase()).filter(Boolean)).filter((g) => g.length);
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function matchesGroups(text: string, groups: MatchGroups): boolean {
  const t = text.toLowerCase();
  return groups.every((g) => g.some((term) => new RegExp(`(^|[^a-z0-9])${esc(term)}`).test(t)));
}

// Titles and abstracts arrive with HTML/JATS markup, sometimes escaped ("&lt;B&gt;"): decode, then remove it.
const clean = (s: string | null | undefined) => plainText(s ?? "");
const day = (d: Date) => d.toISOString().slice(0, 10);
function byline(authors: string[], venue: string, date: string | null, doi: string | null) {
  return [authors.length > 3 ? `${authors.slice(0, 3).join(", ")} et al.` : authors.join(", "), venue, date, doi ? `DOI ${doi}` : ""].filter(Boolean).join(" · ");
}
/** Publication dates in the future (issue dates) would float above today's news; use the fallback date instead. */
function pubDate(date: string | null | undefined, fallback: string | null, now: Date): string | null {
  const d = date ? new Date(date.length === 4 ? `${date}-01-01T00:00:00Z` : date.length === 7 ? `${date}-01T00:00:00Z` : `${date.slice(0, 10)}T00:00:00Z`) : null;
  if (d && !isNaN(+d) && +d <= +now) return d.toISOString();
  return fallback;
}
function paper(title: string, url: string, abstract: string, authors: string[], venue: string, date: string | null, doi: string | null, published_at: string | null): Raw {
  const summary = abstract ? (abstract.length > 700 ? `${abstract.slice(0, 700)}…` : abstract) : byline(authors, venue, date, doi);
  return { url, title, summary, content: [title, byline(authors, venue, date, doi), abstract].filter(Boolean).join("\n\n"), published_at };
}

// ---------- Semantic Scholar ----------
const S2_FIELDS = "title,abstract,externalIds,venue,publicationDate,year,authors,url";
export function semanticScholarQueryUrl(stored: string, since: Date): { url: string; match: MatchGroups } {
  const u = new URL(stored);
  const match = parseMatch(u.searchParams.get("match"));
  u.searchParams.delete("match");
  u.searchParams.set("fields", S2_FIELDS);
  u.searchParams.set("publicationDateOrYear", `${day(since)}:`);
  if (!u.searchParams.has("sort")) u.searchParams.set("sort", "publicationDate:desc");
  return { url: u.toString(), match };
}
export type S2Paper = {
  paperId?: string; title?: string | null; abstract?: string | null; venue?: string | null; publicationDate?: string | null; year?: number | null;
  url?: string | null; externalIds?: { DOI?: string | null } | null; authors?: { name?: string | null }[] | null;
};
export const s2Dois = (json: unknown) => (((json as { data?: S2Paper[] })?.data ?? []).map((p) => p.externalIds?.DOI).filter((d): d is string => !!d));
export function parseSemanticScholar(json: unknown, match: MatchGroups, doiRegistered: (doi: string) => boolean = () => true, now = new Date(), limit = 30): Raw[] {
  const rows = ((json as { data?: S2Paper[] })?.data ?? []);
  const out: Raw[] = [];
  for (const p of rows) {
    const title = clean(p.title), abstract = clean(p.abstract);
    if (!title || !matchesGroups(`${title} ${abstract}`, match)) continue;
    const doi = p.externalIds?.DOI || null;
    const url = doi && doiRegistered(doi) ? `https://doi.org/${doi}` : p.url || (p.paperId ? `https://www.semanticscholar.org/paper/${p.paperId}` : "");
    if (!url) continue;
    const date = p.publicationDate ?? (p.year ? String(p.year) : null);
    out.push(paper(title, url, abstract, (p.authors ?? []).map((a) => clean(a.name)).filter(Boolean), clean(p.venue), date, doi, pubDate(date, now.toISOString(), now)));
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- Crossref ----------
const CROSSREF_SELECT = "DOI,title,abstract,container-title,author,published,created,type";
export function crossrefQueryUrl(stored: string, since: Date): { url: string; match: MatchGroups } {
  const u = new URL(stored);
  const match = parseMatch(u.searchParams.get("match"));
  u.searchParams.delete("match");
  const filters = (u.searchParams.get("filter") ?? "").split(",").filter((f) => f && !f.startsWith("from-created-date:") && !f.startsWith("has-abstract:"));
  filters.push("has-abstract:true", `from-created-date:${day(since)}`);
  u.searchParams.set("filter", filters.join(","));
  u.searchParams.set("select", CROSSREF_SELECT);
  if (!u.searchParams.has("sort")) u.searchParams.set("sort", "score");
  if (!u.searchParams.has("rows")) u.searchParams.set("rows", "100");
  return { url: u.toString(), match };
}
type DateParts = { "date-parts"?: (number | null)[][]; "date-time"?: string } | null | undefined;
const partsDate = (d: DateParts) => {
  const p = d?.["date-parts"]?.[0]?.filter((x): x is number => typeof x === "number") ?? [];
  return p.length ? p.map((x, i) => (i ? String(x).padStart(2, "0") : String(x))).join("-") : null;
};
export type CrossrefWork = {
  DOI?: string; title?: string[]; abstract?: string; "container-title"?: string[]; type?: string;
  author?: { given?: string; family?: string; name?: string }[]; published?: DateParts; created?: DateParts;
};
export function parseCrossref(json: unknown, match: MatchGroups, now = new Date(), limit = 30): Raw[] {
  const items = ((json as { message?: { items?: CrossrefWork[] } })?.message?.items ?? []);
  const out: Raw[] = [];
  for (const w of items) {
    const title = clean(w.title?.[0]), abstract = clean(w.abstract?.replace(/<jats:title>[^<]*<\/jats:title>/gi, " "));
    if (!title || !w.DOI || !matchesGroups(`${title} ${abstract}`, match)) continue;
    const authors = (w.author ?? []).map((a) => clean(a.name ?? [a.given, a.family].filter(Boolean).join(" "))).filter(Boolean);
    const date = partsDate(w.published);
    const created = w.created?.["date-time"] ? new Date(w.created["date-time"]).toISOString() : null;
    // Crossref registers every DOI it lists, so the doi.org link always resolves.
    out.push(paper(title, `https://doi.org/${w.DOI}`, abstract, authors, clean(w["container-title"]?.[0]), date, w.DOI, pubDate(date, created, now)));
    if (out.length >= limit) break;
  }
  return out;
}
