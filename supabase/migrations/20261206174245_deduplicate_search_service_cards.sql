begin;
set local lock_timeout = '5s';

-- Normalize the precomposed uppercase accents even with a C collation.
create function private.search_service_title(value text)
returns text language sql immutable set search_path = '' as $$
  select private.offer_normalize(translate(normalize(value),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'));
$$;
revoke all on function private.search_service_title(text) from public, anon, authenticated;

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
    ), professional_projects as (
      select w.id, w.title, w.description, b.name as author, score.points as score,
        case when private.business_is_public(b.id) then b.id end as business_id
      from public.work_posts w join public.businesses b on b.id = w.business_id
      cross join lateral (select private.offer_score(p_query, w.title, '', w.description) as points) score
      where p_kind in ('', 'project') and score.points > 0 and private.work_post_is_public(w.id)
        and (p_provider_type = '' or b.type = p_provider_type)
        and ((p_city in ('', 'todas') and p_region = '') or exists (select 1 from eligible e where e.id = b.id))
        and (p_area = '' or b.id in (select id from category_matches) or exists (
          select 1 from matching_offers o where o.business_id = b.id
        ))
    ), project_service_match as (
      -- Use the saved association first, then the same business and normalized title.
      -- Match before pagination, through the same eligible and active service set.
      select distinct on (w.id) w.id as post_id, o.id as service_id, o.source, w.score
      from professional_projects w
      left join public.post_offer_links link on link.work_post_id = w.id
      join offers o on o.business_id = w.business_id and o.kind = 'service'
      cross join lateral (select case o.source
        when 'legacy' then link.service_id = o.id
        when 'offer' then link.offer_id = o.id
      end as linked) match
      where p_kind = ''
        and (match.linked or private.search_service_title(o.name) = private.search_service_title(w.title))
      order by w.id, match.linked desc nulls last, (o.source = 'offer') desc, o.id
    ), project_service_score as (
      select service_id, source, max(score) as score
      from project_service_match
      group by service_id, source
    ), results as (
      select o.id, o.kind, o.name as title, o.description, o.author,
        '/ofertas/' || o.source || '/' || o.id::text as url,
        o.business_id, o.pricing_type, o.price_amount_cents, greatest(o.score, linked.score) as score
      from offers o
      left join project_service_score linked on linked.service_id = o.id and linked.source = o.source
      where p_kind in ('', 'service', 'product')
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
      select w.id, 'project', w.title, w.description, w.author, '/trabalhos/' || w.id::text,
        w.business_id, null, null, w.score
      from professional_projects w
      where not exists (select 1 from project_service_match matched where matched.post_id = w.id)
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
      'pricing_type', case when r.kind = 'project' and b.id is not null
        then coalesce(project_price.pricing_type, 'quote') else r.pricing_type end,
      'price_amount_cents', case when r.kind = 'project' and b.id is not null
        then project_price.price_amount_cents else r.price_amount_cents end,
      'service_card', case when r.kind in ('service', 'project') and b.id is not null then jsonb_build_object(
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
    left join lateral (
      select coalesce(o.pricing_type, s.pricing_type) as pricing_type,
        coalesce(o.price_amount_cents, s.price_amount_cents) as price_amount_cents
      from public.post_offer_links link
      left join public.business_offers o on o.id = link.offer_id and o.business_id = b.id
        and o.kind = 'service' and o.active and private.offer_public(o.id)
      left join public.services s on s.id = link.service_id and s.business_id = b.id and s.active
      where r.kind = 'project' and b.id is not null and link.work_post_id = r.id
    ) project_price on true
    left join public.categories c on r.kind = 'provider' and c.id = b.category_id and c.active
    left join public.cities city on r.kind = 'provider' and city.id = b.city_id
  ), '[]'::jsonb);
end;
$$;

notify pgrst, 'reload schema';
commit;
