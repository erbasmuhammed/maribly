# Maribly screenshots

These images were captured on 19 December 2026 in the deployed English interface of Maribly 1.1.0, build `dd28f10`. The current dashboard, map and news counts depend on the date and workspace. For repeatable results use the [frozen dataset](../../repro/README.md).

The crops omit personal details, account controls, publisher photographs, configuration values and private notes. The clips show the application as rendered. The scenario views use the built-in training data.

| File | View | Content and attribution |
|---|---|---|
| `dashboard.jpg` | Overview | Maribly vessel and weekly activity display |
| `feed.jpg` | News, Research papers, Title only | Bibliographic titles and source labels shown by the reader |
| `news-item.jpg` | News, Overview | [CISA ICSA-26-265-01](https://www.cisa.gov/news-events/ics-advisories/icsa-26-265-01), with Maribly's summary and ship view |
| `new-attack-paths.jpg` | Threat model gaps, New for this part | CISA's Guangzhou Juan IoT Technology EseeCloud advisory, the infrared camera and ATT&CK ICS T0846 |
| `ship.jpg` | Ship, full screen | ICSA-26-265-01 at dependency depth one. The dashed lines indicate possible effects inferred from the architecture. |
| `incident-map.jpg` | Incident map, night view, 90 days | Natural Earth coastline (public domain), current area counts and historical incident markers. The live vessel layer is off. |
| `pipeline.jpg` | Settings, Pipeline | Navigation and preferences above the read-only configuration panel |
| `scenario-ais.png` | AIS spoofing / replay, system view | At 03:06 the reported track is displaced from the real target. |
| `scenario-propulsion.png` | Propulsion tampering, sea view | At 05:54 the vessel's speed falls. |

Maribly renders the vessel and training scenes. See [NOTICE.md](../../NOTICE.md) for the architecture and ATT&CK attribution. The CISA advisories are US government publications. The figures illustrate the interface and do not establish that a specific vessel was affected.

## Capturing a separate local demo

The [demo stack](../../scripts/dev/demo-stack/) provides another way to illustrate the software with the 12 frozen items, local services and a demo account. Its coverage and totals differ from the deployed site. Use a separate output directory and review each image before replacing a documentation file.

- **`start.sh`** starts the services:
  - a throw-away PostgreSQL 16 with all migrations;
  - Supabase Auth v2.169.0;
  - PostgREST v12.2.3;
  - a small local gateway.

  Keys are generated at start-up and never stored in the repository.
- **`seed-demo.ts`** loads only openly licensed data:
  - the architecture, curated equivalences and source list (`scripts/seed.ts --demo --skip-kb`);
  - the redistributable baseline (dataset 1.2.0);
  - the pinned knowledge bases (EMB3D identifiers only);
  - the 12 frozen items of the reproducibility dataset, with their stored model output validated by the replay functions;
  - a demo owner account named "Analyst" with a random password.

  It adds no relevance scores, summaries or reviews, and marks the items' cover images as checked so the application never fetches a publisher's image for them.
- **`capture-screenshots.mjs`** signs in, looks up the advisory's ids itself and captures the pages with Chromium. With `--figures <dir>` it also captures the three manuscript figure images (news reader, ship replay, evidence and baseline comparison for the same advisory) at 2× scale, without the navigation rail. Commands:

```sh
POSTGREST_BIN=… GOTRUE_BIN=… scripts/dev/demo-stack/start.sh /tmp/maribly-demo
set -a; . /tmp/maribly-demo/demo.env; set +a
bun scripts/dev/demo-stack/seed-demo.ts
bunx vite dev --host 127.0.0.1 --port 8080 &
node scripts/dev/demo-stack/capture-screenshots.mjs --out <dir> [--figures <dir>]
scripts/dev/demo-stack/stop.sh /tmp/maribly-demo
```
