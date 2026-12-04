begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000d401','closed@example.invalid',now()),
  ('00000000-0000-4000-8000-00000000d402','partner@example.invalid',now());

select '00000000-0000-4000-8000-00000000d411' as exclusive, '00000000-0000-4000-8000-00000000d412' as shared \gset
insert into public.businesses(id,name,slug,type,city_id) values
  (:'exclusive','Exclusive fixture','delete-exclusive-fixture','autonomo','mundo-novo-ms'),
  (:'shared','Shared fixture','delete-shared-fixture','empresa','mundo-novo-ms');
insert into public.business_members(business_id,user_id,role) values
  (:'exclusive','00000000-0000-4000-8000-00000000d401','owner'),
  (:'shared','00000000-0000-4000-8000-00000000d401','owner'),
  (:'shared','00000000-0000-4000-8000-00000000d402','owner');
update auth.users set deleted_at=now() where id='00000000-0000-4000-8000-00000000d401';

select test.assert_true(not private.account_enabled('00000000-0000-4000-8000-00000000d401'),'deleted account: old token disabled');
select test.assert_true(not exists(select 1 from public.profiles where id='00000000-0000-4000-8000-00000000d401'),'deleted account: personal profile removed');
select test.assert_true((select status='unpublished' and deleted_at is not null from public.businesses where id=:'exclusive'),'deleted account: exclusive profile removed from publication');
select test.assert_true((select deleted_at is null from public.businesses where id=:'shared'),'deleted account: shared profile remains available to its other owner');
select test.assert_true((select count(*)=1 from public.business_members where business_id=:'shared'),'deleted account: only remaining owner retained');
rollback;
