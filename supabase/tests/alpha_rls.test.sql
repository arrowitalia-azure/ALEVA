-- Run only against a disposable local Supabase database after the migration.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(23);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'aleva-test-a@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'aleva-test-b@example.invalid'),
  ('00000000-0000-0000-0000-000000000003', 'aleva-test-denied@example.invalid');
insert into aleva_private.alpha_admins(user_id) values
  ('00000000-0000-0000-0000-000000000001');
insert into aleva_private.alpha_users(user_id) values
  ('00000000-0000-0000-0000-000000000002');
insert into public.aleva_categories(id, user_id, name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'B');
insert into public.aleva_garments(id, user_id, name, wear_count) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', 0),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'B', 0);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select is((select count(*) from public.aleva_categories), 1::bigint, 'Alpha sees only its categories');
select is((select count(*) from public.aleva_garments where id = '20000000-0000-0000-0000-000000000002'), 0::bigint, 'Alpha cannot read another owner garment');
select throws_ok(
  $$insert into public.aleva_categories(user_id, name) values ('00000000-0000-0000-0000-000000000002', 'foreign')$$,
  '42501', null, 'Alpha cannot write another owner category'
);
select throws_ok(
  $$insert into public.aleva_garments(user_id, category_id, name) values ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'foreign category')$$,
  '23503', null, 'Category must belong to garment owner'
);
select lives_ok(
  $$select public.aleva_create_outfit('own garment', array['20000000-0000-0000-0000-000000000001'::uuid])$$,
  'Alpha can create an outfit with its own garment'
);
select is((select wear_count from public.aleva_garments where id = '20000000-0000-0000-0000-000000000001'), 0, 'Saving an outfit does not record a wear');
select throws_ok(
  $$select public.aleva_create_outfit('foreign garment', array['20000000-0000-0000-0000-000000000002'::uuid])$$,
  '23503', null, 'Outfit cannot include another owner garment'
);
select is((select count(*) from public.aleva_outfits), 1::bigint, 'Failed outfit creation is atomic');
select lives_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000001/test.jpg')$$,
  'Alpha can create metadata under its own storage prefix'
);
select throws_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000002/test.jpg')$$,
  '42501', null, 'Alpha cannot write another storage prefix'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
select is((select count(*) from public.aleva_categories), 0::bigint, 'Non-Alpha cannot read application rows');
select throws_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000003/test.jpg')$$,
  '42501', null, 'Non-Alpha cannot write its own storage prefix'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
select ok(public.aleva_is_alpha(), 'Explicitly allowed ordinary user has Alpha access');
select is((select count(*) from public.aleva_categories), 1::bigint, 'Ordinary user sees only its categories');
select is((select count(*) from public.aleva_garments where id = '20000000-0000-0000-0000-000000000001'), 0::bigint, 'Ordinary user cannot read an admin garment');
select throws_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000001/foreign.jpg')$$,
  '42501', null, 'Ordinary user cannot write another storage prefix'
);
select lives_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000002/own.jpg')$$,
  'Ordinary user can write its own storage prefix'
);
select throws_ok(
  $$select * from aleva_private.alpha_users$$,
  '42501', null, 'Ordinary user cannot read or manage the allowlist'
);
select throws_ok(
  $$insert into aleva_private.alpha_admins(user_id) values ('00000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'Ordinary user cannot grant itself admin access'
);
reset role;
delete from aleva_private.alpha_users where user_id = '00000000-0000-0000-0000-000000000002';
set local role authenticated;
select ok(not public.aleva_is_alpha(), 'Revoked user no longer has Alpha access');
select is((select count(*) from public.aleva_categories), 0::bigint, 'Revoked user cannot read application rows');
select throws_ok(
  $$insert into storage.objects(bucket_id, name) values ('aleva-wardrobe', '00000000-0000-0000-0000-000000000002/after-revoke.jpg')$$,
  '42501', null, 'Revoked user cannot write its own storage prefix'
);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select ok(public.aleva_is_alpha(), 'Existing admin remains authorized after ordinary user revocation');
select * from finish();
rollback;
