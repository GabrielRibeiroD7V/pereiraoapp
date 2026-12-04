begin;
set local lock_timeout = '5s';

insert into public.cities (id, name, state_code, slug, active)
select candidate.id, candidate.name, candidate.state_code, candidate.id, true
from (values
  ('japora-ms', 'Japorã', 'MS'),
  ('tacuru-ms', 'Tacuru', 'MS'),
  ('francisco-alves-pr', 'Francisco Alves', 'PR'),
  ('ipora-pr', 'Iporã', 'PR'),
  ('marechal-candido-rondon-pr', 'Marechal Cândido Rondon', 'PR'),
  ('mercedes-pr', 'Mercedes', 'PR'),
  ('umuarama-pr', 'Umuarama', 'PR'),
  ('la-paloma-del-espiritu-santo-py', 'La Paloma del Espíritu Santo', 'PY'),
  ('salto-del-guaira-py', 'Salto del Guairá', 'PY')
) as candidate(id, name, state_code)
where not exists (
  select 1 from public.cities existing
  where existing.id = candidate.id or existing.slug = candidate.id
    or (lower(existing.name) = lower(candidate.name) and existing.state_code = candidate.state_code)
)
on conflict do nothing;

alter table public.business_working_hours
  drop constraint business_working_hours_timezone_check,
  add constraint business_working_hours_timezone_check
    check (timezone in ('America/Campo_Grande', 'America/Sao_Paulo', 'America/Asuncion'));

alter table public.business_locations
  drop constraint business_locations_postal_code_check,
  add constraint business_locations_postal_code_check
    check (postal_code = '' or postal_code ~ '^([0-9]{6}|[0-9]{8})$');

create function private.validate_location_postal_code() returns trigger
language plpgsql set search_path = '' as $$
declare
  region text;
begin
  if new.postal_code = '' then
    return new;
  end if;

  select state_code into region from public.cities where id = new.city_id;
  if (region = 'PY' and new.postal_code !~ '^[0-9]{6}$')
    or (region is distinct from 'PY' and new.postal_code !~ '^[0-9]{8}$') then
    raise exception 'Postal code does not match the address region' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_location_postal_code() from public, anon, authenticated;

create trigger validate_location_postal_code
  before insert or update of postal_code, city_id on public.business_locations
  for each row execute function private.validate_location_postal_code();

commit;
