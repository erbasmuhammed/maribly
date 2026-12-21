-- Apply on an existing deployment only after the database operator sets
-- maribly.trusted_ingest_url in this transaction (see docs/security-rollout.md).

do $$
declare trusted_url text := nullif(current_setting('maribly.trusted_ingest_url', true), '');
begin
  if trusted_url is null then
    if exists (select 1 from public.app_meta where key = 'ingest_url') then
      raise exception 'Set maribly.trusted_ingest_url to the verified deployment URL before applying this migration';
    end if;
  else
    if trusted_url !~ '^https://[a-zA-Z0-9.-]+/api/public/hooks/feed-ingest$' then
      raise exception 'The ingest destination must be an HTTPS deployment URL ending in /api/public/hooks/feed-ingest';
    end if;
    insert into public.app_meta(key, value, updated_at)
    values ('ingest_url', to_jsonb(trusted_url), now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;
end $$;

revoke truncate, trigger, references on public.app_meta from public, authenticated, anon;

-- Restrictive policies combine with the existing permissive editor policies.
-- USING and WITH CHECK together prevent moving rows into or out of the reserved keys.
drop policy if exists "operator app metadata insert" on public.app_meta;
create policy "operator app metadata insert" on public.app_meta as restrictive for insert to authenticated, anon
  with check (key not in ('ingest_url', 'ais_snapshot'));
drop policy if exists "operator app metadata update" on public.app_meta;
create policy "operator app metadata update" on public.app_meta as restrictive for update to authenticated, anon
  using (key not in ('ingest_url', 'ais_snapshot'))
  with check (key not in ('ingest_url', 'ais_snapshot'));
drop policy if exists "operator app metadata delete" on public.app_meta;
create policy "operator app metadata delete" on public.app_meta as restrictive for delete to authenticated, anon
  using (key not in ('ingest_url', 'ais_snapshot'));
drop policy if exists "server-only AIS cache" on public.app_meta;
create policy "server-only AIS cache" on public.app_meta as restrictive for select to authenticated, anon
  using (key <> 'ais_snapshot');

insert into public.app_meta(key, value) values ('ais_snapshot', '{}'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- Existing installations may have used the legacy target. Rotate the bearer without returning it.
update public.cron_tokens
set token = encode(extensions.gen_random_bytes(24), 'hex')
where name = 'feed_ingest';

-- Replace the old first-signup bootstrap on installations that already applied it.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.app_role;
begin
  select role into inv from public.user_invites
  where lower(email) = lower(new.email) and revoked_at is null
    and expires_at > now() and accepted_user_id is null
  for update;
  if inv is null or inv = 'owner' then
    raise exception 'Registration requires an active owner invitation.';
  end if;
  insert into public.user_roles(user_id, role) values (new.id, inv);
  update public.user_invites set accepted_user_id = new.id where lower(email) = lower(new.email);
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
