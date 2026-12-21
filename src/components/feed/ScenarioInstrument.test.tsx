import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScenarioInstrument } from "./ScenarioInstrument";
import { SCENARIO_KINDS, scenarioDefinition } from "@/lib/scenario";

describe("instrument views for every family", () => {
  it.each(SCENARIO_KINDS)("%s communicates a changing mechanism without a 3D context", (kind) => {
    const first = renderToStaticMarkup(<ScenarioInstrument kind={kind} time={0} branch="direct" />);
    const last = renderToStaticMarkup(<ScenarioInstrument kind={kind} time={scenarioDefinition(kind).duration} branch="direct" />);
    expect(first).toContain('role="img"');
    expect(last).not.toContain("NaN");
    expect(last).not.toBe(first);
    expect(last).toContain('data-testid="scenario-instrument"');
  });
});
