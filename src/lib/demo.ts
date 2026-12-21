/**
 * Demo mode (env DEMO_MODE=true): ingestion only runs on sources whose content is public domain or
 * openly licensed — US federal (CISA, NVD, MARAD, NGA), UK NCSC (Open Government Licence),
 * CERT-EU and MITRE. Everything else is skipped, so a fresh install never fetches non-open articles.
 */
export const OPEN_LICENCE_HOSTS = [
  "cisa.gov", "nvd.nist.gov", "maritime.dot.gov", "msi.nga.mil", // US federal works (public domain)
  "ncsc.gov.uk", // UK Open Government Licence v3.0
  "cert.europa.eu", // CERT-EU (EU reuse policy, CC BY 4.0)
  "export.arxiv.org", // arXiv metadata and abstracts (CC0 1.0)
  "github.com/mitre-attack", "raw.githubusercontent.com/mitre-attack", "github.com/mitre-atlas", "raw.githubusercontent.com/mitre-atlas", "emb3d.mitre.org", // MITRE
] as const;

export function isOpenLicenceSource(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  const hostPath = `${u.hostname.replace(/^www\./, "")}${u.pathname}`;
  return OPEN_LICENCE_HOSTS.some((h) => (h.includes("/") ? hostPath.startsWith(h) : u.hostname === h || u.hostname.endsWith(`.${h}`)));
}

export const demoMode = () => (typeof process !== "undefined" ? process.env["DEMO_MODE"] : "") === "true";
