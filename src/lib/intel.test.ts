import { relevantReportIds } from "./briefScope";
import { describe, expect, it } from "vitest";
import { compliance, entities, equipmentMatches, incidents, trends, vulnerabilities } from "./intel";
import type { FeedCard } from "./useFeed";

const now = Date.parse("2026-10-20T12:00:00Z");
const day = (n: number) => new Date(now - n * 86400e3).toISOString();
function card(id: string, o: { title: string; date: number; ttps?: { id: string; tactics: string[] }[]; cves?: string[]; actors?: string[]; text?: string; kev?: string[] }): FeedCard {
  const validated = {
    direct_components: [{ component_id: "1.3.4", confidence: 0.9, rationale: "", evidence_text: "x", evidence_type: o.cves?.length ? "vulnerability" : "observed_activity", component_known: true, evidence_verified: true }],
    ttps: (o.ttps ?? []).map((t) => ({ framework: "ATT&CK ICS", id: t.id, name: t.id, official_name: t.id, official_tactics: t.tactics, evidence_text: "x", evidence_type: "observed_activity", component_ids: ["1.3.4"], id_valid: true, status: "VALID", evidence_verified: true })),
    cves: (o.cves ?? []).map((c) => ({ id: c, evidence_text: "x", status: "VALID", nvd_description: "Flaw in Acme FAR-3000 radar firmware", evidence_verified: true })),
    threat_actors: [], malware: [], affected_technologies: [],
  };
  return { item: { id, title: o.title, summary: "", status: "done", also_reported_by: [], fetched_at: day(o.date), published_at: day(o.date) }, source: { name: "Src" }, ext: { validated, propagation: [] },
    direct: [{ id: "1.3.4", name: "GNSS / GPS Receiver", short: "GNSS", layer: "L1", confidence: 0.9 }], ttps: (o.ttps ?? []).map((t) => ({ framework: "ATT&CK ICS", id: t.id, name: t.id })),
    cves: o.cves ?? [], actors: o.actors ?? [], malware: [], tech: [], evidence: "", kev: o.kev ?? [], text: (o.text ?? o.title).toLowerCase(), gaps: [], newToModel: 0, newForComponent: 0, priority: 1, date: day(o.date) } as unknown as FeedCard;
}

