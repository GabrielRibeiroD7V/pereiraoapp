-- Persist one private address written by the previous RPC across the migration.
insert into auth.users(id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-000000187001','location-owner@example.invalid',now()),
  ('00000000-0000-4000-8000-000000187002','location-other@example.invalid',now());
set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000187001';
select public.create_business('Location fixture','location-fixture','autonomo','mundo-novo-ms') as profile \gset
select public.business_team_location_command(:'profile','location',
  '{"mode":"physical","street":"Rua Privada","number":"12","neighborhood":"Centro","postal_code":"79980000","city_id":"mundo-novo-ms","version":0}');
reset role;
update public.businesses set status='published' where id=:'profile';
