begin;
set local lock_timeout = '5s';
insert into public.categories (id, name)
values ('treinador-beach-tennis', 'Treinador de Beach Tennis') on conflict (id) do nothing;
insert into public.offer_areas (id, name)
values ('treinador-beach-tennis', 'Treinador de Beach Tennis') on conflict (id) do nothing;
insert into public.offer_activities (id, name, kind, terms)
values ('aulas-beach-tennis', 'Aulas de beach tennis', 'service', 'treinador treino aula aulas beach tennis tenis de praia')
on conflict (id) do nothing;
insert into public.offer_activity_areas (activity_id, area_id)
values ('aulas-beach-tennis', 'treinador-beach-tennis') on conflict do nothing;
commit;
