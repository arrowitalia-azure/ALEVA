-- Run only against a disposable local Supabase database after all migrations.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'stylist-a@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'stylist-b@example.invalid');
insert into aleva_private.alpha_admins(user_id) values ('00000000-0000-0000-0000-000000000001');
insert into public.aleva_garments(id, user_id, name, status, wear_count) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Own', 'available', 0),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Laundry', 'laundry', 0),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'Foreign', 'available', 0);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select lives_ok($$select public.aleva_create_stylist_outfit('Own', array['20000000-0000-0000-0000-000000000001'::uuid])$$, 'Owner can save available garment');
select is((select wear_count from public.aleva_garments where id = '20000000-0000-0000-0000-000000000001'), 0, 'Save does not record wear');
select throws_ok($$select public.aleva_create_stylist_outfit('Laundry', array['20000000-0000-0000-0000-000000000002'::uuid])$$, 'P0001', null, 'Unavailable garment rejected');
select throws_ok($$select public.aleva_create_stylist_outfit('Foreign', array['20000000-0000-0000-0000-000000000003'::uuid])$$, 'P0001', null, 'Other owner rejected');
select throws_ok($$select public.aleva_create_stylist_outfit('Missing', array['20000000-0000-0000-0000-000000000004'::uuid])$$, 'P0001', null, 'Missing garment rejected');
select throws_ok($$select public.aleva_create_stylist_outfit('Duplicate', array['20000000-0000-0000-0000-000000000001'::uuid, '20000000-0000-0000-0000-000000000001'::uuid])$$, 'P0001', null, 'Duplicate rejected');
select is((select count(*) from public.aleva_outfits), 1::bigint, 'Failed saves leave no outfit');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select throws_ok($$select public.aleva_create_stylist_outfit('No Alpha', array['20000000-0000-0000-0000-000000000003'::uuid])$$, 'P0001', null, 'Non-Alpha denied');
select * from finish();
rollback;
