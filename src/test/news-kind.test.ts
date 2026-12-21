import { describe, expect, it } from "vitest";
import { contentDepth, newsKind, relatedComponents } from "@/lib/newsKind";
import type { Validated } from "@/lib/analysis";

type ET = "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat";
const v = (over: Partial<Validated>): Pick<Validated, "ttps" | "cves" | "direct_components"> => ({ ttps: [], cves: [], direct_components: [], ...over });
const dc = (id: string, evidence_type: ET) => ({ component_id: id, confidence: 0.9, rationale: "", evidence_text: "x", evidence_type, component_known: true, evidence_verified: true });
const ttp = (evidence_type: ET, ids: string[] = []) => ({ framework: "ATT&CK ICS", id: "T0866", name: "Exploitation of Remote Services", evidence_text: "x", evidence_type, component_ids: ids, id_valid: true, status: "VALID" as const, evidence_verified: true });

describe("newsKind", () => {
  it("is pending without an analysis and 'no security finding' for product news", () => {
    expect(newsKind(null)).toBe("pending");
    expect(newsKind(v({ direct_components: [dc("1.1.3", "observed_activity")] }))).toBe("general");
  });
  it("keeps attack, vulnerability, guidance and hypothetical apart", () => {
    expect(newsKind(v({ ttps: [ttp("observed_activity")] }))).toBe("observed_attack");
    expect(newsKind(v({ ttps: [ttp("vulnerability")] }))).toBe("vulnerability");
    expect(newsKind(v({ cves: [{ id: "CVE-2024-1", evidence_text: "x", status: "VALID", evidence_verified: true }] }))).toBe("vulnerability");
    expect(newsKind(v({ ttps: [ttp("guidance_or_mitigation")] }))).toBe("guidance");
    expect(newsKind(v({ ttps: [ttp("hypothetical_threat")] }))).toBe("hypothetical");
  });
  it("calls an item an observed attack only when the report itself describes it and the quote was found", () => {
    expect(newsKind(v({ ttps: [{ ...ttp("observed_activity"), mapping_type: "explicit" }] }))).toBe("observed_attack");
    expect(newsKind(v({ ttps: [{ ...ttp("observed_activity"), mapping_type: "inferred" }] }))).toBe("security");
    expect(newsKind(v({ ttps: [{ ...ttp("observed_activity"), evidence_verified: false }] }))).toBe("security");
    expect(newsKind(v({ ttps: [{ ...ttp("observed_activity"), mapping_type: "inferred" }, ttp("guidance_or_mitigation")] }))).toBe("guidance");
  });
});

describe("relatedComponents", () => {
  it("separates components with security evidence from mere mentions", () => {
    const r = relatedComponents(v({ direct_components: [dc("1.1.3", "observed_activity"), dc("1.3.4", "observed_activity")], ttps: [ttp("observed_activity", ["1.3.4"])] }));
    expect(r).toEqual({ evidence: ["1.3.4"], mentioned: ["1.1.3"] });
  });
});

describe("contentDepth", () => {
  it("flags title-only publisher indexes and summary-only news", () => {
    expect(contentDepth({ url: "https://www.dragos.com/blog/", content_policy: "summary" })).toBe("title");
    expect(contentDepth({ url: "https://splash247.com/feed/", content_policy: "summary" })).toBe("summary");
    expect(contentDepth({ url: "https://www.cisa.gov/x.xml", content_policy: "full" })).toBe("full");
  });
});

describe("cover images", () => {
  it("reads the publisher's feed image and og:image, ignoring trackers and insecure URLs", async () => {
    const { feedImage, pageImage } = await import("@/lib/feed.server");
    expect(feedImage('<item><media:content url="https://cdn.x.com/a.jpg" medium="image"/></item>', "https://x.com/p")).toBe("https://cdn.x.com/a.jpg");
    expect(feedImage('<item><enclosure url="https://x.com/b.png" type="image/png"/></item>', "https://x.com/p")).toBe("https://x.com/b.png");
    expect(feedImage('<item><description>&lt;img src="/c.webp"&gt;</description></item>', "https://x.com/p")).toBe("https://x.com/c.webp");
    expect(feedImage('<item><media:thumbnail url="http://x.com/d.jpg"/></item>', "https://x.com/p")).toBeNull();
    expect(feedImage('<item><img src="https://feeds.feedburner.com/1x1.gif"></item>', "https://x.com/p")).toBeNull();
    expect(pageImage('<head><meta property="og:image" content="https://x.com/og.jpg"></head>', "https://x.com/a")).toBe("https://x.com/og.jpg");
    expect(pageImage('<head><meta content="/tw.jpg" name="twitter:image"></head>', "https://x.com/a")).toBe("https://x.com/tw.jpg");
  });
});
