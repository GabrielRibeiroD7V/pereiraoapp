begin;
set local lock_timeout = '5s';

insert into public.categories (id, name)
values ('funilaria-pintura-automotiva', 'Funilaria e pintura automotiva')
on conflict (id) do nothing;

insert into public.offer_areas (id, name)
values ('funilaria-pintura-automotiva', 'Funilaria e pintura automotiva')
on conflict (id) do nothing;

insert into public.offer_activities (id, name, kind, terms) values
  ('funilaria-lataria', 'Funilaria e reparo de lataria', 'service', 'funilaria funileiro lanternagem latoaria lataria reparo carroceria amassado colisão'),
  ('pintura-retoque-automotivo', 'Pintura e retoque automotivo', 'service', 'pintura automotiva pintar carro retoque arranhão risco pintura veicular'),
  ('martelinho-de-ouro', 'Martelinho de ouro', 'service', 'martelinho de ouro remover amassados desamassar lataria')
on conflict (id) do nothing;

insert into public.offer_activity_areas (activity_id, area_id) values
  ('funilaria-lataria', 'funilaria-pintura-automotiva'),
  ('pintura-retoque-automotivo', 'funilaria-pintura-automotiva'),
  ('martelinho-de-ouro', 'funilaria-pintura-automotiva')
on conflict do nothing;

commit;
