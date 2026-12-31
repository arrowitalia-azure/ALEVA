-- Run only against a disposable local Supabase database after all migrations.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

set local role authenticated;
select throws_ok($$select public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000021')$$,
  '42501', null, 'Authenticated client cannot reserve directly');
select throws_ok($$select * from aleva_private.garment_usage$$,
  '42501', null, 'Authenticated client cannot read the private quota');
set local role service_role;
select ok(public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000021'), 'First request reserved');
select ok(public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000021'), 'Second request reserved');
select ok(public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000021'), 'Third request reserved');
select ok(not public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000021'), 'Personal daily limit enforced');
select ok(public.aleva_reserve_selfie_request('00000000-0000-0000-0000-000000000021'), 'Garment quota does not consume selfie quota');
reset role;
insert into aleva_private.garment_usage(usage_date, user_id, requests)
  values ((now() at time zone 'UTC')::date, '00000000-0000-0000-0000-000000000022', 26);
set local role service_role;
select ok(public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000023'), 'Last global request reserved');
select ok(not public.aleva_reserve_garment_request('00000000-0000-0000-0000-000000000023'), 'Global daily limit enforced');
select throws_ok($$select public.aleva_reserve_garment_request(null)$$, 'P0001', null, 'Missing identity rejected');
select * from finish();
rollback;
