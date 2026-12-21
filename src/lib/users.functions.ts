import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireOwner } from "./editor-middleware";

export const myRole = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    const roles = (data ?? []).map((r) => r.role);
    return { role: roles.includes("owner") ? "owner" : "viewer" };
  });

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireOwner])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
    const { data: roles } = await supabaseAdmin.from("user_roles").select("user_id,role");
    const { data: invites } = await supabaseAdmin.from("user_invites").select("email,role,invited_at,expires_at,revoked_at,accepted_user_id");
    return {
      users: (list?.users ?? []).map((u) => ({
        id: u.id, email: u.email ?? "", last_sign_in_at: u.last_sign_in_at ?? null,
        role: roles?.find((r) => r.user_id === u.id)?.role ?? "viewer",
        mfa: (u.factors ?? []).some((f) => f.status === "verified"),
      })),
      invites: invites ?? [],
    };
  });

export const inviteUser = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ email: z.string().trim().email().max(255), role: z.enum(["editor", "viewer"]), redirectTo: z.string().url().max(500) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const saved = await supabaseAdmin.from("user_invites").upsert({ email: data.email.toLowerCase(), role: data.role, invited_at: now.toISOString(), expires_at: new Date(now.getTime() + 7 * 86400e3).toISOString(), revoked_at: null, accepted_user_id: null });
    if (saved.error) throw new Error(saved.error.message);
    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, { redirectTo: data.redirectTo });
    if (error) {
      await supabaseAdmin.from("user_invites").delete().eq("email", data.email.toLowerCase());
      throw new Error(error.message);
    }
    return { ok: true };
  });

/** A one-time sign-in link the owner can pass on directly (WhatsApp, chat) instead of email, which the free
 * mailer caps at a few messages an hour. New addresses get an invitation link (the invitation row is written first,
 * so the auth trigger accepts the account); existing accounts get a set-a-new-password link. Nothing is emailed. */
export const accessLink = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ email: z.string().trim().email().max(255), role: z.enum(["editor", "viewer"]).optional(), redirectTo: z.string().url().max(500) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.email.toLowerCase();
    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
    const existing = (list?.users ?? []).find((u) => (u.email ?? "").toLowerCase() === email);
    if (existing) {
      const { data: l, error } = await supabaseAdmin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: data.redirectTo } });
      if (error || !l?.properties?.action_link) throw new Error(error?.message ?? "Could not create the link");
      return { link: l.properties.action_link, kind: "password" as const };
    }
    if (!data.role) throw new Error("Choose a role for the new user.");
    const now = new Date();
    const saved = await supabaseAdmin.from("user_invites").upsert({ email, role: data.role, invited_at: now.toISOString(), expires_at: new Date(now.getTime() + 7 * 86400e3).toISOString(), revoked_at: null, accepted_user_id: null });
    if (saved.error) throw new Error(saved.error.message);
    const { data: l, error } = await supabaseAdmin.auth.admin.generateLink({ type: "invite", email, options: { redirectTo: data.redirectTo } });
    if (error || !l?.properties?.action_link) {
      await supabaseAdmin.from("user_invites").delete().eq("email", email);
      throw new Error(error?.message ?? "Could not create the link");
    }
    return { link: l.properties.action_link, kind: "invite" as const };
  });

export const removeUser = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.userId === context.userId) throw new Error("You cannot remove yourself.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const revokeInvite = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ email: z.string().email() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invite, error } = await supabaseAdmin.from("user_invites").update({ revoked_at: new Date().toISOString() }).eq("email", data.email.toLowerCase()).select("accepted_user_id").single();
    if (error) throw new Error(error.message);
    if (invite.accepted_user_id) {
      const { data: user } = await supabaseAdmin.auth.admin.getUserById(invite.accepted_user_id);
      if (user.user && !user.user.last_sign_in_at) {
        const removed = await supabaseAdmin.auth.admin.deleteUser(invite.accepted_user_id);
        if (removed.error) throw new Error(removed.error.message);
      }
    }
    return { ok: true };
  });

/** Owner removes another member's authenticator app (lost phone), so they can sign in with their password and set it up again. */
export const resetUserMfa = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.userId === context.userId) throw new Error("Remove your own authenticator from your account settings, or from the Supabase dashboard if you are locked out.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: list, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId: data.userId });
    if (error) throw new Error(error.message);
    for (const f of list?.factors ?? []) {
      const { error: e } = await supabaseAdmin.auth.admin.mfa.deleteFactor({ id: f.id, userId: data.userId });
      if (e) throw new Error(e.message);
    }
    return { removed: list?.factors.length ?? 0 };
  });
