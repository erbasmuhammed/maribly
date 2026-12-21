import { describe, expect, it } from "vitest";
import sources from "../../data/sources.json";
import { csafChanges, parseCsafDoc, parseVictims, ransomwareFilter } from "./advisorySources";

describe("CSAF directory", () => {
  it("picks the newest changed advisories since the window, whatever the file order", () => {
    const csv = `"2019/sevd-2019-134-11.json","2026-09-08T07:00:00.000Z"\n"2026/sevd-2026-286-01.json","2026-10-13T07:00:00.000Z"\n"2026/sevd-2026-251-01.json","2026-09-08T07:00:00.000Z"\nbad line\n`;
    expect(csafChanges(csv, new Date("2026-09-01T00:00:00Z")).map((c) => c.path)).toEqual(["2026/sevd-2026-286-01.json", "2026/sevd-2026-251-01.json", "2019/sevd-2019-134-11.json"]);
    expect(csafChanges(csv, new Date("2026-10-01T00:00:00Z"))).toHaveLength(1);
  });
  it("keeps the notice link, summary first and drops the legal disclaimer", () => {
    const r = parseCsafDoc({ document: {
      title: "Multiple Vulnerabilities in Modicon Controller Products",
      tracking: { id: "SEVD-2019-134-11", initial_release_date: "2019-05-14T07:00:00Z", current_release_date: "2026-09-08T07:00:00Z" },
      notes: [{ category: "general", text: "Overview text." }, { category: "legal_disclaimer", text: "No warranty." }, { category: "summary", text: "Summary text." }],
      references: [{ category: "self", url: "https://download.example.com/notice.pdf" }, { category: "self", url: "https://download.example.com/sevd.json" }],
    } }, "https://www.se.com/.well-known/csaf/2019/sevd-2019-134-11.json");
    expect(r).toMatchObject({ url: "https://download.example.com/notice.pdf", title: "SEVD-2019-134-11 (updated 2026-09-08): Multiple Vulnerabilities in Modicon Controller Products", published_at: "2026-09-08T07:00:00.000Z" });
    expect(r?.summary.startsWith("Summary text.")).toBe(true);
    expect(r?.content).not.toContain("No warranty");
    expect(parseCsafDoc({ document: {} }, "x")).toBeNull();
  });
});

describe("ransomware.live claims", () => {
  const f = ransomwareFilter("https://api.ransomware.live/v2/recentvictims?activity=Transportation%7CLogistics&match=shipping%7Cport%7Cterminal");
  const since = new Date("2026-10-10T00:00:00Z");
  it("never sends the filter parameters", () => {
    expect(f.url).toBe("https://api.ransomware.live/v2/recentvictims");
  });
  it("keeps maritime transport claims, labelled unverified, without leak-site links", () => {
    const raws = parseVictims([
      { victim: "Asyaport container terminal", group: "akira", country: "TR", activity: "Transportation", description: "Port terminal operations", discovered: "2026-10-12T10:00:00Z", domain: "asyaport.com", url: "https://www.ransomware.live/id/abc", claim_url: "http://leak.onion/x", screenshot: "s.png" } as never,
      { victim: "Road Haulage Ltd", group: "play", activity: "Transportation", description: "Trucking", discovered: "2026-10-12T10:00:00Z" },
      { victim: "Harbor Clinic", group: "play", activity: "Healthcare", description: "port city clinic", discovered: "2026-10-12T10:00:00Z" },
      { victim: "Old Port Co", group: "lockbit", activity: "Transportation", discovered: "2026-09-01T00:00:00Z" },
    ], f, since);
    expect(raws).toHaveLength(1);
    expect(raws[0]).toMatchObject({ url: "https://www.ransomware.live/id/abc", title: "Ransomware claim (unverified): Asyaport container terminal — akira", published_at: "2026-10-12T10:00:00.000Z" });
    expect(raws[0]?.content).toContain("has not been verified");
    expect(JSON.stringify(raws)).not.toContain("onion");
    expect(JSON.stringify(raws)).not.toContain("s.png");
  });
  it("builds the ransomware.live page from victim@group when the API gives none", () => {
    const [r] = parseVictims([{ victim: "RJS Logistics", group: "akira", activity: "Logistics", description: "freight", discovered: "2026-10-12T00:00:00Z" }], { activity: null, match: [] }, since);
    expect(r?.url).toBe("https://www.ransomware.live/id/UkpTIExvZ2lzdGljc0Bha2lyYQ==");
  });
});

