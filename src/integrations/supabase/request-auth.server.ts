import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // New Supabase API keys are opaque strings, not bearer JWTs.
    if (isNewSupabaseApiKey(supabaseKey) && headers.get('Authorization') === `Bearer ${supabaseKey}`) {
      headers.delete('Authorization');
    }

    headers.set('apikey', supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

// Per-instance cache so sessions without two-step sign-in do not cost an admin lookup on every call.
const factorCache = new Map<string, { has: boolean; at: number }>();
async function hasVerifiedFactor(userId: string, fresh: boolean): Promise<boolean> {
  const hit = factorCache.get(userId);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.has;
  const { supabaseAdmin } = await import('./client.server');
  const { data, error } = await supabaseAdmin.auth.admin.mfa.listFactors({ userId });
  if (error || !Array.isArray(data?.factors)) throw new Error('Unable to verify two-step sign-in');
  const has = data.factors.some((f) => f.status === 'verified');
  factorCache.set(userId, { has, at: Date.now() });
  return has;
}

export class SupabaseRequestAuthError extends Error {
  constructor(readonly status: 401 | 403, message: string) {
    super(message);
  }
}

export async function verifySupabaseRequest(request: Request | undefined, freshMfa = false) {
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request?.headers.get('authorization') ?? '');
  if (!match) throw new SupabaseRequestAuthError(401, 'Unauthorized: Invalid or missing bearer token');
  const token = match[1]!;
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error('Missing Supabase server configuration');

  const supabase = createClient<Database>(url, key, {
    global: { fetch: createSupabaseFetch(key), headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new SupabaseRequestAuthError(401, 'Unauthorized: Invalid token');
  const claims = data.claims;
  if (claims.aal !== 'aal2' && await hasVerifiedFactor(claims.sub, freshMfa)) {
    throw new SupabaseRequestAuthError(403, 'Unauthorized: two-step sign-in required');
  }
  return { supabase, userId: claims.sub, claims };
}
