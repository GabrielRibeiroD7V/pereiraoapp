begin;
insert into auth.users(id,email_confirmed_at) values ('00000000-0000-4000-8000-00000000b811', now());

-- O endereço da empresa é em MS, mas o atendimento cobre duas cidades no PR e uma no Paraguai.
insert into public.businesses(type,name,slug,city_id,category_id,status,whatsapp)
values ('empresa','Elétrica Fronteira Local','eletrica-fronteira-local','mundo-novo-ms','eletrica','published','5567991234567')
returning id as company \gset
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('autonomo','Elétrica Fronteira Rascunho','eletrica-fronteira-rascunho','mundo-novo-ms','eletrica','draft')
returning id as draft \gset
insert into public.businesses(type,name,slug,city_id,category_id,status)
values ('autonomo','Elétrica Fronteira Oculta','eletrica-fronteira-oculta','mundo-novo-ms','eletrica','unpublished')
returning id as hidden \gset
insert into public.business_members(business_id,user_id,role)
select id ,'00000000-0000-4000-8000-00000000b811','owner'
from public.businesses where id in (:'company', :'draft', :'hidden');
insert into public.business_service_areas(business_id,city_id)
values (:'company','guaira-pr'),(:'company','terra-roxa-pr'),(:'company','salto-del-guaira-py'),
       (:'draft','guaira-pr'),(:'hidden','guaira-pr')
on conflict do nothing;

insert into public.services(business_id,category_id,name,active)
values (:'company','eletrica','Instalação de painéis',true),
       (:'company','eletrica','Instalação oculta',false),
       (:'draft','eletrica','Instalação em rascunho',true);
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000b811';
select public.offer_command(:'company',gen_random_uuid(),'save',
  '{"kind":"product","name":"Tinta acrílica","areaId":"pintura","activityIds":["tintas"],"pricingType":"quote","active":true}');
select public.offer_command(:'company',gen_random_uuid(),'save',
  '{"kind":"service","name":"Instalação de câmeras","areaId":"seguranca-eletronica","activityIds":["cameras"],"pricingType":"quote","active":true}');
select test.assert_true(jsonb_array_length(public.search_discovery('fronteira','todas','PR','eletrica','provider',1,'')) = 1,
  'authenticated owner cannot see draft or unpublished profile through public search');
reset role;
set local request.jwt.claim.sub='';
set local role anon;
select test.assert_true(jsonb_array_length(public.search_discovery('eletri','todas','PR','eletrica','provider',1,'empresa')) = 1,
  'region matches a served city, deduplicates providers and matches category prefix');
select test.assert_true((public.search_discovery('fronteira','todas','PY','','provider',1,'')->0->'provider'->>'city_state') = 'MS',
  'Paraguayan attendance includes company card with its actual registered city');
select test.assert_true((public.search_discovery('fronteira','todas','PY','','provider',1,'')->0->'provider'->>'type') = 'empresa',
  'company card includes provider type');
select test.assert_true(not (public.search_discovery('fronteira','todas','PY','','provider',1,'')->0 ?| array['user_id','owner_id','legal_name']),
  'only public profile fields are returned');
select test.assert_true(jsonb_array_length(public.search_discovery('fronteira','terra-roxa-pr','','','provider',1,'')) = 1,
  'exact city filter still finds providers headquartered elsewhere');
select test.assert_true(jsonb_array_length(public.search_discovery('fronteira','francisco-alves-pr','','','provider',1,'')) = 0,
  'exact city filter does not include the entire region');
select test.assert_true(jsonb_array_length(public.search_discovery('fronteira','todas','PR','','provider',1,'autonomo')) = 0,
  'company is excluded from independent professional filter');
select test.assert_true(jsonb_array_length(public.search_discovery('instala','todas','PR','','service',1,'')) = 2,
  'active legacy and current service, excluding inactive and draft services');
select test.assert_true(jsonb_array_length(public.search_discovery('tinta','todas','PR','pintura','product',1,'')) = 1,
  'product remains searchable in its own result kind');
select test.assert_true(jsonb_array_length(public.search_discovery('tinta','todas','PR','pintura','service',1,'')) = 0,
  'products do not appear in service search');
select test.assert_true(jsonb_array_length(public.search_discovery('fronteira','todas','PR','','provider',2,'')) = 0,
  'matched records are filtered before applying the page offset');
reset role;
with inserted as (
  insert into public.businesses(type,name,slug,city_id,status)
  select 'autonomo', 'Ensaio Paginado ' || lpad(i::text, 2, '0'),
    'ensaio-paginado-' || i, 'mundo-novo-ms', 'published'
  from generate_series(1,23) i
  returning id
)
insert into public.business_members(business_id,user_id,role)
select id, '00000000-0000-4000-8000-00000000b811', 'owner' from inserted;
insert into public.business_service_areas(business_id,city_id)
select b.id, cities.city_id from public.businesses b
cross join (values ('guaira-pr'), ('terra-roxa-pr')) cities(city_id)
where b.slug like 'ensaio-paginado-%';
set local role anon;
select test.assert_true(
  jsonb_array_length(public.search_discovery('ensaio paginado','todas','PR','','provider',1,'')) = 21
  and jsonb_array_length(public.search_discovery('ensaio paginado','todas','PR','','provider',2,'')) = 3,
  'regional pagination counts unique providers and returns a next-page sentinel');
select test.assert_true(
  public.search_discovery('ensaio paginado','todas','PR','','provider',2,'')->0->>'title' = 'Ensaio Paginado 21',
  'page two starts after the first twenty in deterministic order');
select test.expect_error($q$select public.search_discovery('','todas','invalid','','',1,'')$q$,'22023','region syntax is validated');
rollback;
