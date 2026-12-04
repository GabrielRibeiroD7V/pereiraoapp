begin;
select test.assert_true((select count(*) = 2 from public.categories where active and id in ('mecanica-automotivo','funilaria-pintura-automotiva')),'bodywork: separate active categories');
select test.assert_true((select count(*) = 3 from public.offer_activity_areas where area_id='funilaria-pintura-automotiva'),'bodywork: three selectable services');
insert into auth.users(id,email_confirmed_at) values ('00000000-0000-4000-8000-000000007101',now());
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000007101';
select public.create_business('Funileiro sintético','funileiro-fixture','autonomo','mundo-novo-ms') as bid \gset
select public.offer_command(:'bid','00000000-0000-4000-8000-000000007102','save','{"kind":"service","name":"Reparo da porta","areaId":"funilaria-pintura-automotiva","activityIds":["funilaria-lataria"],"pricingType":"quote","active":true}');
reset role;
update public.businesses set status='published',category_id='funilaria-pintura-automotiva' where id=:'bid';
set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true(exists (select 1 from jsonb_array_elements(public.search_unified('latari','mundo-novo-ms','funilaria-pintura-automotiva','service')) as r(item) where item->>'id'='00000000-0000-4000-8000-000000007102'),'bodywork: finds a service by declared activity prefix');
select test.assert_true(not exists (select 1 from jsonb_array_elements(public.search_unified('latari','mundo-novo-ms','mecanica-automotivo','service')) as r(item) where item->>'id'='00000000-0000-4000-8000-000000007102'),'bodywork: remains distinct from the mechanics area');
rollback;
