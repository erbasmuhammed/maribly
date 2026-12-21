import { describe, expect, it } from "vitest";
import { binaryPrf, setPrf, baselineComponents, evaluateGold, type EvaluationItem } from "./evaluation";
import { evaluationPages } from "./evaluationPaging";
describe("evaluation", () => {
  it("binary", () => { const r = binaryPrf([[true, true], [true, false], [false, true], [false, false]]); expect(r.precision).toBe(0.5); expect(r.recall).toBe(0.5); expect(r.n).toBe(4); });
  it("sets", () => { const r = setPrf([[["1.3.4", "1.3.2"], ["1.3.4"]]]); expect(r.precision).toBe(1); expect(r.recall).toBe(0.5); });
  it("empty is null", () => { expect(binaryPrf([]).f1).toBeNull(); });
  it("reports zero F1 when a relevant item is missed or a negative is falsely accepted", () => {
    expect(binaryPrf([[true, false]]).f1).toBe(0);
    expect(binaryPrf([[false, true]]).f1).toBe(0);
    expect(binaryPrf([[true, false], [false, true]]).f1).toBe(0);
  });
  it("retains false negatives from rejected inputs in end-to-end mapping", () => {
    const items: EvaluationItem[] = [
      { id: "accepted", title: "AIS T0830", summary: "", content: null, status: "done", triage_model: "model", triage_criterion: "maritime", report_id: "report" },
      { id: "rejected", title: "AIS T0830", summary: "", content: null, status: "prefilter_rejected", triage_model: "strict-prefilter", triage_criterion: null, report_id: null },
    ];
    const labels = items.map((i) => ({ item_id: i.id, relevant: true, components: ["1.3.2"], techniques: ["T0830"] }));
    const result = evaluateGold(items, [{ report_id: "report", validated: { direct_components: [{ component_id: "1.3.2", confidence: 0.6 }], ttps: [{ id: "T0830" }] } }], labels, [{ id: "1.3.2", name: "Automatic Identification System", short_name: "AIS" }], []);
    expect(result.rows.find((r) => r.task === "Component mapping (end-to-end)")?.pipeline).toMatchObject({ n: 2, tp: 1, fn: 1, recall: 0.5 });
    expect(result.rows.find((r) => r.task === "Component mapping (end-to-end)")?.baseline).toMatchObject({ n: 2, tp: 2, recall: 1 });
    expect(result.rows.find((r) => r.task === "Technique extraction (analysed only)")?.pipeline).toMatchObject({ n: 1, recall: 1 });
  });
  it("distinguishes failed triage from an extraction failing after positive triage", () => {
    const base: EvaluationItem = { id: "no-verdict", title: "", summary: "", content: null, status: "failed", triage_model: "model", triage_criterion: null, report_id: null };
    const items = [base, { ...base, id: "extract-error", triage_criterion: "technology" }];
    const result = evaluateGold(items, [], items.map((i) => ({ item_id: i.id, relevant: true, components: [], techniques: [] })), [], []);
    expect(result.abstentions).toBe(1);
    expect(result.rows[0]?.pipeline).toMatchObject({ n: 1, tp: 1, fn: 0 });
    expect(result.rows[1]?.pipeline).toMatchObject({ n: 2, tp: 1, fn: 1 });
  });
  it("counts unavailable labelled inputs instead of silently hiding them", () => {
    expect(evaluateGold([], [], [{ item_id: "gone", relevant: true, components: [], techniques: [] }], [], [])).toMatchObject({ matched: 0, missingItems: 1 });
  });
  it("loads beyond one page and propagates errors from later pages", async () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(await evaluationPages(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }), 2)).toEqual(rows);
    await expect(evaluationPages(async (from) => from ? ({ data: null, error: { message: "second page denied" } }) : ({ data: rows.slice(0, 2), error: null }), 2)).rejects.toThrow("second page denied");
  });
  it("baseline comps", () => { expect(baselineComponents("AIS spoofing seen", [{ id: "1.3.2", name: "Automatic Identification System", short_name: "AIS" }])).toEqual(["1.3.2"]); });
});
