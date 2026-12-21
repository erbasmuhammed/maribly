# User guide

Roles: **owner** (everything, incl. Settings and Research), **editor** (can review and edit), **viewer** (read).
Access is invitation-only: the owner invites by email or creates a one-time link (Settings → Users & account).
Signing in with Google works when the provider is enabled and the Google address has an invitation.

## Read
The navigation rail lists Home, Overview, News and Ship, then the research pages; hover to expand it or pin it open.
- **Home** — Welcome page with live workspace counts, section tiles and the latest ship-related news.
- **Overview** — 3D ship preview (glow = intel in the last 7 days; click a component), four tiles, "Needs
  attention", the priorities chart and the latest relevant reports.
- **News** — Feedly-style reader. The left panel lists views (All news, Today, Saved, Research papers) and the ship's three architecture layers as cards; each opens into subsystems and components
  (quiet components are hidden until you ask for them, and a finder searches all 34). Cards show the source,
  publisher image, a short summary and tags taken only from the stored analysis: content type (observed attack,
  vulnerability, advisory, hypothetical, research paper), attack type (up to two, e.g. GNSS jamming, AIS spoofing,
  ransomware, phishing / credentials), *Known exploited* (CISA KEV), the first CVE of a vulnerability item,
  *New to model*, a named threat actor or malware, and the ship parts with security evidence (parts that are only
  mentioned are listed on the item page). Long lists load 30 cards at a time as you scroll. *Filters* narrow by status, time, live/backfill,
  relevance basis, MITRE framework and content type. Search supports phrases ("GNSS spoofing"), concept
  expansion and exclusions; save a search as an AI feed, collect items in boards, set alerts.
  New items are checked and analysed by one shared run every 3 hours for everyone. The owner also has *Refresh* (checks
  the next sources, triages new items and analyses a few) and the backlog banners; other members see "Updates every 3 hours".
- **News item** — What happened (AI or publisher summary; title-only sources say so), related parts of the ship
  with the quote that justifies each and whether it is security evidence or a mere mention, techniques (stated in
  the article vs inferred by AI) with the baseline comparison, CVEs with NVD/KEV links, dependency context, the
  stored text with evidence highlighted, and the 3D ship. "Correct a mapping" records reviews.
  **Attack path** lays the article's own techniques out in MITRE ATT&CK phase order (initial access → … → impact),
  each with the ship parts it touches and its quote, then the parts that depend on them (dashed, not reported) and
  the defences your threat model already lists for each phase and for the entry point. **Play on ship** replays the
  phases on the 3D ship step by step: arrows grow from an entry marker into the first phase's parts, then from
  each phase into the next (parts of one phase are hit together), and finally, in amber, into the parts that could
  be reached next; the camera follows the arrows (drag to look around; it picks up again on the next step). Items that only describe a possible attack say so.
  Attack items also get **What could happen on an autonomous ship**: a fixed-rule hypothetical scenario
  (clearly labelled, not a finding), selected from 25 templates covering navigation, sensors, communications,
  control, AI, data and system compromise. When several families match, choose **Attack scenario**. Play/pause,
  restart, drag the time slider or click a timeline step; inspect readouts, assumptions and countermeasures.
  Playback does not call AI. Only the owner can request optional article-specific AI narration.
  See the [scenario guide](scenarios.md); scenarios stay out of statistics, gaps, evaluation and exports.
- **Incidents** — Attacks that actually happened, one entry per event (reports of the same story are grouped). Two
  kinds: attacks on a ship's systems, and incidents at maritime organisations on shore (*Shore & company*: shipping
  companies, ports, terminals, shipyards). Ransomware groups' own claims are listed apart, as unverified.
- **This week at sea** — The week's items that matter most for a ship, ranked by fixed rules (*look now*: known
  exploited flaws or attacks that happened on a linked ship part; *keep an eye on*), at most two per ship system,
  each with what it means for a ship and its scenario. Nothing on this page is written by AI. Print or copy a link.
