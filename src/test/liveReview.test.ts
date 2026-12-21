import { afterEach, expect, it, vi } from "vitest";
import { reviewBucket, issueReview, reviewKey } from "@/lib/reviewer.server";
import { reviewerKey } from "@/lib/reviewSession";

const db = vi.hoisted(() => ({ row: null as unknown, owner: true }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      async maybeSingle() {
        return {
          error: null,
          data: table === "app_meta" ? { value: db.row } : db.owner ? { role: "owner" } : null,
        };
      },
    }),
  },
}));
afterEach(() => {
  sessionStorage.clear();
  db.row = null;
  db.owner = true;
});
it("checks live scope and issuer role on each request and never upgrades prior demo grants", async () => {
  const link = issueReview();
  const issuer = "d3804226-8436-45f1-acd3-c68782789943";
  expect(reviewKey).not.toEqual("softwarex_sample_access_v1");
  db.row = link.value;
  expect(await reviewBucket(link.token)).toBeNull();
  db.row = { ...link.value, issuer, scope: "live-reader" };
  expect(await reviewBucket(link.token)).toBe(issuer);
  expect(await reviewBucket(issueReview().token)).toBeNull();
  db.owner = false;
  expect(await reviewBucket(link.token)).toBeNull();
  db.owner = true;
  db.row = { revoked: true };
  expect(await reviewBucket(link.token)).toBeNull();
});
it("ignores persistent credentials and malformed tab keys", () => {
  const key = "maribly:live-review-v2";
  sessionStorage.setItem(key, "invalid");
  expect(reviewerKey()).toBeNull();
  sessionStorage.setItem(key, "e".repeat(64));
  expect(reviewerKey()).toBe("e".repeat(64));
});
