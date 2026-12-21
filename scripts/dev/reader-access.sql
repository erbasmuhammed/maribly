-- Disposable CI cluster only, using the existing invitation and test source.
-- Match the hosted platform's pg_trgm lookup in the invoker-rights search RPC.
grant usage on schema extensions to authenticated;
insert into public.feed_items(source_id,url,url_hash,title,content,status,ai_summary,triage_criterion,report_id)
select '00000000-0000-0000-0000-0000000000a1','https://example.org/'||n,md5(n::text),
  'Report '||n,'private-test-sentinel','done','Published summary','shore','00000000-0000-0000-0000-0000000000b1'
from generate_series(1,9) n;
insert into public.feed_items(source_id,url,url_hash,title,status,triage_criterion,report_id,published_at)
select '00000000-0000-0000-0000-0000000000a1','https://example.org/not-shown/'||n,md5('extra'||n),
  'do-not-display', case n when 1 then 'relevant' else 'done' end,
  case n when 1 then 'shore' else 'technology' end, '00000000-0000-0000-0000-0000000000b1',now()
from generate_series(1,2) n;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$
begin
  if exists(select 1 from public.feed_items) or exists(select 1 from public.reports)
     or exists(select 1 from public.extractions) or exists(select 1 from public.app_meta)
     or exists(select 1 from public.search_feed('report')) then raise exception 'raw access'; end if;
  if has_function_privilege('authenticated','public.maribly_member_action(uuid,text,integer,text,text,bigint,uuid)','execute')
    or has_function_privilege('anon','public.maribly_member_action(uuid,text,integer,text,text,bigint,uuid)','execute')
    then raise exception 'direct rpc access'; end if;
end $$;
reset role;
set role service_role;
do $$
declare member_id uuid := '00000000-0000-0000-0000-0000000000e1'; page jsonb;
begin
  begin
    perform public.maribly_member_action(gen_random_uuid(),'read');
    raise exception 'missing membership';
  exception when insufficient_privilege then null; end;
  begin
    perform public.maribly_member_action(member_id,'inbox');
    raise exception 'inbox exposed';
  exception when insufficient_privilege then null; end;
  page := public.maribly_member_action(member_id,'read');
  if jsonb_array_length(page->'items')<>6 or page->>'more'<>'true' or page::text like '%private-test-sentinel%'
    then raise exception 'reader projection'; end if;
  page:=public.maribly_member_action(member_id,'read',1);
  if jsonb_array_length(page->'items')<>3 or page->>'more'<>'false' then raise exception 'archive leakage'; end if;
  for i in 1..5 loop page:=public.maribly_member_action(member_id,'read',1); end loop;
  if page is distinct from '{"limited":true}'::jsonb then raise exception 'rate cap'; end if;
  perform public.maribly_member_action(member_id,'contact',0,'Test','Contact form test');
end $$;
reset role;
update public.user_roles set role='owner' where user_id='00000000-0000-0000-0000-0000000000e1';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000e1';
do $$
begin
  if not exists(select 1 from public.feed_items where content='private-test-sentinel') then raise exception 'owner locked out'; end if;
end $$;
reset role;
do $$
begin
  if public.maribly_member_action('00000000-0000-0000-0000-0000000000e1','inbox')->0->>'body' is distinct from 'Contact form test'
    then raise exception 'contact delivery'; end if;
end $$;