- **Incident map** — A radar-style chart of where the news reports incidents: an item is placed in a sea area or
  port only when its text names it. Zoom and drag to inspect reports. The owner can turn on **AIS vessels**.
  The world view samples up to 3,000 recent positions from Open Waters AIS (five minutes at refresh).
  The northern Baltic option uses Fintraffic (15 minutes). The visible layer checks for updates once
  a minute. Read the source, timestamp and coverage indicator before interpreting the sample.
  The service briefly caches rounded positions without vessel identifiers. An incident marker marks
  a reported area. A vessel nearby may have no connection to the report. *Past incidents 2017–2025* adds 20 well-documented cases, each with its public source.
- **Ship** — Full 3D architecture (Layers 1-3) at sea. Colour by recent intel or baseline risk, replay one item as
  an attack path (arrows grow from the entry marker, or along movement the article states, and the camera follows),
  live intel, labels, docked layers, fullscreen, PNG export, or switch to the layered graph. Day and night follow
  your local clock. Options → *Holographic decks* shows Layers 2 and 3 as translucent copies of the hull instead
  of flat decks (remembered per browser).

## Research
- **Model comparison → New attack paths** — Direct technique × component findings compared with the reference threat model (baseline):
  *All / New threat / New for this part / Expected (similar)*; a fourth label, *Already expected*, means your threat model already lists the technique for that part. The AI proposes them and nothing has to be reviewed;
  confirm, dismiss or mark a finding *not sure* when you want to (confirmed = both technique and component
  confirmed). Filters for low confidence, hiding checked findings, per finding / per gap and navigational warnings. CSV export.
- **Priorities** — Components by recent activity vs architectural impact. Only direct mappings backed by security
  evidence count; items that merely name a component show as "Not counted" in Why?.
- **Coverage** — ATT&CK-style matrix per framework (ATT&CK ICS, Enterprise, ATLAS, EMB3D) with counts on the
  tabs. Shows techniques seen in the news by default; widen to the threat model or all techniques.
- **Evaluation** (owner) — Gold labels come only from you. Precision/recall/F1 for triage, components and
  techniques vs a keyword-only baseline, each with n; blind labelling mode; CSV export.
- **Knowledge base** (owner) — Synced MITRE frameworks, versions, equivalences and concepts.

## Settings (owner)
- **Sources** — Enable/disable sources by group (government/CERT, maritime, GNSS, ICS/OT incl. Siemens
  security notices, general, AI/ML, vulnerabilities, ransomware claims, academic papers: arXiv preprints
  and OpenAlex, Semantic Scholar and Crossref queries); deleting suggests disabling instead. Status shows *ok*,
  *failing* (an error we can act on), *blocked by publisher* (HTTP 403 or no answer twice in a row; add those
  reports manually), *retired* (the publisher no longer offers a feed), *temporary problem, retrying* (counts as
  failing only after 48 hours) or *publisher maintenance* (the publisher says it is down; retried on every run).
  Only *failing* counts in the header pill. News sources pass a maritime + cyber keyword filter before the AI
  triage; *Filter earlier news* applies it once to items collected before (no AI, nothing deleted). Threat-intelligence
  sources: ransomware.live and RansomLook claims (maritime victims only, always unverified) and AlienVault OTX pulses.
- **Pipeline** — App version, commit, pinned models, prompt hashes, the triage/extraction model chains and a
  *Test models* button; triage and pre-filter audits.
- **Data** — Import/export architecture JSON (schema 1.0) and baseline CSV.
- **Export** — CSV/JSON exports (`maribly-<name>-<date>.<ext>`).
- **Users & account** — Invitations (email or one-time link), roles, set-password links, your own password.

The account menu (top right) switches language (English, Türkçe, Eesti), light/dark theme and signs out. Ctrl/⌘ K opens search and commands.
