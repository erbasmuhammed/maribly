import { describe, expect, it } from "vitest";
import { weekWindow, weeklyTop } from "./weekly";
import type { FeedCard } from "./useFeed";

type ET = "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat";
const now = Date.parse("2026-11-02T12:00:00Z");
const day = (d: number) => new Date(now - d * 86400e3).toISOString();
const card = (id: string, daysAgo: number, et: ET | null, opts: { kev?: string[]; priority?: number; part?: string; title?: string; source?: string } = {}): FeedCard => {
  const part = opts.part ?? "1.3.4";
  const validated = et ? { ttps: [{ framework: "ATT&CK ICS", id: "T0830", name: "x", evidence_text: "x", evidence_type: et, component_ids: [part], id_valid: true, evidence_verified: true, status: "VALID", mapping_type: "explicit" }],
    cves: [], direct_components: [{ component_id: part, confidence: 0.9, rationale: "", evidence_text: "x", evidence_type: et, component_known: true, evidence_verified: true }] } : { ttps: [], cves: [], direct_components: [] };
  return { item: { id, title: opts.title ?? id, summary: "", status: "done" }, source: { name: opts.source ?? id }, ext: { validated }, kev: opts.kev ?? [], priority: opts.priority ?? 0, date: day(daysAgo) } as unknown as FeedCard;
};

describe("this week at sea", () => {
  it("puts items to look at first, then items to keep an eye on, and keeps to the 7-day window", () => {
    const cards = [card("old-attack", 9, "observed_activity"), card("flaw", 2, "vulnerability", { priority: 5 }), card("attack", 3, "observed_activity"), card("research", 1, "hypothetical_threat"), card("kev", 4, "vulnerability", { kev: ["CVE-1"] })];
    const r = weeklyTop(cards, [], weekWindow(now));
    expect(r.top.map((e) => e.card.item.id)).toEqual(["attack", "kev", "flaw", "research"]);
    expect(r.counts).toEqual({ act: 2, watch: 1, background: 1 });
    expect(r.total).toBe(4);
  });
  it("moves back one week at a time", () => {
    const w = weekWindow(now, 1);
    expect(weeklyTop([card("old-attack", 9, "observed_activity")], [], w).top.map((e) => e.card.item.id)).toEqual(["old-attack"]);
  });
  it("leaves out background items without a ship system", () => {
    expect(weeklyTop([card("general", 1, null)], [], weekWindow(now)).top).toEqual([]);
  });
  it("takes at most two items per ship system and says how many more there are", () => {
    const cards = [card("gnss1", 1, "observed_activity"), card("gnss2", 2, "observed_activity"), card("gnss3", 3, "observed_activity"),
      card("satcom", 1.5, "observed_activity", { part: "2.6" }), card("gnss-flaw", 1, "vulnerability")];
    const r = weeklyTop(cards, [], weekWindow(now), 3);
    expect(r.top.map((e) => e.card.item.id)).toEqual(["gnss1", "satcom", "gnss2"]);
    expect(r.top.find((e) => e.card.item.id === "gnss2")?.more).toBe(2);
  });
  it("still fills the list from one system when the week has nothing else", () => {
    const r = weeklyTop([card("a", 1, "observed_activity"), card("b", 2, "observed_activity"), card("c", 3, "observed_activity")], [], weekWindow(now));
    expect(r.top.map((e) => e.card.item.id)).toEqual(["a", "b", "c"]);
  });
  it("folds sibling CVEs of one advisory into one entry", () => {
    const t = (n: number) => `CVE-2026-2055${n}: In gnss, there is a possible out of bounds write due to a missing bounds check`;
    const r = weeklyTop([card("x0", 1, "vulnerability", { title: t(0), source: "NVD" }), card("x1", 1, "vulnerability", { title: t(1), source: "NVD" }), card("other", 2, "vulnerability", { title: "Other flaw", source: "NVD", part: "2.6" })], [], weekWindow(now));
    expect(r.top.map((e) => [e.card.item.id, e.similar.map((x) => x.item.id)])).toEqual([["x0", ["x1"]], ["other", []]]);
    expect(r.total).toBe(3);
  });
});

describe("shore incidents on the weekly page", () => {
  it("lets shore incidents take at most two places", () => {
    const shore = (id: string, d: number) => { const c = card(id, d, null); (c.item as { triage_criterion?: string }).triage_criterion = "shore";
      (c as { ext: unknown }).ext = { validated: { ttps: [{ framework: "ATT&CK Enterprise", id: "T1486", name: "x", evidence_text: "x", evidence_type: "observed_activity", component_ids: [], id_valid: true, evidence_verified: true, status: "VALID", mapping_type: "explicit" }], cves: [], direct_components: [] } }; return c; };
    const r = weeklyTop([shore("s1", 1), shore("s2", 2), shore("s3", 3), card("ship", 4, "observed_activity", { part: "2.6" })], [], weekWindow(now), 3);
    expect(r.top.map((e) => e.card.item.id)).toEqual(["ship", "s1", "s2"]);
  });
});
