begin;
insert into auth.users(id,email_confirmed_at)
values ('00000000-0000-4000-8000-00000000b831',now()), ('00000000-0000-4000-8000-00000000b832',now());
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('empresa','Estúdio de teste','estudio-publicacao-servico','mundo-novo-ms','comunicacao-visual','published') returning id as studio \gset
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('autonomo','Salão de teste','salao-publicacao-servico','mundo-novo-ms','beleza-estetica','published') returning id as barber \gset
insert into public.business_members(business_id,user_id,role)
values (:'studio','00000000-0000-4000-8000-00000000b831','owner'),
       (:'barber','00000000-0000-4000-8000-00000000b832','owner');
insert into public.services(business_id,category_id,name,pricing_type,price_amount_cents,active)
values (:'barber','beleza-estetica','Barba na tesoura','fixed',3000,true);
select gen_random_uuid() as photo, gen_random_uuid() as service, gen_random_uuid() as post, gen_random_uuid() as post_service \gset

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b831';
select public.portfolio_command('prepare',:'studio',:'photo');
select test.expect_error(format('select public.publish_work_service(%L,%L,%L,''Placa de teste'',''quote'',null,''photo'','''')', :'studio', :'photo', :'service'),'42501','foto pendente não gera serviço');
insert into storage.objects(bucket_id,name,metadata)
select 'business-portfolio',storage_path,'{"size":100,"mimetype":"image/webp"}'::jsonb from public.portfolio_items where id=:'photo';
select public.portfolio_command('finalize',:'studio',:'photo');
select public.publish_work_service(:'studio',:'photo',:'service','Placa de teste','quote',null,'photo','Placa');
select public.publish_work_service(:'studio',:'photo',:'service','Placa de teste','quote',null,'photo','Placa');
select test.assert_true((select count(*)=1 from public.services where business_id=:'studio'),'retentativa sem duplicar o serviço');
select test.assert_true((select service_id=:'service'::uuid from public.portfolio_items where id=:'photo'),'foto associada ao serviço');

select public.work_post_command('save',:'studio',:'post','Trabalho publicado','Placa',array[:'photo']::uuid[]);
select public.work_post_command('publish',:'studio',:'post');
select public.publish_work_service(:'studio',:'post',:'post_service','Impressão de teste','fixed',5500,'post','');
select test.assert_true((public.get_post_offer('professional',:'post')->>'id')::uuid=:'post_service'::uuid,'post associado ao novo serviço');
reset role;

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b832';
select test.expect_error(format('select public.publish_work_service(%L,%L,gen_random_uuid(),''Atalho'',''quote'',null,''photo'','''')', :'studio', :'photo'),'42501','terceiros não cadastram serviço');
reset role;

set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true(
  exists (select 1 from jsonb_array_elements(public.search_discovery('','todas','','comunicacao-visual','service',1,'')) o
    where o->>'id'=:'service' and o#>>'{service_card,portfolio_path}' like '%/portfolio/%')
  and not exists (select 1 from jsonb_array_elements(public.search_discovery('','todas','','comunicacao-visual','service',1,'')) o where o->>'title'='Barba na tesoura'),
  'Comunicação Visual retorna o serviço com foto e exclui serviços de barbearia');
select test.assert_true(
  exists (select 1 from jsonb_array_elements(public.offers_query(target_business=>:'studio')) o
    where o->>'id'=:'post_service' and (o->>'price_amount_cents')::int=5500 and o->>'portfolio_path' like '%/portfolio/%'),
  'preço fixo e foto da publicação ficam públicos');
rollback;
