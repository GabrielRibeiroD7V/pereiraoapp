begin;
insert into auth.users(id,email_confirmed_at) values ('00000000-0000-4000-8000-00000000b871',now());
insert into public.businesses(type,name,slug,city_id,category_id,status,whatsapp,instagram)
values ('empresa','Estúdio de etiquetas','estudio-etiquetas','mundo-novo-ms','comunicacao-visual','published','5567999990000','estudio.etiquetas')
returning id as studio \gset
insert into public.business_members(business_id,user_id,role)
values (:'studio','00000000-0000-4000-8000-00000000b871','owner');
select gen_random_uuid() as photo, gen_random_uuid() as service, gen_random_uuid() as alternate,
       gen_random_uuid() as other, gen_random_uuid() as inactive, gen_random_uuid() as fixed \gset

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b871';
select public.portfolio_command('prepare',:'studio',:'photo');
insert into storage.objects(bucket_id,name,metadata)
select 'business-portfolio',storage_path,'{"size":100,"mimetype":"image/webp"}'
from public.portfolio_items where id=:'photo';
select public.portfolio_command('finalize',:'studio',:'photo');
select public.publish_work_service(:'studio',:'photo',:'service','Etiquetas para caminhões','quote',null,'photo','Etiquetas');
select public.work_post_command('save',:'studio',:'alternate','Etiquetas para caminhão','',array[:'photo']::uuid[]);
select public.work_post_command('publish',:'studio',:'alternate');
select public.set_post_offer('professional',:'alternate',:'service','legacy');
select public.work_post_command('save',:'studio',:'other','Etiquetas especiais em vidro','',array[:'photo']::uuid[]);
select public.work_post_command('publish',:'studio',:'other');
select public.work_post_command('save',:'studio',:'inactive','Etiquetas inativas','',array[:'photo']::uuid[]);
select public.work_post_command('publish',:'studio',:'inactive');
select public.offer_command(:'studio',:'fixed','save',
  '{"kind":"service","name":"Etiquetas em relevo","areaId":"comunicacao-visual","activityIds":[],"pricingType":"fixed","priceCents":3300,"active":true}');
reset role;
insert into public.services(business_id,category_id,name,active)
values (:'studio','comunicacao-visual','Etiquetas inativas',false);
-- Enough project copies to fill a page before deduplication. None has an explicit link.
with posts as (
  insert into public.work_posts(id,business_id,title,status,published_at)
  select gen_random_uuid(), :'studio','Etiquetas para CAMINHÕES','published',now() from generate_series(1,22)
  returning id,business_id
)
insert into public.work_post_images(post_id,business_id,portfolio_item_id,sort_order)
select id,business_id,:'photo',0 from posts;

set local role anon;
set local request.jwt.claim.sub='';
select public.search_discovery('etiquetas','todas','','','',1,'') as search \gset
select test.assert_true((select count(*)=1 from jsonb_array_elements(:'search'::jsonb) r where r->>'id'=:'service')
  and not exists(select 1 from jsonb_array_elements(:'search'::jsonb) r
    where r->>'kind'='project' and (r->>'id'=:'alternate' or r->>'title'='Etiquetas para CAMINHÕES')),
  'search cards: explicit link and normalized title collapse to one service before pagination');
select test.assert_true(exists(select 1 from jsonb_array_elements(:'search'::jsonb) r
  where r->>'id'=:'service' and r->>'pricing_type'='quote' and r#>>'{service_card,whatsapp}'='5567999990000'
    and r#>>'{service_card,instagram}'='estudio.etiquetas' and r#>>'{service_card,portfolio_path}' is not null),
  'search cards: real quote, photo and public contacts preserved');
select test.assert_true(exists(select 1 from jsonb_array_elements(:'search'::jsonb) r
  where r->>'id'=:'fixed' and (r->>'price_amount_cents')::int=3300),
  'search cards: current service maintains fixed price');
select test.assert_true((select count(*)=2 from jsonb_array_elements(:'search'::jsonb) r
  where r->>'id' in (:'other',:'inactive') and r->>'kind'='project'),
  'search cards: standalone projects and projects with only inactive services remain visible');
select test.assert_true((select count(*)=2 from jsonb_array_elements(:'search'::jsonb) r
  where r->>'id' in (:'other',:'inactive') and r->>'pricing_type'='quote' and r#>>'{service_card,instagram}'='estudio.etiquetas'),
  'search cards: a professional project without a published price shows quote and public contacts');
select test.assert_true(jsonb_array_length(public.search_discovery('etiquetas','todas','','','',2,''))=0,
  'search cards: eliminated project copies never consume a later page');
select test.assert_true(exists(select 1 from jsonb_array_elements(public.search_discovery('etiquetas para caminhão','todas','','','project',1,'')) r
  where r->>'id'=:'alternate'), 'search cards: Projects tab still shows the original publication');
reset role;
insert into public.post_offer_links(work_post_id,offer_id) values (:'other',:'fixed');
set local role anon;
select test.assert_true(exists(select 1 from jsonb_array_elements(public.search_discovery('etiquetas especiais em vidro','todas','','','project',1,'')) r
  where r->>'id'=:'other' and (r->>'price_amount_cents')::int=3300),
  'search cards: linked fixed price is retained on the Projects tab');
select test.assert_true(exists(select 1 from jsonb_array_elements(public.search_discovery('etiquetas especiais em vidro','todas','','','',1,'')) r
  where r->>'id'=:'fixed' and (r->>'price_amount_cents')::int=3300),
  'search cards: service is discoverable by the original work title');
rollback;
