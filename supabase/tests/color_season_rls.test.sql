-- Run only against a disposable local Supabase database after all migrations.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000011', 'color-a@example.invalid'),
  ('00000000-0000-0000-0000-000000000012', 'color-b@example.invalid');
insert into aleva_private.alpha_users(user_id) values
  ('00000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-000000000012');
insert into public.aleva_profiles(user_id) values
  ('00000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-000000000012');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000011', true);
select is((select color_season from public.aleva_profiles), null::text, 'Season starts unset');
select lives_ok($$update public.aleva_profiles set color_season = 'spring' where user_id = '00000000-0000-0000-0000-000000000011'$$, 'Owner selects a season');
select is((select color_season from public.aleva_profiles), 'spring', 'Owner reads their choice');
select throws_ok($$update public.aleva_profiles set color_season = 'invalid' where user_id = '00000000-0000-0000-0000-000000000011'$$, '23514', null, 'Invalid season is rejected');
select lives_ok($$update public.aleva_profiles set color_season = 'winter' where user_id = '00000000-0000-0000-0000-000000000012'$$, 'Attempt to update another profile does not error');
select lives_ok($$update public.aleva_profiles set color_season = null where user_id = '00000000-0000-0000-0000-000000000011'$$, 'Owner can clear their choice');
select is((select color_season from public.aleva_profiles), null::text, 'Cleared choice is unset');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000012', true);
select is((select count(*) from public.aleva_profiles), 1::bigint, 'Other user sees only their profile');
select is((select color_season from public.aleva_profiles), null::text, 'Other user choice was not changed');
reset role;
delete from aleva_private.alpha_users where user_id = '00000000-0000-0000-0000-000000000012';
set local role authenticated;
select is((select count(*) from public.aleva_profiles), 0::bigint, 'Revoked user cannot read their profile');
select * from finish();
rollback;
