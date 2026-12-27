-- Alpha access is provisioned manually by a database administrator.
create schema if not exists aleva_private;
revoke all on schema aleva_private from public, anon, authenticated;

create table aleva_private.alpha_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on aleva_private.alpha_admins from public, anon, authenticated;

create function public.aleva_is_alpha()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from aleva_private.alpha_admins where user_id = (select auth.uid())
  )
$$;
revoke all on function public.aleva_is_alpha() from public, anon;
grant execute on function public.aleva_is_alpha() to authenticated;

create table public.aleva_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  created_at timestamptz not null default now()
);

create table public.aleva_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  unique (user_id, id),
  unique (user_id, name)
);

create table public.aleva_garments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(trim(name)) between 1 and 120),
  brand text not null default '' check (char_length(brand) <= 120),
  color text not null default '' check (char_length(color) <= 80),
  size text not null default '' check (char_length(size) <= 80),
  notes text not null default '' check (char_length(notes) <= 2000),
  status text not null default 'available' check (status in ('available', 'laundry', 'archived')),
  price numeric(12,2) check (price >= 0),
  wear_count integer not null default 0 check (wear_count >= 0),
  original_image_path text,
  processed_image_path text,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, category_id) references public.aleva_categories(user_id, id),
  check (original_image_path is null or original_image_path like user_id::text || '/%'),
  check (processed_image_path is null or processed_image_path like user_id::text || '/%')
);

create table public.aleva_outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.aleva_outfit_items (
  user_id uuid not null,
  outfit_id uuid not null,
  garment_id uuid not null,
  position integer not null check (position >= 0),
  primary key (outfit_id, garment_id),
  unique (outfit_id, position),
  foreign key (user_id, outfit_id) references public.aleva_outfits(user_id, id) on delete cascade,
  foreign key (user_id, garment_id) references public.aleva_garments(user_id, id) on delete cascade
);

alter table public.aleva_profiles enable row level security;
alter table public.aleva_categories enable row level security;
alter table public.aleva_garments enable row level security;
alter table public.aleva_outfits enable row level security;
alter table public.aleva_outfit_items enable row level security;

do $$
declare t text;
begin
  foreach t in array array['aleva_profiles', 'aleva_categories', 'aleva_garments', 'aleva_outfits', 'aleva_outfit_items']
  loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy alpha_owner on public.%I for all to authenticated using ((select auth.uid()) = user_id and (select public.aleva_is_alpha())) with check ((select auth.uid()) = user_id and (select public.aleva_is_alpha()))',
      t
    );
  end loop;
end $$;

-- A single RPC keeps an outfit and its items in one transaction.
create function public.aleva_create_outfit(outfit_name text, garment_ids uuid[])
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not public.aleva_is_alpha() or coalesce(array_length(garment_ids, 1), 0) = 0 then
    raise exception 'Alpha access and at least one garment are required';
  end if;
  insert into public.aleva_outfits(user_id, name)
    values (auth.uid(), outfit_name) returning id into new_id;
  insert into public.aleva_outfit_items(user_id, outfit_id, garment_id, position)
    select auth.uid(), new_id, item.id, (item.ordinality - 1)::integer
    from unnest(garment_ids) with ordinality as item(id, ordinality);
  return new_id;
end $$;
revoke all on function public.aleva_create_outfit(text, uuid[]) from public, anon;
grant execute on function public.aleva_create_outfit(text, uuid[]) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aleva-wardrobe', 'aleva-wardrobe', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy aleva_storage_select on storage.objects for select to authenticated
using (bucket_id = 'aleva-wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.aleva_is_alpha()));
create policy aleva_storage_insert on storage.objects for insert to authenticated
with check (bucket_id = 'aleva-wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.aleva_is_alpha()));
create policy aleva_storage_update on storage.objects for update to authenticated
using (bucket_id = 'aleva-wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.aleva_is_alpha()))
with check (bucket_id = 'aleva-wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.aleva_is_alpha()));
create policy aleva_storage_delete on storage.objects for delete to authenticated
using (bucket_id = 'aleva-wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.aleva_is_alpha()));
