begin;
set local lock_timeout = '5s';

create function public.publish_work_service(
  target_business uuid, target_work uuid, target_service uuid,
  service_name text, service_pricing text, service_price integer,
  work_type text, photo_caption text
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  service_category text;
begin
  if not private.can_manage_business(target_business) then
    raise exception 'Business manager required' using errcode = '42501';
  end if;
  if work_type = 'photo' then
    perform 1 from public.portfolio_items
    where id = target_work and business_id = target_business and media_state = 'ready'
    for update;
  elsif work_type = 'post' then
    perform 1 from public.work_posts
    where id = target_work and business_id = target_business and status = 'published';
  else
    raise exception 'Invalid work type' using errcode = '22023';
  end if;
  if not found then
    raise exception 'Work unavailable' using errcode = '42501';
  end if;

  select category_id into strict service_category from public.businesses where id = target_business;
  insert into public.services (id, business_id, category_id, name, pricing_type, price_amount_cents, active)
  values (target_service, target_business, service_category, btrim(service_name), service_pricing, service_price, true)
  on conflict (id) do nothing;
  if not exists (
    select 1 from public.services where id = target_service and business_id = target_business
      and name = btrim(service_name) and pricing_type = service_pricing
      and price_amount_cents is not distinct from service_price and active
  ) then
    raise exception 'Service changed; reload before retrying' using errcode = '40001';
  end if;

  if work_type = 'photo' then
    update public.portfolio_items
    set caption = nullif(btrim(photo_caption), ''), service_id = target_service
    where id = target_work and business_id = target_business and media_state = 'ready';
    if not found then raise exception 'Photo unavailable' using errcode = '42501'; end if;
  else
    perform public.set_post_offer('professional', target_work, target_service, 'legacy');
  end if;
end;
$$;

revoke all on function public.publish_work_service(uuid, uuid, uuid, text, text, integer, text, text) from public, anon;
grant execute on function public.publish_work_service(uuid, uuid, uuid, text, text, integer, text, text) to authenticated;

create function private.service_work_cover(target_business uuid, target_service uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(
    (select p.storage_path from public.portfolio_items p
      where p.business_id = target_business and p.service_id = target_service and p.media_state = 'ready'
      order by p.sort_order, p.id limit 1),
    (select selected.storage_path
     from public.post_offer_links l
     join public.work_posts w on w.id = l.work_post_id and w.business_id = target_business
     cross join lateral (
       select photos.storage_path from (
         select p.storage_path, wp.sort_order from public.work_post_images wp
         join public.portfolio_items p on p.id = wp.portfolio_item_id and p.business_id = wp.business_id
         where wp.post_id = w.id and wp.business_id = target_business and p.media_state = 'ready'
         union all
         select p.storage_path, p.sort_order from public.work_post_photos p
         where p.post_id = w.id and p.business_id = target_business and p.selected and p.media_state = 'ready'
       ) photos order by photos.sort_order, photos.storage_path limit 1
     ) selected
     where l.service_id = target_service and private.work_post_is_public(w.id)
     order by w.published_at desc, w.id limit 1)
  )
$$;

revoke all on function private.service_work_cover(uuid, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.offers_query(target_business uuid DEFAULT NULL::uuid, target_offer uuid DEFAULT NULL::uuid, include_private boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if include_private and (target_business is null or not private.can_manage_business(target_business)) then raise exception 'Owner required' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at,q.id) from (
 select o.*,b.name author,b.slug,case when i.media_state='ready' then i.storage_path else null end image_path,
   case when o.source='legacy' then private.service_work_cover(o.business_id,o.id) end portfolio_path,
   b.whatsapp,b.instagram,coalesce(b.profile_avatar_path,b.avatar_path) avatar_path
 from private.offer_rows() o join public.businesses b on b.id=o.business_id left join public.offer_images i on i.id=o.image_id
 where (target_business is null or o.business_id=target_business) and (target_offer is null or o.id=target_offer)
 and (include_private or (o.active and private.business_is_public(o.business_id) and (o.source='legacy' or private.offer_public(o.id)))) limit 200) q),'[]'::jsonb);
end;$function$;

create or replace function public.search_discovery(
  p_query text, p_city text, p_region text, p_area text,
  p_kind text, p_page integer, p_provider_type text
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if char_length(p_query) > 200 or p_page not between 1 and 1000
    or p_kind not in ('', 'service', 'product', 'provider', 'project')
    or p_provider_type not in ('', 'autonomo', 'empresa')
    or p_region !~ '^([A-Z]{2})?$'
  then
    raise exception 'Invalid filters' using errcode = '22023';
  end if;

  return coalesce((
    with eligible as (
      select b.id, b.slug, b.name, b.description, b.category_id
      from public.businesses b
      where b.status = 'published' and private.business_is_public(b.id)
        and (p_provider_type = '' or b.type = p_provider_type)
        and (
          (p_city in ('', 'todas') and p_region = '')
          or exists (
            select 1 from public.business_service_areas a
            join public.cities c on c.id = a.city_id
            where a.business_id = b.id
              and (p_city in ('', 'todas') or a.city_id = p_city)
              and (p_region = '' or (c.active and c.state_code = p_region))
          )
        )
    ), category_matches as (
      select b.id from public.businesses b
      where p_area <> '' and exists (
        select 1 from public.categories c
        where c.id = p_area and c.active
          and (c.id = b.category_id or exists (
            select 1 from public.business_categories bc
            where bc.business_id = b.id and bc.category_id = c.id
          ))
      )
    ), offers as (
      select o.id, o.kind, o.source, o.name, o.description, o.business_id, o.pricing_type,
        o.price_amount_cents, b.name as author, private.offer_score(p_query, o.name, a.terms, o.description) as score
      from private.offer_rows() o
      join eligible b on b.id = o.business_id
      left join lateral (
        select string_agg(x.name || ' ' || x.terms, ' ') as terms
        from public.offer_activities x where x.id = any(o.activity_ids) and x.active
      ) a on true
      where (p_kind <> 'project' or p_area <> '')
        and (p_kind not in ('service', 'product') or o.kind = p_kind)
        and o.active and (o.source = 'legacy' or private.offer_public(o.id))
        and (p_area = '' or o.area_id = p_area or exists (
          select 1 from public.offer_activity_areas aa
          where aa.activity_id = any(o.activity_ids) and aa.area_id = p_area
        ))
    ), matching_offers as (
      select business_id, max(score) as best_score from offers
      where p_kind in ('', 'provider') or p_area <> ''
      group by business_id
    ), results as (
      select o.id, o.kind, o.name as title, o.description, o.author,
        '/ofertas/' || o.source || '/' || o.id::text as url,
        o.business_id, o.pricing_type, o.price_amount_cents, o.score
      from offers o where p_kind in ('', 'service', 'product')
      union all
      select b.id, 'provider', b.name, coalesce(b.description, ''), b.name, '/prestadores/' || b.slug,
        b.id, null, null, greatest(
          private.offer_score(p_query, b.name, concat_ws(' ', bp.profession, tags.terms), b.description),
          coalesce(o.best_score - 1, 0)
        )
      from eligible b
      left join matching_offers o on o.business_id = b.id
      left join public.business_presentations bp on bp.business_id = b.id
      left join lateral (
        select string_agg(ca.name || ' ' || ca.id, ' ') as terms
        from public.categories ca where ca.active and (
          ca.id = b.category_id or exists (
            select 1 from public.business_categories bc where bc.business_id = b.id and bc.category_id = ca.id
          )
        )
      ) tags on true
      where p_kind in ('', 'provider')
        and (p_area = '' or b.id in (select id from category_matches) or o.business_id is not null)
      union all
      select w.id, 'project', w.title, w.description, b.name, '/trabalhos/' || w.id::text,
        case when private.business_is_public(b.id) then b.id else null end, null, null,
        private.offer_score(p_query, w.title, '', w.description)
      from public.work_posts w join public.businesses b on b.id = w.business_id
      where p_kind in ('', 'project') and private.work_post_is_public(w.id)
        and (p_provider_type = '' or b.type = p_provider_type)
        and ((p_city in ('', 'todas') and p_region = '') or exists (select 1 from eligible e where e.id = b.id))
        and (p_area = '' or b.id in (select id from category_matches) or exists (
          select 1 from matching_offers o where o.business_id = b.id
        ))
      union all
      select p.id, 'project', p.title, p.description,
        coalesce(nullif(pr.display_name, ''), 'Pessoa no PEREIRÃO'), '/publicacoes/' || p.id::text,
        null::uuid, null, null, private.offer_score(p_query, p.title, '', p.description)
      from public.personal_posts p left join public.profiles pr on pr.id = p.author_id
      where p_kind in ('', 'project') and private.personal_post_public(p.id)
        and p_city in ('', 'todas') and p_region = '' and p_area = '' and p_provider_type = ''
    ), visible_page as (
      select * from results where score > 0
      order by score desc, title, id, kind
      limit 21 offset (p_page - 1) * 20
    )
    select jsonb_agg(to_jsonb(r) || jsonb_build_object(
      'avatar_path', coalesce(b.profile_avatar_path, b.avatar_path),
      'service_card', case when r.kind = 'service' and b.id is not null then jsonb_build_object(
        'profile_url', '/prestadores/' || b.slug,
        'whatsapp', b.whatsapp,
        'instagram', b.instagram,
        'offer_path', case when r.url = '/ofertas/offer/' || r.id::text then (
          select i.storage_path from public.business_offers o join public.offer_images i on i.id=o.image_id
          where o.id=r.id and o.business_id=r.business_id and i.media_state='ready'
        ) end,
        'portfolio_path', case when r.url = '/ofertas/legacy/' || r.id::text
          then private.service_work_cover(r.business_id, r.id) end
      ) end,
      'provider', case when r.kind = 'provider' then jsonb_build_object(
        'type', b.type, 'specialty', c.name, 'city_name', city.name, 'city_state', city.state_code,
        'whatsapp', b.whatsapp, 'instagram', b.instagram
      ) else null end
    ) order by r.score desc, r.title, r.id, r.kind)
    from visible_page r
    left join public.businesses b on b.id = r.business_id and private.business_is_public(b.id)
    left join public.categories c on r.kind = 'provider' and c.id = b.category_id and c.active
    left join public.cities city on r.kind = 'provider' and city.id = b.city_id
  ), '[]'::jsonb);
end;
$$;

notify pgrst, 'reload schema';
commit;
