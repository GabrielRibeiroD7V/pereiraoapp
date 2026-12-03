begin;

insert into auth.users(id) values
 ('00000000-0000-4000-8000-00000000ac01'),
 ('00000000-0000-4000-8000-00000000ac02');

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ac01';
insert into public.professional_registration_backups(user_id,data)
 values('00000000-0000-4000-8000-00000000ac01','{"step":3,"input":{"name":"Exemplo"}}');
select test.assert_true((select data->>'step'='3' from public.professional_registration_backups),'registration: owner restores saved progress');

set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ac02';
select test.assert_true((select count(*)=0 from public.professional_registration_backups),'registration: another account cannot read the backup');
select test.expect_error($t$insert into public.professional_registration_backups(user_id,data)
values('00000000-0000-4000-8000-00000000ac01','{}') on conflict(user_id) do update set data=excluded.data$t$,
 '42501','registration: another account cannot replace the backup');
delete from public.professional_registration_backups;

set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ac01';
select test.assert_true((select count(*)=1 from public.professional_registration_backups),'registration: another account cannot delete the backup');
delete from public.professional_registration_backups;
select test.assert_true((select count(*)=0 from public.professional_registration_backups),'registration: owner clears the backup');
set local role anon;
select test.expect_error('select data from public.professional_registration_backups','42501','registration: anonymous access denied');

rollback;
