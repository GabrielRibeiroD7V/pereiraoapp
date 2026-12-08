begin;
create temp table chat_push_jobs(payload jsonb);
create or replace function net.http_post(url text,headers jsonb,body jsonb) returns bigint language sql as $$
  insert into pg_temp.chat_push_jobs(payload) values(body);
  select 1::bigint;
$$;
insert into vault.decrypted_secrets(name,decrypted_secret) values ('pereirao_message_push_webhook','local-test-only');
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-00000000f001','media-a@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000f002','media-b@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000f003','media-c@example.invalid',now());
insert into private.account_conversations(id,member_a,member_b,created_by) values
 ('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f001','00000000-0000-4000-8000-00000000f002','00000000-0000-4000-8000-00000000f001');
insert into private.message_push_subscriptions(user_id,endpoint,p256dh,auth) values
 ('00000000-0000-4000-8000-00000000f002','https://example.invalid/no-network','test-public-key-only','test-auth-only');
insert into private.account_messages(conversation_id,sender_id,request_id,body,created_at) values
 ('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f001','00000000-0000-4000-8000-00000000f011','Mensagem anterior',now()-interval '1 minute');
-- Even a broad matching policy cannot open the media bucket.
create policy test_chat_permissive on storage.objects for all to authenticated using (true) with check (true);
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f001';
select test.assert_true(public.chat_conversations_with_media()#>>'{0,mediaEnabled}'='false','media starts off');
select test.expect_error($q$select public.begin_chat_upload('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f020','voice','[{"mime":"audio/wav","bytes":16044}]')$q$,'42501','off blocks media reservation');
select test.expect_error($q$update private.chat_media_rollout set mode='all'$q$,'42501','participants cannot change rollout');
reset role;
update private.chat_media_rollout set mode='pilot',pilot_users=array['00000000-0000-4000-8000-00000000f001'::uuid];
set local role authenticated;
select test.assert_true(public.chat_conversations_with_media()#>>'{0,mediaEnabled}'='false','pilot requires both participants');
reset role;
update private.chat_media_rollout set pilot_users=pilot_users||'00000000-0000-4000-8000-00000000f002'::uuid;
set local role authenticated;
select test.assert_true(public.chat_conversations_with_media()#>>'{0,mediaEnabled}'='true','pilot allows two authorized participants');
select public.begin_chat_upload('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f020','photo',
 '[{"mime":"image/webp","bytes":100},{"mime":"image/webp","bytes":50}]');
select test.expect_error($q$select public.finish_chat_upload('00000000-0000-4000-8000-00000000f020','legenda')$q$,'23514','missing objects cannot publish');
select test.expect_error($q$insert into storage.objects(bucket_id,name) values('chat-attachments','forged.webp')$q$,'42501','direct insert rejected');
select test.expect_error($q$select public.begin_chat_upload('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f021','voice','[{"mime":"audio/wav","bytes":5242881}]')$q$,'23514','file limit enforced');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select test.assert_true(public.chat_upload_file('00000000-0000-4000-8000-00000000f020',0) is null,'recipient cannot upload on behalf of sender');
select test.assert_true(public.chat_attachment_path('00000000-0000-4000-8000-00000000f020',0) is null,'recipient cannot sign pending objects');
reset role;
insert into storage.objects(bucket_id,name,metadata,user_metadata)
select 'chat-attachments',f->>'path',jsonb_build_object('size',f->'bytes','mimetype',f->'mime'),'{"width":240,"height":320}'
from private.chat_uploads b cross join lateral jsonb_array_elements(b.files) f where b.id='00000000-0000-4000-8000-00000000f020';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f001';
select public.finish_chat_upload('00000000-0000-4000-8000-00000000f020','legenda') as mid \gset
select test.assert_true(public.finish_chat_upload('00000000-0000-4000-8000-00000000f020','legenda')=:'mid'::uuid,'retry returns original message');
select test.assert_true(public.begin_chat_upload('00000000-0000-4000-8000-00000000f010','00000000-0000-4000-8000-00000000f020','photo',
 '[{"mime":"image/webp","bytes":100},{"mime":"image/webp","bytes":50}]')->>'messageId'=:'mid','retry after lost commit response');
select test.assert_true((select count(*)=0 from storage.objects where bucket_id='chat-attachments'),'objects hidden even from members using raw Storage');
reset role;
select test.assert_true((select count(*)=1 from chat_push_jobs where payload->>'mediaKind'='photo'
 and payload->>'recipientId'='00000000-0000-4000-8000-00000000f002' and not payload ?| array['body','caption','path','url']),
 'one private photo push queued without caption or URL');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select test.assert_true(public.chat_attachment_path('00000000-0000-4000-8000-00000000f020',1) like '%.webp','recipient may sign committed thumbnail');
select test.assert_true(public.chat_messages_with_media('00000000-0000-4000-8000-00000000f010')#>>'{items,0,body}'='Mensagem anterior','historical text unchanged');
select test.assert_true(public.chat_messages_with_media('00000000-0000-4000-8000-00000000f010')#>>'{items,1,media,caption}'='legenda','recipient receives caption');
select test.assert_true(public.chat_conversations_with_media()#>>'{0,lastMedia,count}'='1','inbox counts photos rather than files');
select test.assert_true(public.message_unread_count()=2,'media increments unread count exactly once');
select public.mark_conversation_read('00000000-0000-4000-8000-00000000f010');
select test.assert_true(public.message_unread_count()=0,'read marker clears the count');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f003';
select test.assert_true(public.chat_attachment_path('00000000-0000-4000-8000-00000000f020',0) is null,'outsider cannot sign known path');
select test.expect_error($q$select public.chat_messages_with_media('00000000-0000-4000-8000-00000000f010')$q$,'42501','outsider cannot query paginated media');
select test.expect_error($q$select public.expired_chat_uploads()$q$,'42501','cleanup restricted to service role');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select public.create_business('Prestador mídia','prestador-midia','autonomo','mundo-novo-ms') as business_id \gset
reset role;
alter table public.businesses disable trigger business_first_activation_trial;
update public.businesses set status='published' where id=:'business_id';
alter table public.businesses enable trigger business_first_activation_trial;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f001';
select public.open_conversation(:'business_id','Olá, preciso de ajuda') as legacy_id \gset
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select test.expect_error(format('select public.begin_chat_upload(%L,%L,%L,%L)',:'legacy_id',
 '00000000-0000-4000-8000-00000000f030','voice','[{"mime":"audio/wav","bytes":16044}]'),'42501','pilot keeps legacy conversations text-only');
reset role;
update private.chat_media_rollout set mode='all';
set local role authenticated;
select public.begin_chat_upload(:'legacy_id','00000000-0000-4000-8000-00000000f030','voice','[{"mime":"audio/wav","bytes":16044}]');
reset role;
insert into storage.objects(bucket_id,name,metadata,user_metadata)
select 'chat-attachments',f->>'path',jsonb_build_object('size',f->'bytes','mimetype',f->'mime'),'{"duration":1}'
from private.chat_uploads b cross join lateral jsonb_array_elements(b.files) f where b.id='00000000-0000-4000-8000-00000000f030';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select public.finish_chat_upload('00000000-0000-4000-8000-00000000f030','') as voice_id \gset
select test.assert_true(public.finish_chat_upload('00000000-0000-4000-8000-00000000f030','')=:'voice_id'::uuid,'legacy retry returns original message');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f001';
select test.assert_true(public.chat_messages_with_media(:'legacy_id')#>>'{items,1,media,files,0,duration}'='1','legacy recipient gets voice metadata');
select test.assert_true(public.chat_attachment_path('00000000-0000-4000-8000-00000000f030',0) like '%.wav','legacy recipient can sign voice');
set local "realtime.topic"='messages:user:00000000-0000-4000-8000-00000000f001';
select test.assert_true((select count(*)=1 from realtime.messages where payload->>'messageId'=:'voice_id'
 and topic='messages:user:00000000-0000-4000-8000-00000000f001'),'voice created and broadcast once to the participant');
select public.begin_chat_upload(:'legacy_id','00000000-0000-4000-8000-00000000f040','voice','[{"mime":"audio/wav","bytes":16044}]');
select public.cancel_chat_upload('00000000-0000-4000-8000-00000000f040');
select test.assert_true(public.chat_upload_file('00000000-0000-4000-8000-00000000f040',0) is null,'cancel invalidates reserved slot');
reset role;
update private.chat_uploads set expires_at=clock_timestamp()-interval '16 minutes' where id='00000000-0000-4000-8000-00000000f040';
insert into storage.objects(bucket_id,name,metadata,user_metadata)
select 'chat-attachments',f->>'path',jsonb_build_object('size',f->'bytes','mimetype',f->'mime'),'{"duration":1}'
from private.chat_uploads b cross join lateral jsonb_array_elements(b.files) f where b.id='00000000-0000-4000-8000-00000000f040';
grant usage on schema test to service_role;
set local role service_role;
select test.assert_true((select count(*)=1 from public.expired_chat_uploads() where id='00000000-0000-4000-8000-00000000f040'),'orphan appears after grace period');
select test.assert_true((select count(*)=0 from public.expired_chat_uploads() where id='00000000-0000-4000-8000-00000000f030'),'committed voice stays out of cleanup');
select public.mark_chat_upload_cleaned('00000000-0000-4000-8000-00000000f040');
select test.assert_true((select count(*)=1 from public.expired_chat_uploads() where id='00000000-0000-4000-8000-00000000f040'),'database waits for storage deletion');
reset role;
delete from storage.objects where bucket_id='chat-attachments' and name like '%/00000000-0000-4000-8000-00000000f040/%';
set local role service_role;
select public.mark_chat_upload_cleaned('00000000-0000-4000-8000-00000000f040');
select test.assert_true((select count(*)=0 from public.expired_chat_uploads() where id='00000000-0000-4000-8000-00000000f040'),'cleanup is idempotent after object removal');
reset role;
update private.chat_media_rollout set mode='off';
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f001';
select test.assert_true(public.chat_attachment_path('00000000-0000-4000-8000-00000000f030',0) is null,'off stops signing existing files');
select test.assert_true(public.chat_messages_with_media(:'legacy_id')#>>'{items,1,body}'='Mensagem de voz','off preserves message history');
select test.assert_true(public.chat_messages_with_media(:'legacy_id')#>'{items,1,media}' is null,'off hides media metadata');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f002';
select public.send_account_conversation_message('00000000-0000-4000-8000-00000000f010','Texto continua disponível','00000000-0000-4000-8000-00000000f099');
rollback;
