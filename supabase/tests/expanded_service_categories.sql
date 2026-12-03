begin;
set local role anon;

select test.assert_true(
  (select count(*) = 23 from public.categories where active),
  'catalog: 23 active categories'
);
select test.assert_true(
  (select count(*) = 7 from public.offer_areas where active and id in (
    'comunicacao-visual', 'servicos-juridicos', 'pets', 'fretes-mudancas',
    'conserto-eletrodomesticos', 'comida-encomenda', 'costura-ajustes'
  )),
  'catalog: all new cards have public service areas'
);
select test.assert_true(
  (select count(*) = 2 from public.offer_activity_areas
    where area_id = 'servicos-juridicos' and activity_id in ('advogados','escritorios-advocacia')),
  'catalog: legal area exposes lawyers and law firms'
);
select test.assert_true(
  exists(select 1 from public.offer_activity_areas where activity_id = 'barbearia' and area_id = 'beleza-estetica')
  and exists(select 1 from public.offer_activity_areas where activity_id = 'engenharia-civil-projetos' and area_id = 'construcao'),
  'catalog: barbers and engineers are linked to existing cards'
);

rollback;
