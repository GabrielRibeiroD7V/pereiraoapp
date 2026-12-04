begin;
select test.assert_true((select count(*) = 9 from public.cities where active and id in (
  'japora-ms', 'tacuru-ms', 'francisco-alves-pr', 'ipora-pr', 'marechal-candido-rondon-pr',
  'mercedes-pr', 'umuarama-pr', 'la-paloma-del-espiritu-santo-py', 'salto-del-guaira-py'
)),'border cities: all nine new cities are active');
select test.assert_true((select count(*) = 2 from public.cities where state_code = 'PY' and active),'border cities: both Paraguayan cities are active');

insert into auth.users(id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000a711','regional-border@example.invalid',now());
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000a711';
select public.create_business('Prestador da fronteira','fronteira-catalogo-fixture','autonomo','salto-del-guaira-py') as bid \gset
reset role;
update public.businesses set whatsapp='595981234567',category_id='climatizacao' where id=:'bid';
insert into public.business_service_areas(business_id,city_id) values (:'bid','guaira-pr'),(:'bid','salto-del-guaira-py') on conflict do nothing;
insert into public.business_locations(business_id,postal_code,city_id) values (:'bid','140101','salto-del-guaira-py');
select test.expect_error(format('update public.business_locations set postal_code=%L where business_id=%L','79980000',:'bid'),'23514','border cities: Paraguayan location rejects Brazilian postal code');
select test.expect_error(format('update public.business_locations set city_id=%L where business_id=%L','guaira-pr',:'bid'),'23514','border cities: Brazilian location still requires Brazilian postal code');
set local role authenticated;
select public.save_business_working_hours(:'bid',true,'America/Asuncion','[[],[{"start":"08:00","end":"16:00"}],[],[],[],[],[]]',false,null);
select public.owner_business_command(:'bid','publish','draft');
set local role anon;
set local request.jwt.claim.sub='';
select test.assert_true((select count(*) = 1 from public.search_public_businesses('','climatizacao','salto-del-guaira-py','',1)),'border cities: find provider in Paraguay');
select test.assert_true((select count(*) = 1 from public.search_public_businesses('','climatizacao','guaira-pr','',1)),'border cities: same provider serves Brazil');
select test.assert_true((select timezone='America/Asuncion' from public.business_working_hours where business_id=:'bid'),'border cities: Paraguayan hours available publicly');
rollback;
