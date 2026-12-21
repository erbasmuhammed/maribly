-- Internal accounting only. No workspace table privileges change.
begin;
create function public.maribly_view_gate(account_id uuid, scope_name text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare used integer; ceiling integer;
begin
  if account_id is null or not public.is_member(account_id) then return false; end if;
  ceiling := case scope_name when 'navigation' then 18 when 'article' then 36 when 'catalog' then 60 else 0 end;
  if ceiling=0 then return false; end if;
  insert into maribly_private.usage as u values(account_id,scope_name,
    date_bin(interval '15 minutes',now(),timestamptz '2026-01-01 00:00:00+00'),1)
    on conflict(account,action,bucket) do update set hits=u.hits+1
    returning hits into used;
  delete from maribly_private.usage where account=account_id and bucket < now()-interval '1 day';
  return used<=ceiling;
end $$;
revoke all on function public.maribly_view_gate(uuid,text) from public, anon, authenticated;
grant execute on function public.maribly_view_gate(uuid,text) to service_role;
alter table maribly_private.contact enable row level security;
alter table maribly_private.usage enable row level security;
notify pgrst, 'reload schema';
commit;
