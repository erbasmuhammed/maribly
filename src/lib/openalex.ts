/**
 * OpenAlex (https://openalex.org): open index of peer-reviewed literature, metadata CC0. Sources store a
 * works query (search + filters); each run asks only for recent works with an abstract and keeps title, DOI
 * link, venue, date and abstract (content policy "summary", like arXiv). No key is needed for a handful of
 * queries a day; OPENALEX_API_KEY raises the free daily budget. Without a prepaid balance OpenAlex answers
 * 429 when the budget is spent, so it can never bill.
 */
type Raw = { url: string; title: string; summary: string; content: string; published_at: string | null };

export type OpenAlexWork = {
  id?: string; doi?: string | null; display_name?: string | null; title?: string | null; publication_date?: string | null;
  type?: string | null; abstract_inverted_index?: Record<string, number[]> | null;
  primary_location?: { landing_page_url?: string | null; source?: { display_name?: string | null; type?: string | null } | null } | null;
  locations?: { landing_page_url?: string | null }[] | null;
  authorships?: { author?: { display_name?: string | null } | null }[] | null;
};

const SELECT = "id,doi,display_name,publication_date,type,abstract_inverted_index,primary_location,locations,authorships";

/** Adds the date window, field selection, sort, page size and optional key to a stored works query. */
export function openAlexQueryUrl(stored: string, since: Date, apiKey?: string): string {
  const u = new URL(stored);
  const day = since.toISOString().slice(0, 10);
  const filters = (u.searchParams.get("filter") ?? "").split(",").filter((f) => f && !f.startsWith("from_publication_date:"));
  if (!filters.some((f) => f.startsWith("has_abstract:"))) filters.push("has_abstract:true");
  if (!filters.some((f) => f.startsWith("is_retracted:"))) filters.push("is_retracted:false");
  filters.push(`from_publication_date:${day}`);
  u.searchParams.set("filter", filters.join(","));
  u.searchParams.set("select", SELECT);
  if (!u.searchParams.has("sort")) u.searchParams.set("sort", "publication_date:desc");
  if (!u.searchParams.has("per_page")) u.searchParams.set("per_page", "30");
  if (apiKey) u.searchParams.set("api_key", apiKey);
  return u.toString();
}

/** OpenAlex ships abstracts as an inverted index (word → positions); rebuild the running text. */
export function abstractText(index: Record<string, number[]> | null | undefined): string {
  if (!index) return "";
  const words: string[] = [];
  for (const [w, positions] of Object.entries(index)) for (const p of positions) words[p] = w;
  return words.filter((w) => w !== undefined).join(" ").replace(/\s+([,.;:!?)])/g, "$1").replace(/\(\s+/g, "(").trim();
}

const isDoiUrl = (u: string) => /^https?:\/\/(dx\.)?doi\.org\//i.test(u);
export const doiOf = (w: Pick<OpenAlexWork, "doi">) => w.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") || null;
/** OpenAlex's own page for a work (always resolves; shows abstract and every known link). */
export const openAlexPage = (id: string | undefined) => (id ? id.replace(/^https?:\/\/openalex\.org\//i, "https://openalex.org/works/") : "");

/**
 * The link readers follow: the publisher's landing page when OpenAlex knows one, otherwise the DOI if it is
 * registered (very new papers often carry a DOI that doi.org cannot resolve yet), otherwise OpenAlex's page.
 */
export function paperUrl(w: OpenAlexWork, doiRegistered: (doi: string) => boolean = () => true): string {
  const pages = [w.primary_location?.landing_page_url, ...(w.locations ?? []).map((l) => l.landing_page_url)].filter((u): u is string => !!u && /^https?:\/\//i.test(u));
  const direct = pages.find((u) => !isDoiUrl(u));
  if (direct) return direct;
  const doi = doiOf(w);
  if (doi && doiRegistered(doi)) return `https://doi.org/${doi}`;
  return openAlexPage(w.id) || (doi ? `https://doi.org/${doi}` : "");
}

export function parseOpenAlexWorks(json: unknown, doiRegistered?: (doi: string) => boolean): Raw[] {
  const results = ((json as { results?: OpenAlexWork[] })?.results ?? []);
  return results.flatMap((w) => {
    const title = (w.display_name ?? w.title ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    const abstract = abstractText(w.abstract_inverted_index);
    const doi = doiOf(w);
    const url = paperUrl(w, doiRegistered);
    if (!title || !url) return [];
    const venue = w.primary_location?.source?.display_name ?? "";
    const authors = (w.authorships ?? []).map((a) => a.author?.display_name).filter(Boolean) as string[];
    const byline = [authors.length > 3 ? `${authors.slice(0, 3).join(", ")} et al.` : authors.join(", "), venue, w.publication_date, doi ? `DOI ${doi}` : ""].filter(Boolean).join(" · ");
    const summary = abstract.length > 700 ? `${abstract.slice(0, 700)}…` : abstract;
    const pub = w.publication_date ? new Date(`${w.publication_date}T00:00:00Z`) : null;
    return [{ url, title, summary, content: [title, byline, abstract].filter(Boolean).join("\n\n"), published_at: pub && !isNaN(+pub) ? pub.toISOString() : null }];
  });
}
