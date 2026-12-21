import { createMiddleware } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

export const requireSupabaseAuth = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const { verifySupabaseRequest } = await import('./request-auth.server');
  return next({ context: await verifySupabaseRequest(getRequest()) });
});
