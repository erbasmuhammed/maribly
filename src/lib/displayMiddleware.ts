import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { reviewerKey } from "./reviewSession";

// Only used on the four existing read-only, projected member views.
// Never pass a reviewer an auth client, userId or owner capabilities.
export const displayAccess = createMiddleware({ type: "function" })
  .client(({ next }) => {
    const token = reviewerKey();
    return token ? next({ headers: { "X-Maribly-Review": token } }) : next();
  })
  .server(async ({ next }) => {
    const req = getRequest();
    const token = req.headers.get("X-Maribly-Review");
    if (token !== null) {
      const { reviewBucket } = await import("./reviewer.server");
      const bucket = await reviewBucket(token);
      if (!bucket) throw new Response("Review link unavailable", { status: 403 });
      return next({ context: { displayBucket: bucket } });
    }
    const { verifySupabaseRequest } = await import("@/integrations/supabase/request-auth.server");
    const auth = await verifySupabaseRequest(req, true);
    return next({ context: { displayBucket: auth.userId } });
  });
