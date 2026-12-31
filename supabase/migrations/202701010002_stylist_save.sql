-- Saving a stylist proposal checks and locks every selected garment in the same transaction.
create function public.aleva_create_stylist_outfit(outfit_name text, garment_ids uuid[])
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
  item_count integer;
  new_id uuid;
begin
  if not public.aleva_is_alpha() or coalesce(array_length(garment_ids, 1), 0) not between 1 and 150 then
    raise exception 'Alpha access and selected garments are required';
  end if;
  perform 1 from public.aleva_garments
    where user_id = (select auth.uid()) and id = any(garment_ids) and status = 'available'
    order by id for update;
  get diagnostics item_count = row_count;
  if item_count <> array_length(garment_ids, 1) then
    raise exception 'Selected garments are unavailable';
  end if;
  select public.aleva_create_outfit(outfit_name, garment_ids) into new_id;
  return new_id;
end
$$;
revoke all on function public.aleva_create_stylist_outfit(text, uuid[]) from public, anon;
grant execute on function public.aleva_create_stylist_outfit(text, uuid[]) to authenticated;
