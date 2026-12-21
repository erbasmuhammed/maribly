# Hypothetical scenario guide

A news item has two different explanations: **Attack path** presents the stored, validated techniques
and evidence, while **What could happen on an autonomous ship** illustrates a possible consequence on
the reference vessel. The second panel is always labelled hypothetical.

## Try a replay

1. Open an already analysed news item with ship-related security evidence.
2. Find **What could happen on an autonomous ship**. If several families match, select **Attack scenario**.
3. Choose **Play the scenario**, or click a timeline step to inspect that moment without playing.
4. Use **Play / Pause**, **Restart**, or the **Scenario time** slider. **Sea view** and **System view** share the same clock. Read the current stage and the changing instrument or vessel alongside the family-specific readouts.
5. Read **What would have stopped it** and the assumptions below the timeline before interpreting the outcome.

The complete illustrative timeline plays in about 45 seconds. Reduced-motion preferences prevent
automatic playback; the slider and timeline remain usable. WebGL is required for the 3D scene,
but the SVG system view and text timeline remain available without it.

## What the pictures show

The replay uses a fixed sea world with moving vessels, wake effects, coastal scenery and background
traffic. Objects and labels depend on the selected family: a spoofed GNSS position is separated from
the real ship, an AIS ghost is separated from real traffic, and control, availability, AI or data
scenarios use a separate readable instrument diagram. Floating oversized laptops, racks and documents are
not part of the sea scale. The 3D architecture beside the article highlights
the stored component mappings independently of the hypothetical replay.

![AIS replay in system view showing the displaced report at 03:06](screenshots/scenario-ais.png)

![Propulsion tampering in sea view with the illustrated speed at 05:54](screenshots/scenario-propulsion.png)

## How a scenario is selected

