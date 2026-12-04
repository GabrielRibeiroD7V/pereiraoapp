begin;
insert into auth.users(id,email_confirmed_at) values('00000000-0000-4000-8000-000000009811',now());
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000009811';
select public.create_business('Treinador sintético','treinador-beach-fixture','autonomo','mundo-novo-ms') as bid \gset
select public.offer_command(:'bid','00000000-0000-4000-8000-000000009812','save','{"kind":"service","name":"Aula de beach tennis","areaId":"treinador-beach-tennis","activityIds":["aulas-beach-tennis"],"pricingType":"fixed","priceCents":8000,"active":true}');
reset role;
update public.businesses set status='published',category_id='treinador-beach-tennis' where id=:'bid';
set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true(exists (select 1 from public.categories where id='treinador-beach-tennis' and active),'coach category is public');
select test.assert_true(exists (select 1 from jsonb_array_elements(public.search_unified('beach','mundo-novo-ms','treinador-beach-tennis','service')) as r(item) where item->>'id'='00000000-0000-4000-8000-000000009812' and (item->>'price_amount_cents')::int=8000),'published lesson is a service and exposes its fixed price');
rollback;
