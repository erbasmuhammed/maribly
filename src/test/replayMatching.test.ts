import { describe, expect, it } from "vitest";
import { replay, type MatchingMode } from "@/lib/replay";
import { loadDataset } from "@/lib/replayFiles";

const cases: [MatchingMode, number, number, number, number, number, number][] = [
  ["identifiers", 0, 0,  0, 3, 10, 9],
  ["names",       0, 37, 1, 4,  8, 8],
  ["curated",     1, 0,  1, 3,  9, 8],
  ["full",        1, 37, 2, 4,  7, 7],
];

describe("Cross-catalog sensitivity with fixed inputs", () => {
  const { inputs } = loadDataset("repro");
  it.each(cases)("%s preserves the same 16 assignments", (mode, curated, names, similar, part, novel, count) => {
    const result = replay(inputs, mode);
    const key = (v: typeof result.findings.qualified[number]) => [v.item, v.component_id, v.framework, v.technique];
    expect(result.findings.qualified.map(key)).toEqual(replay(inputs).findings.qualified.map(key));
    expect(result.inputs.equivalences).toEqual({ curated, same_name: names });
    expect(result.findings.label_counts_qualified).toEqual({
      ALREADY_MODELLED: 3, COVERED_BY_EQUIVALENT: similar, NEW_FOR_COMPONENT: part, NEW_TO_MODEL: novel,
    });
    expect(result.gaps.summary.total).toBe(count);
    const row = (id: string) => result.findings.qualified.find(v => v.technique === id);
    expect(row("T1190")?.covered_by).toBe(curated ? "T0866" : null);
    expect(row("T1210")?.covered_by).toBe(names ? "T0866" : null);
    expect(row("T1068")?.novelty).toBe(names ? "NEW_FOR_COMPONENT" : "NEW_TO_MODEL");
    expect(row("T1068")?.gap_status).toBe("candidate");
  });
});
