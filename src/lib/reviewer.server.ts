import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const reviewKey = "softwarex_live_reader_v2";
const lifetime = 90 * 86400000;
const digest = (token: string) => createHash("sha256").update(token).digest();
const grant = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  expires: z.number().int().positive(),
});

export function issueReview(now = Date.now()) {
  const token = randomBytes(32).toString("hex");
  return { token, value: { hash: digest(token).toString("hex"), expires: now + lifetime } };
}
export function checkReview(token: string, stored: unknown, now = Date.now()) {
  const parsed = grant.safeParse(stored);
  if (!/^[a-f0-9]{64}$/.test(token) || !parsed.success) return false;
  const { hash, expires } = parsed.data;
  return (
    expires > now &&
    expires <= now + lifetime &&
    timingSafeEqual(digest(token), Buffer.from(hash, "hex"))
  );
}

/** Only the issuing owner's rate-limit bucket is shared, never an identity or session. */
export async function reviewBucket(token: string): Promise<string | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data, error } = await db
    .from("app_meta")
    .select("value")
    .eq("key", reviewKey)
    .maybeSingle();
  if (error || !checkReview(token, data?.value)) return null;
  const record = grant
    .extend({ issuer: z.string().uuid(), scope: z.literal("live-reader") })
    .safeParse(data?.value);
  if (!record.success) return null;
  const { issuer } = record.data;
  const role = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", issuer)
    .eq("role", "owner")
    .maybeSingle();
  return !role.error && role.data?.role === "owner" ? issuer : null;
}
