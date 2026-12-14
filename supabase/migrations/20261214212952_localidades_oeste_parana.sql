begin;
set local lock_timeout = '5s';

-- O catálogo representa opções de localização. Lovat é distrito de Umuarama/PR
-- (IBGE 412810415) e tem uma opção própria sem alterar o registro do município.
insert into public.cities (id, name, state_code, slug, active)
select candidate.id, candidate.name, 'PR', candidate.id, true
from (values
  ('cruzeiro-do-oeste-pr', 'Cruzeiro do Oeste'),
  ('lovat-pr', 'Lovat'),
  ('tuneiras-do-oeste-pr', 'Tuneiras do Oeste')
) as candidate(id, name)
where not exists (
  select 1
  from public.cities existing
  where existing.state_code = 'PR'
    and lower(existing.name) = lower(candidate.name)
)
on conflict do nothing;

commit;
