import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "./editor-middleware";

// One revocable, read-only grant. Never create an auth account or mint a Supabase session.
export const manageReview = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .validator((action) => z.enum(["issue", "revoke"]).parse(action))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { issueReview, reviewKey } = await import("./reviewer.server");
    const next = data === "issue" ? issueReview() : null;
    const { error } = await supabaseAdmin.from("app_meta").upsert({
      key: reviewKey,
      value: next
        ? { ...next.value, issuer: context.userId, scope: "live-reader" }
        : { revoked: true },
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Unable to update review access");
    return next ? { token: next.token, expires: next.value.expires } : null;
  });

export const openReview = createServerFn({ method: "POST" })
  .validator((key) =>
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(key),
  )
  .handler(async ({ data }) => {
    const { reviewBucket } = await import("./reviewer.server");
    return Boolean(await reviewBucket(data));
  });
