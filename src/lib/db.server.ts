import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Privileged pipeline client. Only reachable from server functions that already verified an
 * editor session, or from the cron route after its secret-token check.
 */
export function serverDb() {
  return supabaseAdmin;
}
