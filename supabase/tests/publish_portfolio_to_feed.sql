begin;
insert into auth.users(id,email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000b841',now()),('00000000-0000-4000-8000-00000000b842',now());
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('empresa','Autor antigo','autor-antigo-feed-teste','mundo-novo-ms','comunicacao-visual','published') returning id as older \gset
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('autonomo','Autor recente','autor-recente-feed-teste','mundo-novo-ms','beleza-estetica','published') returning id as newer \gset
insert into public.business_members(business_id,user_id,role) values
  (:'older','00000000-0000-4000-8000-00000000b841','owner'),
  (:'newer','00000000-0000-4000-8000-00000000b842','owner');
select gen_random_uuid() as older_photo,gen_random_uuid() as newer_photo,gen_random_uuid() as linked_service \gset

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b841';
select public.portfolio_command('prepare',:'older',:'older_photo');
insert into storage.objects(bucket_id,name,metadata)
select 'business-portfolio',storage_path,'{"size":100,"mimetype":"image/webp"}'::jsonb from public.portfolio_items where id=:'older_photo';
select public.portfolio_command('finalize',:'older',:'older_photo');
select public.publish_work_service(:'older',:'older_photo',:'linked_service','Placa demonstrativa','quote',null,'photo','Placa');
select test.assert_true(not exists(select 1 from public.work_posts where id=:'older_photo'),'foto não cria uma publicação separada');
select test.assert_true(
 exists(select 1 from jsonb_array_elements(public.publication_feed()->'items') p
   where p->>'id'=:'older_photo' and p->>'portfolioUrl' like '%/fotos/%' and p#>>'{service,name}'='Placa demonstrativa'
     and p#>>'{service,pricingType}'='quote'),
 'foto pública do portfólio aparece no feed com o serviço mesmo sem post');
select public.publish_portfolio_to_feed(:'older',:'older_photo','Primeiro trabalho');
select test.assert_true((public.get_post_offer('professional',:'older_photo')->>'id')=:'linked_service','serviço ligado à publicação');
select published_at::text as original_time from public.work_posts where id=:'older_photo' \gset
select public.publish_portfolio_to_feed(:'older',:'older_photo','Retentativa não altera o título');
select test.assert_true((select title='Primeiro trabalho' and published_at=:'original_time'::timestamptz from public.work_posts where id=:'older_photo'),'retentativa não duplica nem sobe a publicação');
reset role;

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b842';
select test.expect_error(format('select public.publish_portfolio_to_feed(%L,%L,''Atalho'')',:'older',:'older_photo'),'42501','terceiros não publicam em nome do dono');
select public.portfolio_command('prepare',:'newer',:'newer_photo');
insert into storage.objects(bucket_id,name,metadata)
select 'business-portfolio',storage_path,'{"size":100,"mimetype":"image/webp"}'::jsonb from public.portfolio_items where id=:'newer_photo';
select public.portfolio_command('finalize',:'newer',:'newer_photo');
select public.publish_portfolio_to_feed(:'newer',:'newer_photo','Segundo trabalho');
insert into public.services(id,business_id,category_id,name,pricing_type,price_amount_cents,active)
values ('00000000-0000-4000-8000-00000000b849',:'newer','beleza-estetica','Serviço sem fotografia','fixed',4567,true);
reset role;

set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true(
 (select array_agg(entry->>'id' order by position)
  from jsonb_array_elements(public.publication_feed()->'items') with ordinality as feed(entry, position)
  where entry->>'id' in (:'newer_photo',:'older_photo')) = array[:'newer_photo',:'older_photo']::text[],
 'feed põe o segundo autor antes do primeiro pela data de publicação');
select test.assert_true(
 (select count(*) from jsonb_array_elements(public.publication_feed()->'items') entry
   where entry->>'id'=:'older_photo')=1
 and exists(select 1 from jsonb_array_elements(public.publication_feed()->'items') entry
   where entry->>'id'=:'older_photo' and entry->>'portfolioUrl' is null and entry#>>'{service,name}'='Placa demonstrativa'),
 'post público com uma foto do portfólio é exibido uma vez e conserva o serviço');
select test.assert_true(
  exists(select 1 from jsonb_array_elements(public.publication_feed()->'items') entry
    where entry->>'title'='Serviço sem fotografia' and entry->>'standaloneService'='legacy' and (entry#>>'{service,priceCents}')::int=4567)
  and not exists(select 1 from jsonb_array_elements(public.publication_feed()->'items') entry
    where entry->>'title'='Placa demonstrativa' and entry->>'standaloneService' is not null),
 'serviço avulso aparece com preço e serviço vinculado aparece apenas junto do trabalho');
rollback;
