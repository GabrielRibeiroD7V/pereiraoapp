begin;
select id as profile from public.businesses where slug='location-fixture' \gset
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location' =
  '{"mode":"physical","public_address":false}'::jsonb,'location: existing private address stays private after migration');
select test.expect_error('select * from public.business_locations','42501','location: direct anon table denied');
select test.expect_error('select * from public.business_details','42501','location: no access to cadastral records');
select test.expect_error(format('select public.business_team_location(%L,true)',:'profile'),'42501','location: visitor cannot request owner projection');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000187002';
select test.assert_true(not exists(select from public.business_locations where business_id=:'profile'),'location: another account sees no private row');
select test.expect_error(format('select public.business_team_location(%L,true)',:'profile'),'42501','location: another account cannot request private location');
select test.expect_error(format('select public.business_team_location_command(%L,''location'',''{}'')',:'profile'),'42501','location: another account cannot change consent');
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000187001';
select test.assert_true(public.business_team_location(:'profile',true)->'location'->>'street'='Rua Privada','location: existing address remains editable');
select test.expect_error('update public.business_locations set public_address=true','42501','location: owner must use audited command');
select public.business_team_location_command(:'profile','location',
  '{"mode":"physical","street":"Rua Pública","number":"12","neighborhood":"Centro","postal_code":"79980000","city_id":"mundo-novo-ms","public_address":true,"version":1}');
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location' =
  '{"mode":"physical","street":"Rua Pública","number":"12","neighborhood":"Centro","complement":"","postal_code":"79980000","city_id":"mundo-novo-ms","city":"Mundo Novo","state":"MS","country":"BR","public_address":true}'::jsonb,
  'location: Brazil publicly exposes only the allowed fields');
set local role authenticated;
select test.expect_error(format('select public.business_team_location_command(%L,''location'',''{"mode":"home","version":1}'')',:'profile'),'40001','location: stale write denied');
select public.business_team_location_command(:'profile','location',
  '{"mode":"both","street":"Avenida Pública","number":"13","neighborhood":"Centro","postal_code":"140101","city_id":"salto-del-guaira-py","public_address":true,"version":2}');
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location'->>'country'='PY'
  and public.business_team_location(:'profile',false)->'location'->>'mode'='both','location: Paraguay supports both modalities');
reset role;
update public.businesses set status='draft' where id=:'profile';
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location'='null'::jsonb,'location: unpublished profile hides approved address');
reset role;
update public.businesses set status='published' where id=:'profile';
set local role authenticated;
select public.business_team_location_command(:'profile','location',
  '{"mode":"both","street":"Avenida Pública","number":"13","neighborhood":"Centro","postal_code":"140101","city_id":"salto-del-guaira-py","public_address":false,"version":3}');
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location' =
  '{"mode":"both","public_address":false}'::jsonb,'location: revoking consent removes all address fields immediately');
set local role authenticated;
select public.business_team_location_command(:'profile','location','{"mode":"home","version":4}');
select test.assert_true(public.business_team_location(:'profile',true)->'location'->>'street'='','location: clearing saves no street');
set local role anon;
select test.assert_true(public.business_team_location(:'profile',false)->'location' =
  '{"mode":"home","public_address":false}'::jsonb,'location: mobile-only has no public address');
reset role;
rollback;
