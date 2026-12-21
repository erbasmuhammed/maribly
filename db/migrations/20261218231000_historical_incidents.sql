-- Research archive. No foreign keys, views or triggers into the operational pipeline.
begin;
create table public.historical_incidents (
  archive text not null check (archive = 'ADMIRAL'),
  source_id text not null check (source_id ~ '^[0-9]{4}_[0-9]{3}$'),
  event_year integer not null check (event_year between 1980 and 2024),
  sector text not null,
  incident_type text not null,
  country text not null,
  narrative text not null,
  component_ids text[] not null default '{}',
  evidence text not null default '',
  review_version text not null,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  primary key (archive,source_id),
  check (event_year::text = left(source_id,4)),
  check ((cardinality(component_ids)=0) = (evidence=''))
);
alter table public.historical_incidents enable row level security;
revoke all on table public.historical_incidents from public, anon, authenticated, service_role;
grant select,insert on table public.historical_incidents to service_role;
comment on table public.historical_incidents is
'ADMIRAL © France Cyber Maritime 2024. CC BY-NC 4.0 https://creativecommons.org/licenses/by-nc/4.0/ | https://www.m-cert.fr/admiral/ | Maribly normalisation and component associations. Noncommercial research only.';
notify pgrst, 'reload schema';
commit;
