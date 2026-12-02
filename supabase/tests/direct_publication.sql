-- Fixtures descartáveis para a composição e publicação em uma mesma transação.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-00000000ab01','owner@example.invalid',now()),
 ('00000000-0000-4000-8000-00000000ab02','other@example.invalid',now());

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ab01';
select public.create_business('Teste de publicação direta','teste-publicacao-direta','autonomo','mundo-novo-ms') as business \gset
select public.portfolio_command('prepare',:'business','00000000-0000-4000-8000-00000000ab03');
insert into storage.objects(bucket_id,name,metadata)
select 'business-portfolio',storage_path,'{"size":100,"mimetype":"image/webp"}'
from public.portfolio_items where business_id=:'business';
select public.portfolio_command('finalize',:'business','00000000-0000-4000-8000-00000000ab03');
select '[{"id":"00000000-0000-4000-8000-00000000ab03","kind":"portfolio"}]'::jsonb as images \gset

select public.publish_work_post_composition(:'business','00000000-0000-4000-8000-00000000ab04','Primeira versão','Texto',:'images');
select test.assert_true((select status='published' from public.work_posts where id='00000000-0000-4000-8000-00000000ab04'),'publicação profissional direta');
select published_at from public.work_posts where id='00000000-0000-4000-8000-00000000ab04' \gset
select public.publish_work_post_composition(:'business','00000000-0000-4000-8000-00000000ab04','Segunda versão','Texto',:'images');
select test.expect_error(format('select public.publish_work_post_composition(%L,%L,%L,%L,%L)',
  :'business','00000000-0000-4000-8000-00000000ab04','Versão inválida','Texto','[]'),'22023','edição inválida não muda publicação');
select test.assert_true((select status='published' and title='Segunda versão' and published_at=:'published_at'
 from public.work_posts where id='00000000-0000-4000-8000-00000000ab04'),'edição profissional continua publicada com a mesma data');

select public.personal_post_command('prepare','00000000-0000-4000-8000-00000000ab05','{"photoId":"00000000-0000-4000-8000-00000000ab06","bytes":100}');
insert into storage.objects(bucket_id,name,metadata)
select 'personal-posts',storage_path,'{"size":100,"mimetype":"image/webp"}'
from public.personal_post_images where post_id='00000000-0000-4000-8000-00000000ab05';
select public.personal_post_command('finalize','00000000-0000-4000-8000-00000000ab05','{"photoId":"00000000-0000-4000-8000-00000000ab06"}');
select public.save_personal_post_and_publish('00000000-0000-4000-8000-00000000ab05','{"title":"Publicação pessoal","imageIds":["00000000-0000-4000-8000-00000000ab06"]}');
select test.assert_true((select status='published' from public.personal_posts where id='00000000-0000-4000-8000-00000000ab05'),'publicação pessoal direta');

set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ab02';
select test.expect_error(format('select public.publish_work_post_composition(%L,%L,%L,%L,%L)',
  :'business','00000000-0000-4000-8000-00000000ab04','Outro usuário','Texto',:'images'),'42501','edição profissional restrita ao titular');
set local role anon;
select test.assert_true((select status='published' and title='Segunda versão' from public.work_posts where id='00000000-0000-4000-8000-00000000ab04'),'visitante lê a edição publicada');
select test.assert_true((select status='published' from public.personal_posts where id='00000000-0000-4000-8000-00000000ab05'),'visitante lê a publicação pessoal');
rollback;