describe("derived intel views", () => {
  const a = card("a", { title: "GPS jamming hits ships near Gibraltar strait", date: 1, ttps: [{ id: "T0814", tactics: ["inhibit-response-function"] }], actors: ["Sandworm"] });
  const b = card("b", { title: "Ships near Gibraltar strait hit by GPS jamming", date: 2, ttps: [{ id: "T0814", tactics: ["inhibit-response-function"] }], actors: ["sandworm"] });
  const c = card("c", { title: "Radar firmware flaw", date: 3, cves: ["CVE-2026-1234"], kev: ["CVE-2026-1234"] });
  it("groups reports of the same attack into one incident", () => {
    const inc = incidents([a, b, c]);
    expect(inc).toHaveLength(1);
    expect(inc[0]!.items).toHaveLength(2);
  });
  it("does not turn a sea name into a ship incident and preserves mixed and shore reports", () => {
    const incident = (title: string, summary: string, criterion = "maritime") =>
      ({ ...a, item: { ...a.item, title, summary, triage_criterion: criterion } });
    const air = incident("European and Med Jamming", "Commercial aircraft over the Mediterranean experienced GPS jamming.");
    expect(incidents([air])).toHaveLength(0);
    expect(incidents([incident("Baltic GPS jamming", "Regional interference")])).toHaveLength(0);
    expect(incidents([incident("Baltic GPS jamming", "Aircraft and vessels reported interference.")])[0]?.shore).toBe(false);
    expect(incidents([incident("Ransomware hits port of Tallinn", "", "shore")])[0]?.shore).toBe(true);
    expect(incidents([{ ...air, item: { ...air.item, summary: "", screenedForReader: true, vesselSubject: false } }])).toHaveLength(0);
    expect(incidents([{ ...air, item: { ...air.item, summary: "", screenedForReader: true, vesselSubject: true } }])).toHaveLength(1);
  });
  it("excludes general engineering papers, aviation and unverified claims from Overview", () => {
    const entry = (base: FeedCard, report_id: string, title: string) =>
      ({ ...base, item: { ...base.item, report_id, title, triage_criterion: "maritime" } });
    const paper = card("ev", { title: "Integration of digital twin models for intelligent fault detection in EV drive systems", date: 1 });
    expect(relevantReportIds([
      entry(paper, "ev", paper.item.title), entry(paper, "empty", "Cybersecurity for ships"),
      entry(a, "air", "Aircraft face GPS jamming over the Mediterranean"),
      entry(a, "claim", "Ransomware claim (unverified) on ships"), entry(a, "good", a.item.title)
    ])).toEqual(new Set(["good"]));
  });
  it("merges actor names case-insensitively", () => {
    expect(entities([a, b])).toEqual([expect.objectContaining({ name: "Sandworm", type: "actor" })]);
    expect(entities([a, b])[0]!.items).toHaveLength(2);
  });
  it("merges spacing variants, capitalises lowercase names and labels countries", () => {
    const x = card("x", { title: "One", date: 1, actors: ["space bears", "iran", "akira"] });
    const y = card("y", { title: "Two", date: 2, actors: ["SpaceBears"] });
    const byName = Object.fromEntries(entities([x, y]).map((e) => [e.name, e]));
    expect(Object.keys(byName).sort()).toEqual(["Akira", "Iran", "SpaceBears"]);
    expect(byName["SpaceBears"]!.items).toHaveLength(2);
    expect(byName["Iran"]!.country).toBe(true);
    expect(byName["Akira"]!.country).toBe(false);
  });
  it("lists confirmed CVEs with KEV first", () => {
    expect(vulnerabilities([a, c])).toEqual([expect.objectContaining({ id: "CVE-2026-1234", kev: true })]);
  });
  it("places techniques in control areas by tactic", () => {
    const r = compliance([a, b, c], 90, now);
    expect(r.fr.get("FR3")!.items).toHaveLength(2);
    expect(r.fr.get("FR6")!.items).toHaveLength(3);
    expect(r.e26.get("Respond")!.items).toHaveLength(2);
  });
  it("counts weekly trends", () => {
    expect(trends([a, b, c], 8, now).techniques[0]).toEqual(expect.objectContaining({ key: "ATT&CK ICS|T0814", total: 2, recent: 2 }));
  });
  it("matches equipment by model name as a whole word", () => {
    expect(equipmentMatches({ id: "1", component_id: "1.3.4", vendor: "Acme", product: "FAR-3000" }, [a, c]).map((x) => x.item.id)).toEqual(["c"]);
    expect(equipmentMatches({ id: "2", component_id: "1.3.4", vendor: "Acme", product: "FAR-30" }, [c])).toHaveLength(0);
  });
});

describe("actor names", () => {
  it("leaves out researchers and generic roles", async () => {
    const { isEntityName } = await import("./intel");
    expect(["Claroty Team82", "Researcher / Attacker", "artificial intelligence agent", "Iranian-linked threat actors", "Claroty (researcher/vendor)"].filter(isEntityName)).toEqual([]);
    expect(["Sandworm", "APT28", "TRITON", "North Korea"].every(isEntityName)).toBe(true);
  });
  it("leaves out category words and merges spellings of one name", async () => {
    const { isEntityName } = await import("./intel");
    expect(["ransomware", "malware", "a backdoor", "Ransomware gang"].filter(isEntityName)).toEqual([]);
    expect(["Akira", "LockBit", "RansomHub"].every(isEntityName)).toBe(true);
  });
});
