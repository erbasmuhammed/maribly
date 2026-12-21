// Two-step sign-in (TOTP authenticator apps) on top of Supabase Auth MFA. A user who has a verified factor must
// reach assurance level aal2 before the app opens; users without one are unaffected. The check reads the local
// session, so it costs no network round trip. The server enforces the same rule (auth middleware and, once the
// owner runs db/migrations/20261018000000_mfa_enforcement.sql, row-level security).
import { supabase } from "@/integrations/supabase/client";

/** True when this session still has to enter an authenticator code. */
export async function needsSecondStep(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

/** The user's verified authenticator, if any. */
export async function verifiedTotp() {
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp.find((f) => f.status === "verified") ?? null;
}

/** Codes are six digits; spaces and dashes that apps show for readability are ignored. */
export const cleanCode = (s: string) => s.replace(/[\s-]/g, "");
