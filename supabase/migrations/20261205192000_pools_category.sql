begin;
set local lock_timeout = '5s';

insert into public.categories (id, name)
values ('piscinas', 'Piscinas')
on conflict (id) do nothing;

insert into public.offer_areas (id, name)
values ('piscinas', 'Piscinas')
on conflict (id) do nothing;

insert into public.offer_activities (id, name, kind, terms) values
  ('instalacao-piscinas', 'Construção e instalação de piscinas', 'service', 'piscina piscinas construir instalação instalar fibra vinil alvenaria'),
  ('limpeza-piscinas', 'Limpeza e tratamento de piscinas', 'service', 'piscina piscinas piscineiro limpeza tratamento agua aspiração cloro'),
  ('manutencao-piscinas', 'Manutenção e reparo de piscinas', 'service', 'piscina piscinas manutenção reparo conserto vazamento bomba filtro impermeabilização')
on conflict (id) do nothing;

insert into public.offer_activity_areas (activity_id, area_id) values
  ('instalacao-piscinas', 'piscinas'),
  ('limpeza-piscinas', 'piscinas'),
  ('manutencao-piscinas', 'piscinas')
on conflict do nothing;

commit;
