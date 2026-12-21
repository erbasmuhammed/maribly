import { describe, expect, it } from "vitest";
import { cleanSnippet, publisherLabel } from "./plain";

describe("publisherLabel", () => {
  it("keeps only the publisher", () => {
    expect(publisherLabel("CISA all cybersecurity advisories")).toBe("CISA");
    expect(publisherLabel("CISA ICS advisories")).toBe("CISA ICS");
    expect(publisherLabel("NVD 2.0")).toBe("NVD");
    expect(publisherLabel("arXiv · maritime cyber security")).toBe("arXiv");
    expect(publisherLabel("CERT@VDE advisories (industrial automation vendors)")).toBe("CERT@VDE");
    expect(publisherLabel("The Hacker News")).toBe("The Hacker News");
    expect(publisherLabel("JVN · Japan Vulnerability Notes")).toBe("JVN");
  });
});
describe("cleanSnippet", () => {
  it("drops advisory boilerplate at the start", () => {
    expect(cleanSnippet("View CSAF Summary Successful exploitation of this vulnerability")).toBe("Successful exploitation of this vulnerability");
    expect(cleanSnippet("View CSAF\nSummary\nSuccessful exploitation")).toBe("Successful exploitation");
    expect(cleanSnippet("CVE-2026-20728 Query: TensorFlow Protection mechanism failure")).toBe("TensorFlow Protection mechanism failure");
    expect(cleanSnippet("GPS spoofing has emerged")).toBe("GPS spoofing has emerged");
  });
});
