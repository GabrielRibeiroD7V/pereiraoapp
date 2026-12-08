begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-00000000fa01','avatar-a@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000fa02','avatar-b@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000fa03','avatar-outside@example.invalid',now());
insert into private.account_conversations(id,member_a,member_b,created_by) values
 ('00000000-0000-4000-8000-00000000fa10','00000000-0000-4000-8000-00000000fa01','00000000-0000-4000-8000-00000000fa02','00000000-0000-4000-8000-00000000fa01');

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000fa02';
select public.create_business('Foto pública','foto-publica-teste','autonomo','mundo-novo-ms') as bid \gset
reset role;
alter table public.businesses disable trigger business_first_activation_trial;
update public.businesses set status='published',profile_avatar_path=id::text||'/profile/00000000-0000-4000-8000-00000000fa20.webp' where id=:'bid';
alter table public.businesses enable trigger business_first_activation_trial;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000fa01';
select test.assert_true(public.chat_conversations_with_media()#>>'{0,contactProfile,businessId}'=:'bid','participant without personal photo gets the interlocutor public business');
select test.assert_true(public.chat_conversations_with_media()#>>'{0,contactProfile,avatarPath}'=:'bid'||'/profile/00000000-0000-4000-8000-00000000fa20.webp','registered public avatar is supplied');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000fa03';
select test.assert_true(public.chat_conversations_with_media()='[]','unrelated user gets no contact data');

reset role;
update public.profiles set avatar_url='https://example.invalid/personal.webp' where id='00000000-0000-4000-8000-00000000fa02';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000fa01';
select test.assert_true(public.chat_conversations_with_media()#>'{0,contactProfile}' is null,'personal photo takes precedence');

reset role;
update public.profiles set avatar_url=null where id='00000000-0000-4000-8000-00000000fa02';
update public.businesses set status='unpublished' where id=:'bid';
set local role authenticated;
select test.assert_true(public.chat_conversations_with_media()#>'{0,contactProfile}' is null,'unpublished profile and photo remain hidden');
rollback;
