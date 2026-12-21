// Pinned MITRE knowledge-base releases for research runs (KB_PINNED=true) and for the reproducibility package.
// Each file is fetched at a fixed git commit and refused if its SHA-256 differs.
export type KbPin = { framework: string; file: string; repository: string; tag: string | null; commit: string; path: string; sha256: string; release: string };
export const KB_PINS: KbPin[] = [
  { framework: "ATT&CK Enterprise", file: "attack-enterprise-v20.0.json", repository: "mitre-attack/attack-stix-data", tag: "v20.0", commit: "20664a889568dce884a1dac0ec7b12ae3a199f51", path: "enterprise-attack/enterprise-attack-20.0.json", sha256: "81113ba98afa2928f3dcff62022539f7ce30c315c32e14422f11ff95ce534352", release: "20.0" },
  { framework: "ATT&CK ICS", file: "attack-ics-v20.0.json", repository: "mitre-attack/attack-stix-data", tag: "v20.0", commit: "20664a889568dce884a1dac0ec7b12ae3a199f51", path: "ics-attack/ics-attack-20.0.json", sha256: "c9ca0ce523a1b5e512060a390415e8aefe8f6d32c5f82d7de81264960c1e1183", release: "20.0" },
  { framework: "ATLAS", file: "atlas-v2026.09.json", repository: "mitre-atlas/atlas-data", tag: "v2026.09", commit: "3259f388d19cbcca11bacf12a0ef97f4198f711b", path: "dist/v6/ATLAS-2026.09.yaml", sha256: "935efa93e28294432d3e2f537eb94991ef8d1f8c58341cd360ea3321ddb66688", release: "2026.09" },
  { framework: "EMB3D", file: "emb3d-v2.0.1-ids.json", repository: "mitre/emb3d", tag: null, commit: "0d7c25bb4e2928c516fb5811aaab9ff8bab2896c", path: "assets/emb3d-stix-2.0.1.json", sha256: "3fed4b36a8907cefcfcb2ae051e0dae87bfdb18d23ffa780731e3dda0cebc1d8", release: "2.0.1" },
];
export const pinnedUrl = (p: Pick<KbPin, "repository" | "commit" | "path">) => `https://raw.githubusercontent.com/${p.repository}/${p.commit}/${p.path}`;
export const pinFor = (framework: string) => KB_PINS.find((p) => p.framework === framework);
/** KB_PINNED=true makes the live sync use the pinned releases (research configuration). */
export const kbPinned = () => (typeof process !== "undefined" ? process.env["KB_PINNED"] : "") === "true";
/** KB_AUTO_SYNC=false stops scheduled runs from syncing the knowledge base (manual Sync now still works). */
export const kbAutoSync = () => (typeof process !== "undefined" ? process.env["KB_AUTO_SYNC"] : "") !== "false";
