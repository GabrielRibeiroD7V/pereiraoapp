begin;
select test.assert_true(exists (select 1 from public.categories where id='piscinas' and active),'pools: category active');
select test.assert_true((select count(*)=3 from public.offer_activity_areas where area_id='piscinas'),'pools: three service activities');
insert into auth.users(id,email_confirmed_at) values ('00000000-0000-4000-8000-000000007201',now());
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000007201';
select public.create_business('Piscineiro sintético','piscineiro-fixture','autonomo','mundo-novo-ms') as bid \gset
select public.offer_command(:'bid','00000000-0000-4000-8000-000000007202','save','{"kind":"service","name":"Tratamento semanal","areaId":"piscinas","activityIds":["limpeza-piscinas"],"pricingType":"quote","active":true}');
reset role;
update public.businesses set status='published',category_id='piscinas' where id=:'bid';
set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true(exists (
  select 1 from jsonb_array_elements(public.search_discovery('piscina','mundo-novo-ms','','piscinas','service',1,'')) as r(item)
  where item->>'id'='00000000-0000-4000-8000-000000007202'
),'pools: public search matches a declared pool activity');
rollback;
