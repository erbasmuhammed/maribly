import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "./index";
import { ET } from "./et";
import { TR } from "./tr";

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : []; });
}

describe("interface translations", () => {
  it("Turkish and Estonian cover the same keys with the same placeholders", () => {
    expect(Object.keys(ET).sort()).toEqual(Object.keys(TR).sort());
    for (const [k, v] of Object.entries(TR)) { expect(vars(v), k).toEqual(vars(k)); expect(vars(ET[k]!), k).toEqual(vars(k)); }
  });
  it("every literal t(\"…\") / tr(\"…\") in the code has a Turkish and an Estonian entry", () => {
    const missing: string[] = [];
    for (const f of files("src").filter((p) => !p.replaceAll("\\", "/").includes("lib/i18n"))) {
      const src = readFileSync(f, "utf8");
      if (!/useT|useI18n/.test(src)) continue;
      for (const m of src.matchAll(/\b(?:t|tr)\(\s*("(?:[^"\\]|\\.)*")/g)) {
        const key = JSON.parse(m[1]!) as string;
        if (!(key in TR) || !(key in ET)) missing.push(`${f}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it("falls back to English and fills placeholders", () => {
    expect(translate("tr", "Not in the dictionary")).toBe("Not in the dictionary");
    expect(translate("tr", "{n} min ago", { n: 5 })).toBe("5 dk önce");
    expect(translate("et", "Layer {n}", { n: 2 })).toBe("Kiht 2");
    expect(translate("en", "Layer {n}", { n: 2 })).toBe("Layer 2");
  });
});
