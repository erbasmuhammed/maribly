-- Auth lifecycle triggers (invitation-only registration) and the hourly ingestion schedule.
-- The invitation-only trigger function is defined in the schema migration.

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists enforce_invitation_confirmation on auth.users;
create trigger enforce_invitation_confirmation before update on auth.users
  for each row execute function public.check_invitation_confirmation();

-- Scheduler secret: random bearer token, readable only by service_role (see RLS in the schema file).
insert into public.cron_tokens(name, token)
values ('feed_ingest', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict do nothing;

-- Hourly call to the app's ingestion endpoint. Set the URL as the database operator after deployment:
--   insert into public.app_meta(key, value)
--   values ('ingest_url', to_jsonb('https://<your-app-host>/api/public/hooks/feed-ingest'::text))
--   on conflict (key) do update set value = excluded.value;
-- The endpoint verifies the token and refuses scheduled runs within 30 minutes of the previous one.
do $$ begin perform cron.unschedule('feed-ingest-hourly'); exception when others then null; end $$;
select cron.schedule('feed-ingest-hourly', '0 * * * *', $c$
  select net.http_post(
    url := (select value #>> '{}' from public.app_meta where key = 'ingest_url'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select token from public.cron_tokens where name = 'feed_ingest')),
    body := '{}'::jsonb
  ) where exists (select 1 from public.app_meta where key = 'ingest_url');
$c$);