The catalogue contains 39 templates; the [README family table](../README.md#hypothetical-attack-scenarios)
lists them. Selection reads stored text, mapped components, and validated technique/CVE evidence.

- GNSS, AIS and radar families can be selected from explicit matching text.
- Other families also require one of their ship parts in the stored mapping.
- Attack wording must occur in stored article text or verified quotes for a specific family. A catalogue-valid technique name alone cannot select poisoning or exfiltration on a merely mentioned component.
- Verified mapped techniques/CVEs and security-evidence components have component-focused fallbacks. Loss of control and unauthorized messages have distinct bounded templates; control loss is not treated as service denial.
- Multiple matching families are selectable. Switching family resets its replay and keeps narration separate.

The panel explains why the selected template matches. A generic mapped-system scenario is a fallback,
not proof that every attack has the same mechanism or that the article reports the displayed outcome.

## Explore the full library

Open **Scenario library** (`/scenarios`) from the Research navigation or Home. All 39 families can be
selected without creating a news item, running an AI analysis or saving narration. Filter to **AI / ATLAS
scenarios** (11 families) or **Layer 3 decision inputs** (5 families). In news, only the matching subset
appears; the library's selection is explicitly an educational example with no news evidence attached.

The new AI families distinguish model theft, training-data privacy inference, AI service exhaustion,
retrieval poisoning, durable agent context, tool authorization and autonomous replication. Replication
does not establish poisoning or exfiltration. Privacy inference does not claim the entire dataset escaped.
AI service exhaustion shows a missed inference deadline rather than a fabricated vessel slowdown.

Layer 3 examples separately target fusion, navigation planning, situational awareness, collision-avoidance
logic and time alignment. They can lose assurance while the sensors and vessel track remain normal.
An unsafe proposed route or manoeuvre is not automatically executed. Radio-message abuse does not
imply compromised receiving equipment. Each family has its own assurance readout, stages and checks.

These are mechanism-level templates, **not one template per MITRE technique ID**. Reconnaissance,
discovery and techniques without a supported specific mechanism may still receive a bounded generic
component example. The library does not claim complete coverage of all possible attacks.

ATLAS terminology was checked against the official [2026.09 dataset](https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/dist/v6/ATLAS-2026.09.yaml),
including Exfiltration via AI Inference API (AML.T0024), Cost Harvesting (AML.T0034), RAG Poisoning
(AML.T0070), AI Agent Context Poisoning (AML.T0080) and tool invocation. The maritime consequences
are our explicit training assumptions, not additional MITRE or article findings. Technique IDs are not
hard-coded into an article's findings by this catalogue.

## Fixed replay and optional AI narration

Templates define the timing, assumptions, mitigations and family-specific motion model. Playback is
local and makes no AI request. **Tie it to this article with AI** is an optional owner-only action:
it writes narration for the selected family without changing the fixed simulation.

Stored narration is associated with both item and scenario kind after
[`20261013000000_item_scenarios_per_kind.sql`](../db/migrations/20261013000000_item_scenarios_per_kind.sql).
Installations that have not applied that migration retain the writer's compatibility fallback;
narration from another family is never reused for the selected one.

## Reading the outcome correctly

Times, distances, speeds and percentages are illustrative values, not measurements extracted from the
article or results of a validated vessel-dynamics model. Ships are enlarged for readability.
The illustrated attack reaches its stated outcome and independent validation does not reject it.
Local safety control remains available where explicitly assumed by a timeline (for example controlled
degradation). A real collision, grounding or other consequence also depends on conditions outside the replay.

Hypothetical scenarios do not contribute to findings, statistics, gaps, evaluation, snapshots or exports.
The reference ship is a generalized architecture, not a live vessel or a digital twin.

## Distinct experiences and physical consequences

All 39 families have an explicitly reviewed source, trust boundary, direct consequence, visual cue and
phase schedule in `scenarioExperience.ts`. Twenty-two instrument motifs distinguish live perception,
training poisoning, a dormant model trigger, query-based extraction, privacy inference, durable memory,
tool authorization, execution replicas, alarm presentation, time alignment, propulsion feedback and more.
The full [review matrix](scenario-review-matrix.md) records every family.

For 24 families **If further safeguards fail** selects an optional additional-failure branch. Its
assumptions remain visible above the replay. This can show collision, grounding, unsafe close encounter
or a controlled mission pause. Choosing **Direct effect** returns to the bounded original mechanism.
Families without a supported further consequence have no such selector. Library examples remain
independent of news, saved findings and AI narration.

These branches do not share one universal vessel turn: a missed ML target continues head-on without
avoidance, AIS deception makes a false avoidance turn, altered avoidance policy acts later, lost thrust
slows the ship while current sets it sideways, and lost authority holds the old heading while the safe
channel turns away. Grounding places a marked shoal at the actual end of that branch's track. Collision
and grounding contact occur at 90% of the branch timeline; the remaining time shows a stationary
aftermath with contact spray and a caption. A close encounter remains separated, and a controlled stop
has a finite braking distance. Numeric values are illustrative; these are not validated dynamics.

The original GNSS worst-case collision remains a direct training timeline with its stated cross-check
failures. Confidentiality-only examples never acquire a collision by selecting an unsupported branch.

## Implementation references

| Responsibility | Source |
|---|---|
| Fixed template catalogue | [scenarioCatalog.ts](../src/lib/scenarioCatalog.ts) |
| Selection, steps and replay state | [scenario.ts](../src/lib/scenario.ts) |
| Per-family visual narrative and further-failure assumptions | [scenarioExperience.ts](../src/lib/scenarioExperience.ts) |
| SVG bridge/system instruments | [ScenarioInstrument.tsx](../src/components/feed/ScenarioInstrument.tsx) |
| Playback controls and narration display | [ScenarioPanel.tsx](../src/components/feed/ScenarioPanel.tsx) |
| Family-specific 3D objects and motion | [ScenarioScene.tsx](../src/components/ship/ScenarioScene.tsx) |
| Fixed sea world and replay-clock traffic | [ScenarioSea.tsx](../src/components/ship/ScenarioSea.tsx) |
| Server-side AI narration | [scenario.functions.ts](../src/lib/scenario.functions.ts) |