describe("shipped structured sources", () => {
  it("include the ransomware.live maritime filter", () => {
    const rows = sources as { kind: string; url: string }[];
    const rw = rows.find((s) => s.kind === "ransomware_live");
    expect(rw && ransomwareFilter(rw.url).match).toHaveLength(1);
  });
});

describe("ransomware.live PRO, RansomLook and OTX", () => {
  const since = new Date("2026-11-01T00:00:00Z");
  it("reads victim rows from the PRO API's wrapper object as well as the v2 array", async () => {
    const { victimRows, parseVictims, ransomwareFilter } = await import("./advisorySources");
    const row = { victim: "Nordic Ferries AB", group: "akira", country: "SE", activity: "Transportation/Logistics", discovered: "2026-11-04 10:00:00", description: "Ferry operator" };
    expect(victimRows([row])).toHaveLength(1);
    expect(victimRows({ client: "x", victims: [row] })).toHaveLength(1);
    expect(victimRows({ error: "bad key" })).toBeNull();
    const f = ransomwareFilter("https://api.ransomware.live/v2/recentvictims?activity=Transportation%7CLogistics&match=ferry%7Cferries%7Cshipping");
    const [r] = parseVictims({ victims: [row] }, f, since);
    expect(r).toMatchObject({ title: "Ransomware claim (unverified): Nordic Ferries AB — akira" });
  });
  it("keeps RansomLook posts of maritime victims only, with a per-victim link", async () => {
    const { parseRansomLook } = await import("./advisorySources");
    const { parseMatch } = await import("./papers");
    const posts = [
      { post_title: "Baltic Shipping Services", group_name: "qilin", discovered: "2026-11-04 08:12:00.123456", description: "Ship agency and stevedoring in Klaipeda", website: "balticshipping.lt" },
      { post_title: "Acme Dental Clinic", group_name: "qilin", discovered: "2026-11-04 09:00:00", description: "" },
      { post_title: "Port of Somewhere", group_name: "play", discovered: "2026-10-20 09:00:00", description: "" },
    ];
    const raws = parseRansomLook(posts, parseMatch("maritime|shipping|stevedor|port of|ferry"), since);
    expect(raws.map((r) => r.title)).toEqual(["Ransomware claim (unverified): Baltic Shipping Services — qilin"]);
    expect(raws[0]).toMatchObject({ url: "https://ransomlook.io/group/qilin?victim=Baltic%20Shipping%20Services", published_at: "2026-11-04T08:12:00.123Z" });
    expect(raws[0]!.summary).toMatch(/RansomLook \(CC BY 4\.0\) and has not been verified/);
  });
  it("keeps OTX pulses that name a maritime subject, with ATT&CK IDs, and drops delivery phishing lures", async () => {
    const { parseOtxPulses } = await import("./advisorySources");
    const json = { results: [
      { id: "abc123", name: "Phishing campaign against shipping companies and port operators", description: "Spear-phishing with ship manifest lures targeting vessel operators.", created: "2026-11-03T10:00:00", modified: "2026-11-04T10:00:00", tags: ["maritime"], industries: ["Shipping"], attack_ids: [{ id: "T1566.001", display_name: "Spearphishing Attachment" }, "T1204"], author_name: "analyst", references: ["https://example.org/report", "http://insecure"] },
      { id: "def456", name: "DHL shipping invoice phishing", description: "Fake parcel delivery notifications.", created: "2026-11-03T10:00:00", modified: "2026-11-03T10:00:00", tags: ["phishing"] },
      { id: "ghi789", name: "Generic infostealer", description: "Browser credential theft.", created: "2026-11-03T10:00:00", modified: "2026-11-03T10:00:00" },
      { id: "old", name: "Old maritime pulse", description: "vessel", created: "2026-01-03T10:00:00", modified: "2026-01-03T10:00:00" },
    ] };
    const raws = parseOtxPulses(json, since);
    expect(raws.map((r) => r.url)).toEqual(["https://otx.alienvault.com/pulse/abc123"]);
    expect(raws[0]!.content).toContain("ATT&CK: T1566.001, T1204");
    expect(raws[0]!.content).toContain("https://example.org/report");
    expect(raws[0]!.content).not.toContain("http://insecure");
    expect(raws[0]!.summary).toMatch(/^Community threat report \(OTX pulse by analyst\)/);
  });
});
