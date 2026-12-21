export const GHSA_PACKAGES = ["torch", "tensorflow", "onnx", "onnxruntime", "opencv-python", "paho-mqtt", "asyncua", "opcua", "transformers", "safetensors", "huggingface-hub", "mlflow", "keras", "ultralytics"];
type Raw = { url: string; title: string; summary: string; content: string; published_at: string | null };
type Request = (url: string, init?: RequestInit) => Promise<Response>;
type Osv = { id: string; summary?: string; published?: string; withdrawn?: string; aliases?: string[]; database_specific?: { github_reviewed?: boolean; severity?: string }; affected?: { package?: { ecosystem: string; name: string } }[] };

/** Public OSV fallback: same reviewed GHSA records and PyPI packages, metadata only. */
export async function fetchGhsaRecords(url: string, since: string, request: Request): Promise<{ raws: Raw[]; note?: string }> {
  const u = new URL(url);
  u.search = new URLSearchParams({ affects: GHSA_PACKAGES.join(","), type: "reviewed", published: `>=${since}`, per_page: "100", sort: "published", direction: "desc" }).toString();
  const r = await request(u.toString(), { headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
  if (r.ok) {
    if (/rel="next"/.test(r.headers.get("link") ?? "")) throw new Error("GitHub advisory window exceeds 100 records; narrow the window before retrying.");
    const records = await r.json() as { ghsa_id: string; cve_id?: string; html_url: string; summary: string; severity: string; published_at: string; vulnerabilities?: { package?: { name: string } }[] }[];
    return { raws: records.map(a => {
      const pk = [...new Set((a.vulnerabilities ?? []).map(v => v.package?.name).filter(Boolean))].join(", ");
      const text = `${a.ghsa_id}${a.cve_id ? ` / ${a.cve_id}` : ""} · ${a.severity} · packages: ${pk}. ${a.summary}`.slice(0, 700);
      return { url: a.html_url, title: `${a.ghsa_id}: ${a.summary}`.slice(0, 300), summary: text, content: text, published_at: a.published_at };
    }) };
  }
  // An independent documented public service, with no new credential or bot-challenge bypass.
  if (r.status !== 403 && r.status !== 429) throw new Error(`HTTP ${r.status} from api.github.com`);
  const out = new Map<string, Raw>();
  let cursor = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < GHSA_PACKAGES.length) {
      const name = GHSA_PACKAGES[cursor++]!;
      let pageToken: string | undefined;
      for (let page = 0; page < 3; page++) {
        const response = await request("https://api.osv.dev/v1/query", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ package: { name, ecosystem: "PyPI" }, ...(pageToken ? { page_token: pageToken } : {}) }) });
        if (!response.ok) throw new Error(`GitHub HTTP ${r.status}; OSV fallback HTTP ${response.status}`);
        const data = await response.json() as { vulns?: Osv[]; next_page_token?: string };
        for (const a of data.vulns ?? []) {
          if (!/^GHSA-[a-z0-9-]+$/.test(a.id) || a.withdrawn || a.database_specific?.github_reviewed !== true || !a.published || !Number.isFinite(Date.parse(a.published)) || Date.parse(a.published) < Date.parse(since)) continue;
          const pk = [...new Set((a.affected ?? []).filter(v => v.package?.ecosystem === "PyPI").map(v => v.package!.name))];
          if (!pk.some(p => GHSA_PACKAGES.includes(p))) continue;
          const cves = (a.aliases ?? []).filter(id => /^CVE-\d{4}-\d+$/.test(id));
          const summary = a.summary ?? a.id;
          const text = `${a.id}${cves.length ? ` / ${cves.join(", ")}` : ""} · ${a.database_specific.severity ?? "unknown severity"} · packages: ${pk.join(", ")}. ${summary}\nMetadata retrieved via OSV's public GitHub advisory mirror.`.slice(0, 700);
          out.set(a.id, { url: `https://github.com/advisories/${a.id}`, title: `${a.id}: ${summary}`.slice(0, 300), summary: text, content: text, published_at: a.published });
        }
        pageToken = data.next_page_token;
        if (!pageToken) break;
        if (page === 2) throw new Error("OSV fallback pagination limit reached; source check is incomplete.");
      }
    }
  }));
  return { raws: [...out.values()].sort((a,b) => Date.parse(b.published_at!) - Date.parse(a.published_at!)), note: `GitHub API HTTP ${r.status}; used OSV public mirror (reviewed GHSA / PyPI only).` };
}
