import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** Always check enrolled factors for private reads and privileged actions. */
export const verifiedSession = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { verifySupabaseRequest } = await import("@/integrations/supabase/request-auth.server");
  return next({ context: await verifySupabaseRequest(getRequest(), true) });
});

export const requireOwner = createMiddleware({ type: "function" })
  .middleware([verifiedSession])
  .server(async ({ next, context }) => {
    const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "owner" });
    if (error || data !== true) throw new Response("Forbidden: owner only", { status: 403 });
    return next();
  });

// Older handlers called the privileged pipeline through this name.
export const requireEditor = requireOwner;
