-- Only the server-side service role can consume a quota; no image is stored.
create table aleva_private.selfie_usage (
  usage_date date not null,
  user_id uuid not null,
  requests integer not null check (requests > 0),
  primary key (usage_date, user_id)
);
revoke all on aleva_private.selfie_usage from public, anon, authenticated;

create function public.aleva_reserve_selfie_request(p_user_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
  personal integer;
  total bigint;
begin
  if p_user_id is null then raise exception 'User required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(81745129);
  delete from aleva_private.selfie_usage where usage_date < today - 7;
  select coalesce(sum(requests), 0) into total
    from aleva_private.selfie_usage where usage_date = today;
  select coalesce((select requests from aleva_private.selfie_usage
    where usage_date = today and user_id = p_user_id), 0) into personal;
  if personal >= 3 or total >= 30 then return false; end if;
  insert into aleva_private.selfie_usage(usage_date, user_id, requests)
    values (today, p_user_id, 1)
    on conflict (usage_date, user_id) do update
      set requests = aleva_private.selfie_usage.requests + 1;
  return true;
end
$$;
revoke all on function public.aleva_reserve_selfie_request(uuid) from public, anon, authenticated;
grant execute on function public.aleva_reserve_selfie_request(uuid) to service_role;
