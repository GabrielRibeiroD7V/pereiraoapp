begin;
set local role anon;
select test.assert_true((
  select array_agg(id order by name) = array['cruzeiro-do-oeste-pr', 'lovat-pr', 'tuneiras-do-oeste-pr']
  from public.cities where active and state_code = 'PR'
    and lower(name) in ('cruzeiro do oeste', 'lovat', 'tuneiras do oeste')
), 'oeste PR: catálogo público em ordem alfabética e sem duplicatas após reaplicar');
select test.assert_true(exists (
  select 1 from public.cities where id = 'umuarama-pr' and name = 'Umuarama' and state_code = 'PR' and active
), 'oeste PR: município de Umuarama preservado');
reset role;

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000c191', 'oeste-pr-fixture@example.invalid', now()),
  ('00000000-0000-4000-8000-00000000c192', 'admin-oeste-pr-fixture@example.invalid', now());
insert into private.platform_admins (user_id) values ('00000000-0000-4000-8000-00000000c192');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000c191';
select public.create_business('Prestador Amostra Oeste PR', 'amostra-oeste-pr', 'autonomo', 'lovat-pr') as business_id \gset
reset role;
update public.businesses set whatsapp = '5544991234567', category_id = 'eletrica' where id = :'business_id';
insert into public.business_service_areas (business_id, city_id) values
  (:'business_id', 'cruzeiro-do-oeste-pr'), (:'business_id', 'lovat-pr'), (:'business_id', 'tuneiras-do-oeste-pr')
on conflict do nothing;
insert into public.services (business_id, category_id, name, active)
values (:'business_id', 'eletrica', 'Manutenção Amostra Oeste PR', true);

set local role authenticated;
select public.owner_business_command(:'business_id', 'publish', 'draft');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000c192';
select test.assert_true((
  public.admin_review_catalog(:'business_id')->'originCity' @> '{"id":"lovat-pr","name":"Lovat","stateCode":"PR"}'
  and public.admin_review_catalog(:'business_id')->'serviceCities' @>
    '[{"id":"cruzeiro-do-oeste-pr"},{"id":"lovat-pr"},{"id":"tuneiras-do-oeste-pr"}]'
), 'oeste PR: revisão administrativa lê origem e atendimento');
set local role anon;
set local request.jwt.claim.sub = '';
select test.assert_true((
  select bool_and(
    jsonb_array_length(public.search_discovery('amostra oeste pr', city, '', '', 'provider', 1, '')) = 1
    and jsonb_array_length(public.search_discovery('amostra oeste pr', city, '', '', 'service', 1, '')) = 1
  )
  from unnest(array['cruzeiro-do-oeste-pr', 'lovat-pr', 'tuneiras-do-oeste-pr']) city
), 'oeste PR: cada localidade encontra o profissional e o serviço publicados');
select test.assert_true(
  jsonb_array_length(public.search_discovery('amostra oeste pr', 'umuarama-pr', '', '', 'provider', 1, '')) = 0,
  'oeste PR: filtro de Lovat é independente do filtro de Umuarama'
);
rollback;
