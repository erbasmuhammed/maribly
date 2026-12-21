# Notices and third-party material

Maribly is Copyright (C) 2026 Muhammed Erbaş and contributors. It is licensed under the GNU Affero General Public License v3.0 or later (`LICENSE`).

The repository also contains or refers to the third-party material listed below. That material keeps its own terms; the AGPL does not apply to it.

## Data included in this repository

| Material | Where | Source | Terms |
|---|---|---|---|
| Reference architecture: 34 components, 41 relations, 212 baseline mitigations | `data/architecture.json`, `repro/inputs/architecture.json` | PASTA baseline threat-model replication package v1.0.3, DOI [10.5281/zenodo.23159723](https://doi.org/10.5281/zenodo.23159723). Authors: M. Erbas, A. W. Amro, S. Shaikh, L. Tsiopoulos, R. Vaarandi, G. Erceylan, V. Gkioulos, G. Kavallieratos | CC BY 4.0 (package data; package scripts MIT) |
| Baseline threat model: 1,319 rows derived from 1,453 retained risk instances | `repro/inputs/baseline/` | Same package (`data/02_risk/retained_risk_instances.csv`), grouped as described in `repro/inputs/baseline/README.md`; EMB3D threat names in the consequence column withheld (adaptation) | CC BY 4.0, adapted. Framework identifiers remain subject to MITRE's terms |
| MITRE ATT&CK Enterprise and ICS v20.0 (identifiers, names, tactics, deprecation) | `repro/inputs/kb/attack-*.json` | `mitre-attack/attack-stix-data`, tag v20.0 | MITRE ATT&CK Terms of Use. © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation (`repro/inputs/kb/LICENSE-ATTACK.txt`). ATT&CK® is a registered trademark of The MITRE Corporation |
| MITRE ATLAS 2026.09 (Maribly extracted identifiers, names and tactics and converted them to compact JSON) | `repro/inputs/kb/atlas-v2026.09.json` | `mitre-atlas/atlas-data`, tag v2026.09 | Apache License 2.0, Copyright 2021-2026 MITRE ([upstream notice](repro/inputs/kb/LICENSE-ATLAS.txt), [full licence](LICENSES/Apache-2.0.txt)) |
| MITRE EMB3D 2.0.1 (identifiers and SHA-256 hashes of normalised names only) | `repro/inputs/kb/emb3d-v2.0.1-ids.json` | `mitre/emb3d`, commit `0d7c25bb` | EMB3D Terms of Use (https://emb3d.mitre.org/subtabs/terms-of-use.html). EMB3D names and descriptions are not included in this file |
| Text from 12 public CTI items: CISA ICS advisories, the CISA KEV catalog, NVD/CVE records, an NGA navigational warning, arXiv abstracts | `repro/inputs/items/` | Recorded per item (`source.url`, `source.licence`) | U.S. Government works (17 U.S.C. § 105); CVE® record descriptions under the CVE Program Terms of Use; arXiv metadata (title, abstract) CC0 1.0 |
| World coastline (land polygons, 1:110m and 1:50m, simplified) | `src/components/story/worldLand.ts`, `src/components/story/worldLand50.ts` (built by `scripts/build-world-land.cjs`) | Natural Earth, naturalearthdata.com | Public domain |
| Past maritime cyber incidents, 2017–2025 (20 entries: date, place, approximate position, type, short summary, source link) | `src/lib/pastIncidents.ts` | Summaries written by the Maribly authors from the public news reports each entry links to; no text is copied from them | Part of Maribly (AGPL-3.0-or-later); the linked reports keep their publishers' copyright |

**EMB3D names.** The repository contains no EMB3D threat names (reproducibility dataset 1.2.0):

- the EMB3D knowledge-base file holds identifiers and name hashes;
- the baseline's EMB3D `consequence` values are replaced by `EMB3D threat name withheld`;
- EMB3D names in stored model output are replaced by their SHA-256.

`scripts/release/check-emb3d-names.ts` verifies this. Four EMB3D identifiers have names identical to redistributable words: two ATT&CK technique names and two generic CWE terms. Those words may appear outside EMB3D-attributed fields (`release/emb3d-allowlist.json`).

The CVE record excerpts retain the [CVE Program terms of use](https://www.cve.org/Legal/TermsOfUse). This product uses data from the NVD API but is not endorsed or certified by the NVD. The arXiv items contain [descriptive metadata](https://info.arxiv.org/help/api/tou.html), including short abstract excerpts. Article rights remain with their holders.

## Services the running application can use

The offline replay runs without these services. Live services have independent terms. Operators supply any required credentials in their own server environment. The distribution contains no live vessel feed or imported archive records.

| Service | Used for | Terms / what is kept |
|---|---|---|
| [Open Waters](https://openwaters.io/terms/) | Sampled vessel positions for the owner map | [AIS data credits](https://openwaters.io/ais/faq/license/). Use the free service within its non-commercial limits, identify the application and display provider credits. |
| [Fintraffic Digitraffic](https://www.digitraffic.fi/en/terms-of-service/) | Northern Baltic positions | Traffic Management Finland / Fintraffic, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Maribly filters, samples and rounds vessel positions for display. |
| [ADMIRAL](https://www.m-cert.fr/admiral/) | Optional historical archive import | © 2024 France Cyber Maritime, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). See [scope and changes](docs/historical-archives.md). MCAD is linked only. |
| aisstream.io (`AISSTREAM_API_KEY`) | Live AIS vessel positions on the incident map | aisstream.io terms of service. A short sample of positions is served to the map (cached for a few minutes); the sample may be cached on the server |
| ransomware.live (free v2 API, or PRO with `RANSOMWARELIVE_API_KEY`) | Ransomware groups' leak-site claims about maritime and logistics victims | ransomware.live terms (the free API is for non-commercial use). Victim, group, date and a short description, always labelled an unverified claim; leak-site links and screenshots are never stored |
| RansomLook | The same claims from a second, open tracker | CC BY 4.0, attributed on every item. Same fields and labelling as above |
| AlienVault OTX (`OTX_API_KEY`) | Community threat reports (pulses) that name a maritime subject | OTX terms. Pulse name, description excerpt, ATT&CK IDs, tags and reference links |
| Google Fonts | The interface fonts Instrument Sans and JetBrains Mono | SIL Open Font License 1.1 |

## Software dependencies

Dependencies are installed from npm and not included in the repository; they are pinned in `bun.lock`. See the individual package notices for their licences. The root AGPL licence covers Maribly code. The reference material and external services above keep their own terms.

## Trademarks and disclaimers

- ATT&CK® and CVE® are registered trademarks of The MITRE Corporation. ATLAS and EMB3D are MITRE projects.
- Maribly is not affiliated with or endorsed by MITRE, CISA, NIST, NGA, arXiv, aisstream.io, ransomware.live, RansomLook or AlienVault/LevelBlue.
- Screenshots in `docs/screenshots/` show cropped views of the deployed interface and built-in scenarios; sources and licences per image are in `docs/screenshots/README.md`.
