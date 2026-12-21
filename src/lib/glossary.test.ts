import { describe, expect, it } from "vitest";
import { GLOSSARY, glossaryParts } from "./glossary";

describe("glossary", () => {
  it("marks each term once and keeps the text intact", () => {
    const text = "Spoofed GPS and AIS data confused the ECDIS; GPS was later restored.";
    const parts = glossaryParts(text);
    expect(parts.map((p) => p.text).join("")).toBe(text);
    expect(parts.filter((p) => p.term).map((p) => p.term)).toEqual(["GPS", "AIS", "ECDIS"]);
  });
  it("matches acronyms only in capitals and words in any case, longest first", () => {
    expect(glossaryParts("ais data").some((p) => p.term)).toBe(false);
    expect(glossaryParts("Jamming near the port").find((p) => p.term)?.term).toBe("jamming");
    expect(glossaryParts("fall back to dead reckoning").find((p) => p.term)?.term).toBe("dead reckoning");
    expect(glossaryParts("MITRE ATT&CK technique").find((p) => p.term)?.term).toBe("ATT&CK");
  });
  it("explains every term in one line", () => {
    for (const [t, e] of Object.entries(GLOSSARY)) { expect(e.length, t).toBeGreaterThan(20); expect(e.includes("\n"), t).toBe(false); }
  });
});
