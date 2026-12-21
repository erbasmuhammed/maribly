-- Run after the private reader checks in the disposable cluster.
update public.user_roles set role='viewer' where user_id='00000000-0000-0000-0000-0000000000e1';
set role authenticated;
do $$
begin
  if exists(select 1 from public.feed_items) or exists(select 1 from public.extractions)
    or exists(select 1 from public.reports) or exists(select 1 from public.baseline_threats)
    or has_function_privilege('authenticated','public.maribly_view_gate(uuid,text)','execute')
    or has_function_privilege('anon','public.maribly_view_gate(uuid,text)','execute')
    then raise exception 'raw workspace accessible'; end if;
end $$;
reset role;
set role service_role;
do $$
declare member_id uuid:='00000000-0000-0000-0000-0000000000e1';
begin
  if public.maribly_view_gate(gen_random_uuid(),'navigation') or public.maribly_view_gate(member_id,'export')
    then raise exception 'access scope'; end if;
  for i in 1..36 loop
    if not public.maribly_view_gate(member_id,'article') then raise exception 'unexpected throttle'; end if;
  end loop;
  if public.maribly_view_gate(member_id,'article') or not public.maribly_view_gate(member_id,'navigation')
    then raise exception 'scope isolation'; end if;
end $$;
reset role;

-- Verify the restrictive policy even on empty tables, where a zero-row query alone proves nothing.
do $$
declare rel text;
begin
  foreach rel in array array['ai_feeds','app_meta','arch_edges','baseline_threats','baseline_versions',
    'board_items','boards','components','cron_tokens','cve_cache','eval_labels','eval_snapshots',
    'expert_reviews','extractions','feed_ai_usage','feed_briefs','feed_items','feed_runs','feed_sources',
    'item_scenarios','kb_crosswalk','kb_sync','kb_sync_history','kb_techniques','mute_filters',
    'report_analyst_notes','reports','technique_equivalence','triage_audits','user_invites']
  loop
    if not exists(
      select 1 from pg_policies p join pg_class c on c.oid=to_regclass(format('public.%I',rel))
      where p.schemaname='public' and p.tablename=rel and p.policyname='owner workspace only'
        and p.permissive='RESTRICTIVE' and p.cmd='ALL' and c.relrowsecurity
        and p.roles @> array['authenticated','anon']::name[]
        and p.qual like '%maribly_owner_session()%' and p.with_check like '%maribly_owner_session()%'
    ) then raise exception 'Missing owner-only policy for %',rel; end if;
  end loop;
  if has_schema_privilege('authenticated','maribly_private','usage')
    or has_schema_privilege('anon','maribly_private','usage')
    then raise exception 'Private schema exposed'; end if;
end $$;

-- A verified second factor must be satisfied even for the workspace owner.
begin;
update public.user_roles set role='owner' where user_id='00000000-0000-0000-0000-0000000000e1';
insert into auth.mfa_factors(user_id,status) values ('00000000-0000-0000-0000-0000000000e1','verified');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-0000000000e1';
set local request.jwt.claims='{"aal":"aal1"}';
do $$
begin
  if public.maribly_owner_session() or exists(select 1 from public.feed_items)
    then raise exception 'Second step required'; end if;
end $$;
set local request.jwt.claims='{"aal":"aal2"}';
do $$
begin
  if not public.maribly_owner_session() or not exists(select 1 from public.feed_items)
    then raise exception 'Verified owner cannot read'; end if;
end $$;
rollback;
