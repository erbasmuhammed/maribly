import { isSectorTrend, sameSectorTrend } from "./readerSignals";
/**
 * Groups reports of the same story so a reader sees one entry with every outlet that covered it, instead of one card
 * per outlet. Deterministic text rules, no AI. Nothing is merged or hidden in the data: each report keeps its own
 * item, analysis and page; the group only decides what is listed together.
 *
 * Two reports are the same story when either
 *  - their titles share most significant words and they are at most 10 days apart (the rule the Incidents page has
 *    always used), or
 *  - they come from different outlets, are at most 4 days apart, both titles name the same organisation, product or
 *    vessel (a "name": a word the collected texts write with a capital letter inside sentences, that is not a place,
 *    nationality, month or common acronym, and that titles do not carry all the time), and they share two more
 *    significant words.
 *    Example: five outlets on "Maersk confirms cyber attack on a legacy system".
 * Only items the caller marks eligible are grouped (news outlets; not advisories, CVE records, papers or leak-site
 * claims, whose titles repeat a vendor or product by nature).
 */
import { PLACES } from "./places";
import { SEA_AREAS } from "./gnssMap";

export type StoryDoc = { id: string; title: string; summary: string; date: string; source: string; eligible: boolean };
export type Story<T> = { key: string; lead: T; items: T[] };

const DAY = 86400e3;
const STOP = new Set(("a an and are as at be by for from has have in into is it its of on or over says the to with after new report reports how why what amid vs " +
  "this that these those their there was were will would can could not but than then which who whose been being about more most also said say").split(" "));
// Capitalised words that are not the name of a story's subject.
const NOT_NAMES = new Set(("january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday " +
  "gps gnss ais pnt imo nato cisa uscg ukmto ecdis gmdss vsat satcom galileo glonass beidou starlink navtex navarea linux windows android internet web " +
  "american british chinese russian iranian ukrainian danish dutch german french italian spanish greek turkish norwegian swedish finnish estonian polish japanese korean indian israeli european asian african " +
  "america britain china russia iran ukraine denmark netherlands germany france italy spain greece turkey norway sweden finland estonia poland japan korea india israel europe asia africa " +
  "states united kingdom union north south east west eastern western northern southern arctic atlantic pacific").split(" "));
const PLACE_WORDS = new Set([...PLACES.map((p) => p.name), ...SEA_AREAS.map((a) => a.name)].flatMap((n) => n.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 2));

