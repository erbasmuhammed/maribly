import { describe, expect, it } from "vitest";
import { ET } from "./et";
import { TR } from "./tr";
import { GLOSSARY } from "../glossary";
import { SEA_AREAS } from "../gnssMap";
import { URGENCY_HINT, URGENCY_LABEL } from "../shipImpact";
import { SCENARIOS } from "../scenario";
import { TOUR_STEPS } from "@/components/WorkspaceHelp";
import { EVENT_LABEL } from "../incidentMap";

// Keys passed to t() through variables are not caught by the literal-string check in i18n.test.ts. (Scenario
// headlines, outcomes and mitigations are still English in every language, as in the scenario panel.)
describe("ship-story translations", () => {
  it("covers glossary explanations, sea areas, urgency labels, scenario names and the tour", () => {
    const keys = [
      ...Object.values(GLOSSARY), ...SEA_AREAS.map((a) => a.name),
      ...Object.values(URGENCY_LABEL), ...Object.values(URGENCY_HINT),
      ...Object.values(SCENARIOS).map((s) => s.label),
      ...TOUR_STEPS.flat(), ...Object.values(EVENT_LABEL),
    ];
    expect(keys.filter((k) => !(k in TR) || !(k in ET))).toEqual([]);
  });
});
