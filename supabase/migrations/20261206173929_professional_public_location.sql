begin;
set local lock_timeout = '5s';

-- Keep cadastral records, attendance settings and service-area cities separate.
-- The existing writer, grants, row locks, versioning and consent audit stay in place.
create or replace function private.team_location_read(target_business uuid, owner_view boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  location jsonb;
  members jsonb;
  company boolean;
begin
  if owner_view then
    if not private.can_manage_business(target_business) then
      raise exception 'Owner required' using errcode = '42501';
    end if;
  elsif not private.business_is_public(target_business) then
    return jsonb_build_object('location', null, 'members', '[]'::jsonb);
  end if;

  select type = 'empresa' into company from public.businesses where id = target_business;

  select jsonb_build_object('mode', l.mode, 'public_address', consent.allowed)
    || case when owner_view then jsonb_build_object('business_id', l.business_id, 'version', l.version) else '{}'::jsonb end
    || case when owner_view or consent.allowed then jsonb_build_object(
      'postal_code', l.postal_code, 'street', l.street, 'number', l.number,
      'neighborhood', l.neighborhood, 'complement', l.complement,
      'city_id', l.city_id, 'city', c.name, 'state', c.state_code,
      'country', case when c.id is null then null when c.state_code = 'PY' then 'PY' else 'BR' end
    ) else '{}'::jsonb end
  into location
  from public.business_locations l
  left join public.cities c on c.id = l.city_id
  cross join lateral (select l.public_address and l.mode in ('physical', 'both')
    and l.confirmed_by is not null and l.confirmed_at is not null and c.id is not null as allowed) consent
  where l.business_id = target_business;

  select coalesce(jsonb_agg(to_jsonb(m) - 'consent_by' - 'consent_at' - 'deleted_at' - 'created_at' - 'updated_at'
    order by m.position, m.id), '[]') into members
  from public.business_team_members m
  where m.business_id = target_business and company and m.deleted_at is null and (owner_view or m.active);

  return jsonb_build_object('location', location, 'members', members);
end;
$$;

notify pgrst, 'reload schema';
commit;
