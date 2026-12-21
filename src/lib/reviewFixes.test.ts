import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { isWebUrl } from "./feed";
import { toggleHidden } from "./hiddenEntities";

describe("feed links", () => {
  it("stores only absolute web links", () => {
    expect(isWebUrl("https://www.cisa.gov/a")).toBe(true);
    expect(isWebUrl("http://example.org/b")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,<b>x</b>")).toBe(false);
    expect(isWebUrl("/relative/path")).toBe(false);
  });
});

describe("hidden actor names", () => {
  it("hides and shows a name without duplicates", () => {
    expect(toggleHidden([], "actor:kpler and airbus", true)).toEqual(["actor:kpler and airbus"]);
    expect(toggleHidden(["actor:a"], "actor:a", true)).toEqual(["actor:a"]);
    expect(toggleHidden(["actor:a", "actor:b"], "actor:a", false)).toEqual(["actor:b"]);
  });
});
