import { describe, expect, it, vi } from "vitest";
import { fetchGhsaRecords, GHSA_PACKAGES } from "./ghsa";
const record = { id: "GHSA-abcd-1234-efgh", summary: "Tensor vulnerability", published: "2026-10-01T00:00:00Z", aliases: ["CVE-2026-12345"], database_specific: { github_reviewed: true, severity: "HIGH" }, affected: [{ package: { ecosystem: "PyPI", name: "torch" } }] };
const json = (data: unknown, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
describe("GitHub advisory fallback", () => {
  it("uses only reviewed, current, non-withdrawn GHSA records and keeps their canonical source", async () => {
    const request = vi.fn(async (url: string) => url.startsWith("https://api.github.com") ? json({},403) : json({ vulns: [record, { ...record,id:"OSV-1234" }, { ...record,id:"GHSA-old",published:"2020-01-01" }, { ...record,id:"GHSA-withdrawn",withdrawn:"2026-10-02" }, { ...record,id:"GHSA-unreviewed",database_specific:{github_reviewed:false} }, { ...record,id:"GHSA-other",affected:[{package:{ecosystem:"npm",name:"torch"}}] }] }));
    const result = await fetchGhsaRecords("https://api.github.com/advisories", "2026-09-01", request);
    expect(result.raws).toHaveLength(1);
    expect(result.raws[0]!.url).toBe(`https://github.com/advisories/${record.id}`);
    expect(result.raws[0]!.summary).toContain("via OSV");
    expect(result.note).toContain("HTTP 403");
    expect(request).toHaveBeenCalledTimes(1 + GHSA_PACKAGES.length);
  });
  it("follows OSV pagination rather than losing later results", async () => {
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("https://api.github.com")) return json({},429);
      const body = JSON.parse(init!.body as string);
      return json(body.package.name === "torch" ? body.page_token ? { vulns:[record] } : { next_page_token:"next" } : {});
    });
    expect((await fetchGhsaRecords("https://api.github.com/advisories","2026-09-01",request)).raws).toHaveLength(1);
    expect(request.mock.calls.some(([,init]) => init?.body?.toString().includes('"page_token":"next"'))).toBe(true);
  });
  it("does not hide unrelated failures or truncated GitHub responses", async () => {
    await expect(fetchGhsaRecords("https://api.github.com/advisories","2026-09-01",async()=>json({},500))).rejects.toThrow("HTTP 500");
    await expect(fetchGhsaRecords("https://api.github.com/advisories","2026-09-01",async()=>json([],200,{link:'<https://api.github.com/advisories?page=2>; rel="next"'}))).rejects.toThrow("exceeds 100");
  });
});
