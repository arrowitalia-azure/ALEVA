-- Auth accounts do not gain ALEVA access until an administrator explicitly enables them.
create table aleva_private.alpha_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on aleva_private.alpha_users from public, anon, authenticated;

-- Retain the existing admin allowlist and grant ordinary users the same data access,
-- without granting them access to either allowlist.
create or replace function public.aleva_is_alpha()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from aleva_private.alpha_admins where user_id = (select auth.uid())
  ) or exists (
    select 1 from aleva_private.alpha_users where user_id = (select auth.uid())
  )
$$;
revoke all on function public.aleva_is_alpha() from public, anon;
grant execute on function public.aleva_is_alpha() to authenticated;