/** A crude stem so "confirms", "confirmed" and "cyber-attack", "cybersecurity" compare equal. */
export function stem(word: string): string {
  let w = word.toLowerCase().replace(/[’']s$/, "").replace(/[^a-z0-9]/g, "");
  if (w.startsWith("cyber")) return "cyber";
  if (w.length > 5) {
    const m = /^(.*?)(ing|ed|es|s)$/.exec(w);
    if (m && m[1]!.length >= 4) { w = m[1]!; if (/([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1); }
  }
  return w;
}
const WORD = /[A-Za-z][A-Za-z0-9’'-]*/g;
const tokens = (text: string) => new Set((text.match(WORD) ?? []).map(stem).filter((w) => w.length > 2 && !STOP.has(w)));
const jaccard = (a: Set<string>, b: Set<string>) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, a.size + b.size - n); };
const titleCase = (title: string) => { const ws = (title.match(WORD) ?? []).filter((w) => w.length > 3); return ws.length >= 3 && ws.filter((w) => /^[A-Z]/.test(w)).length / ws.length >= 0.6; };

/** Words the texts write with a capital inside sentences at least four times out of five: names, not sentence starts. */
function nameLexicon(docs: readonly StoryDoc[]): Set<string> {
  const cap = new Map<string, number>(), low = new Map<string, number>();
  for (const d of docs) for (const text of [d.summary, titleCase(d.title) ? "" : d.title]) for (const sentence of text.split(/(?<=[.!?:;])\s+|\s[–—-]\s/)) {
    (sentence.match(WORD) ?? []).forEach((w, i) => { if (i === 0) return; const s = stem(w); const m = /^[A-Z]/.test(w) ? cap : low; m.set(s, (m.get(s) ?? 0) + 1); });
  }
  const names = new Set<string>();
  for (const [s, n] of cap) if (s.length > 2 && n / (n + (low.get(s) ?? 0)) >= 0.8 && !NOT_NAMES.has(s) && !PLACE_WORDS.has(s) && !STOP.has(s)) names.add(s);
  return names;
}

/** Stories among `items`, in the order of the first report of each; items that match nothing are stories of one. */
export function groupStories<T>(items: readonly T[], doc: (x: T) => StoryDoc, pickLead: (group: T[]) => T = (g) => g[0]!): Story<T>[] {
  const docs = items.map(doc);
  const idx = docs.map((d, i) => i).filter((i) => docs[i]!.eligible);
  const lexicon = nameLexicon(idx.map((i) => docs[i]!));
  const titleTok = new Map(idx.map((i) => [i, tokens(docs[i]!.title)]));
  const allTok = new Map(idx.map((i) => [i, tokens(`${docs[i]!.title} ${docs[i]!.summary}`)]));
  const time = new Map(idx.map((i) => [i, Date.parse(docs[i]!.date)]));
  // When each name appears in a title. A name that titles carry all the time (outside the days of the two reports)
  // cannot tell stories apart; a burst of titles within those days is the story itself and does not count against it.
  const nameTimes = new Map<string, number[]>();
  for (const i of idx) for (const w of titleTok.get(i)!) if (lexicon.has(w)) nameTimes.set(w, [...(nameTimes.get(w) ?? []), time.get(i)!]);
  const cap = Math.max(5, Math.round(idx.length * 0.03));
  const background = (w: string, t: number) => (nameTimes.get(w) ?? []).filter((x) => Math.abs(x - t) > 7 * DAY).length;
  const ownName = new Map(idx.map((i) => [i, tokens(docs[i]!.source)]));

  const trends = docs.map(d=>isSectorTrend(d.title));
  const same = (a: number, b: number) => {
    const gap = Math.abs(time.get(a)! - time.get(b)!);
    if (!(gap <= 10 * DAY)) return false;
    const ta = titleTok.get(a)!, tb = titleTok.get(b)!;
    if (trends[a] || trends[b]) return gap <= 4 * DAY &&
      (docs[a]!.title === docs[b]!.title || (docs[a]!.source !== docs[b]!.source && sameSectorTrend(docs[a]!, docs[b]!)));
    if (jaccard(ta, tb) >= 0.45) return true;
    if (gap > 4 * DAY || docs[a]!.source === docs[b]!.source) return false;
    const anchors = [...ta].filter((w) => tb.has(w) && lexicon.has(w) && background(w, time.get(a)!) <= cap && !ownName.get(a)!.has(w) && !ownName.get(b)!.has(w));
    if (!anchors.length) return false;
    const A = allTok.get(a)!, B = allTok.get(b)!;
    let shared = 0; for (const w of A) if (B.has(w) && !anchors.includes(w)) shared++;
    return shared >= 2;
  };

  // Union of matching pairs, so A–B and B–C put all three in one story.
  const parent = new Map<number, number>(idx.map((i) => [i, i]));
  const find = (i: number): number => { let r = i; while (parent.get(r)! !== r) r = parent.get(r)!; parent.set(i, r); return r; };
  const byTime = [...idx].sort((a, b) => time.get(a)! - time.get(b)!);
  for (let x = 0; x < byTime.length; x++) for (let y = x + 1; y < byTime.length; y++) {
    const a = byTime[x]!, b = byTime[y]!;
    if (time.get(b)! - time.get(a)! > 10 * DAY) break;
    if (find(a) !== find(b) && same(a, b)) parent.set(find(b), find(a));
  }
  const groups = new Map<number, number[]>();
  const out: Story<T>[] = [];
  items.forEach((_, i) => { if (!docs[i]!.eligible) return; const r = find(i); groups.set(r, [...(groups.get(r) ?? []), i]); });
  const done = new Set<number>();
  items.forEach((item, i) => {
    if (!docs[i]!.eligible) { out.push({ key: docs[i]!.id, lead: item, items: [item] }); return; }
    const r = find(i); if (done.has(r)) return; done.add(r);
    const members = groups.get(r)!.map((j) => items[j]!);
    const lead = pickLead(members);
    out.push({ key: doc(lead).id, lead, items: members });
  });
  return out;
}
