-- Two-step sign-in enforced by the database.
-- A user who has a verified authenticator app (auth.mfa_factors) can only read or write data with a session that
-- passed the code check (JWT claim aal = 'aal2'). Users without an authenticator keep working as before.
-- The app already asks for the code before opening and its server functions refuse aal1 sessions of such users;
-- this adds the same rule for direct API calls with a stolen password session.
-- Service-role access (scheduled ingestion, owner admin functions) bypasses row-level security and is unaffected.
-- Run once in the Supabase SQL editor. Safe to run again: it replaces its own policies.

create or replace function public.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;

revoke all on function public.mfa_satisfied() from public;
grant execute on function public.mfa_satisfied() to authenticated;

-- One restrictive policy per table with row-level security: it is AND-ed with the existing member/editor policies.
do $$
declare r record;
begin
  for r in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists "require two-step sign-in when enrolled" on public.%I', r.relname);
    execute format(
      'create policy "require two-step sign-in when enrolled" on public.%I as restrictive for all to authenticated using (public.mfa_satisfied()) with check (public.mfa_satisfied())',
      r.relname);
  end loop;
end $$;
