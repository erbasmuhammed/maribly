-- Additive, transactional. No existing data, grants or permissive policies are removed.
begin;
create schema maribly_private;
-- Never expose this schema through the Data API.
revoke all on schema maribly_private from public, anon, authenticated;
create table maribly_private.contact (
  id bigint generated always as identity primary key,
  sender uuid not null, subject text not null, body text not null,
  created_at timestamptz not null default now(), seen boolean not null default false
);
create table maribly_private.usage (
  account uuid not null, action text not null, bucket timestamptz not null,
  hits integer not null, primary key(account, action, bucket)
);

create function public.maribly_owner_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_role(auth.uid(),'owner') and
    (coalesce(auth.jwt()->>'aal','') = 'aal2' or not exists
      (select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'))
$$;
revoke all on function public.maribly_owner_session() from public;
grant execute on function public.maribly_owner_session() to authenticated, anon;

-- Restrictive policies compose with existing RLS, including the reserved metadata rules.
-- Keep self-role lookup available so the client can choose the right workspace.
do $$
declare rel text;
begin
  foreach rel in array array['ai_feeds','app_meta','arch_edges','baseline_threats','baseline_versions',
    'board_items','boards','components','cron_tokens','cve_cache','eval_labels','eval_snapshots',
    'expert_reviews','extractions','feed_ai_usage','feed_briefs','feed_items','feed_runs','feed_sources',
    'item_scenarios','kb_crosswalk','kb_sync','kb_sync_history','kb_techniques','mute_filters',
    'report_analyst_notes','reports','technique_equivalence','triage_audits','user_invites']
  loop
    if to_regclass('public.'||rel) is null then continue; end if;
    execute format('alter table public.%I enable row level security',rel);
    execute format('create policy "owner workspace only" on public.%I as restrictive for all to authenticated, anon using ((select public.maribly_owner_session())) with check ((select public.maribly_owner_session()))',rel);
  end loop;
end $$;

-- Only the app server supplies the account id after verifying the session and MFA.
-- All private data is held outside the exposed schema.
create function public.maribly_member_action(account_id uuid, operation text, page_no integer default 0,
    topic text default '', message text default '', entry_id bigint default 0, story_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  result jsonb;
  used integer;
  bucket_start timestamptz;
begin
  if account_id is null or not public.is_member(account_id) then
    raise insufficient_privilege;
  end if;
  if operation in ('inbox','seen') then
    if not public.has_role(account_id,'owner') then raise insufficient_privilege; end if;
    if operation='seen' then
      update maribly_private.contact set seen=true where id=entry_id;
      return 'true'::jsonb;
    end if;
    select coalesce(jsonb_agg(to_jsonb(row_data)),'[]') into result from (
      select m.id, m.subject, m.body, m.created_at, m.seen, u.email
      from maribly_private.contact m left join auth.users u on u.id=m.sender
      order by m.id desc limit 20 offset (least(greatest(page_no,0),10000)*20)
    ) row_data;
    return result;
  end if;
  if operation is null or operation not in ('read','contact') then raise invalid_parameter_value; end if;
  if operation='contact' and (coalesce(length(trim(topic)),0) not between 2 and 100
    or coalesce(length(trim(message)),0) not between 10 and 2000) then raise invalid_parameter_value; end if;
  bucket_start := date_bin(interval '15 minutes', now(), timestamptz '2026-01-01 00:00:00+00');
  insert into maribly_private.usage as u values(account_id,operation,bucket_start,1)
    on conflict(account,action,bucket) do update set hits=u.hits+1
    returning hits into used;
  if used > (case when operation='contact' then 3 else 6 end) then
    return '{"limited":true}'::jsonb;
  end if;
  delete from maribly_private.usage where account=account_id and bucket < now()-interval '1 day';
  if operation='contact' then
    insert into maribly_private.contact(sender,subject,body) values(account_id,trim(topic),trim(message));
    return 'true'::jsonb;
  end if;
  -- Only published, non-manual sources. Do not select article text, quote evidence,
  -- raw model outputs, notes, identifiers of reports, prompts, or source settings.
  with windowed as (
    select i.id, left(coalesce(nullif(i.title_en,''),i.title),300) title, left(i.ai_summary,1000) summary,
      left(s.name,120) publisher, i.url, coalesce(i.published_at,i.fetched_at) published,
      i.report_id
    from public.feed_items i join public.feed_sources s on s.id=i.source_id
    left join public.reports r on r.id=i.report_id
    where i.status='done' and i.triage_criterion in ('maritime','shore') and s.kind <> 'manual'
      and exists (select 1 from public.extractions e where e.report_id=i.report_id)
      and (story_id is null or i.id=story_id)
      and i.user_feedback is distinct from 'not_relevant' and i.duplicate_of is null
      and not coalesce(r.is_synthetic,false) and i.url like 'https://%'
    order by coalesce(i.published_at,i.fetched_at) desc, i.id desc
    limit 7 offset (least(greatest(page_no,0),10000)*6)
  ), cards as (
    select w.id,w.title,w.summary,w.publisher,w.url,w.published,
      array(select distinct left(v->>'official_name',120)
        from jsonb_array_elements(x.validated->'ttps') v
        where v->>'status'='VALID' and v->>'official_name' is not null limit 5) techniques,
      array(select distinct left(v->>'id',30) from jsonb_array_elements(x.validated->'cves') v
        where v->>'status'='VALID' and v->>'id' is not null limit 5) cves
    from windowed w left join lateral (select e.validated from public.extractions e
      where e.report_id=w.report_id order by e.created_at desc limit 1) x on true
    order by w.published desc,w.id desc limit 6
  )
  select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(c) order by c.published desc,c.id desc),'[]'),
    'more',(select count(*)>6 from windowed)) into result from cards c;
  return result;
end $$;
revoke all on function public.maribly_member_action(uuid,text,integer,text,text,bigint,uuid) from public, anon, authenticated;
grant execute on function public.maribly_member_action(uuid,text,integer,text,text,bigint,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
