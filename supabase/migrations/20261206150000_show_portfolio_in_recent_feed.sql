begin;
set local lock_timeout = '5s';

alter table public.portfolio_items add column feed_published_at timestamptz;
alter table public.services add column feed_published_at timestamptz;
alter table public.business_offers add column feed_published_at timestamptz;

create function private.stamp_service_publication()
returns trigger language plpgsql set search_path = '' as $
begin
  if tg_op='INSERT' then
    new.feed_published_at := case when new.active then clock_timestamp() end;
  elsif not old.active and new.active then
    new.feed_published_at := coalesce(old.feed_published_at,clock_timestamp());
  else
    new.feed_published_at := old.feed_published_at;
  end if;
  return new;
end;
$;
revoke all on function private.stamp_service_publication() from public, anon, authenticated;
create trigger service_feed_publication_time before insert or update on public.services
for each row execute function private.stamp_service_publication();
create trigger offer_feed_publication_time before insert or update on public.business_offers
for each row execute function private.stamp_service_publication();

create function private.stamp_portfolio_publication()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.feed_published_at := case when new.media_state='ready' then clock_timestamp() end;
  elsif old.media_state <> 'ready' and new.media_state='ready' then
    new.feed_published_at := coalesce(old.feed_published_at,clock_timestamp());
  else
    new.feed_published_at := old.feed_published_at;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_portfolio_publication() from public, anon, authenticated;
create trigger portfolio_feed_publication_time
before insert or update on public.portfolio_items
for each row execute function private.stamp_portfolio_publication();

CREATE OR REPLACE FUNCTION public.publication_feed(before_time timestamp with time zone DEFAULT NULL::timestamp with time zone, before_id uuid DEFAULT NULL::uuid, before_kind text DEFAULT NULL::text, author_filter uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with all_posts as (
 select p.id,p.published_at,'personal'::text kind,private.personal_payload(p) payload from public.personal_posts p where p.status='published' and p.deleted_at is null and private.personal_post_public(p.id) and (author_filter is null or p.author_id=author_filter)
 union all
 select w.id,w.published_at,'professional',jsonb_build_object('id',w.id,'kind','professional','authorId',null,'author',b.name,'title',w.title,'description',w.description,'status',w.status,'createdAt',w.created_at,'publishedAt',w.published_at,'profileUrl',case when private.business_is_public(b.id) then '/prestadores/'||b.slug else null end,'businessId',b.id,'service',coalesce(service.card,photo_service.card),'images',coalesce((select jsonb_agg(j.photo order by j.ord) from (
 select i.sort_order ord,jsonb_build_object('id',p.id,'path',p.storage_path,'bucket','business-portfolio') photo from public.work_post_images i join public.portfolio_items p on p.id=i.portfolio_item_id where i.post_id=w.id
 union all select p.sort_order,jsonb_build_object('id',p.id,'path',p.storage_path,'bucket','business-posts') from public.work_post_photos p where p.post_id=w.id and p.selected and p.media_state='ready')j),'[]'))
 from public.work_posts w
 join public.businesses b on b.id=w.business_id
 left join lateral (
   select coalesce(
     case when s.id is not null then jsonb_build_object('name',s.name,'url','/ofertas/legacy/'||s.id,'pricingType',s.pricing_type,'priceCents',s.price_amount_cents) end,
     case when o.id is not null and private.offer_public(o.id) then jsonb_build_object('name',o.name,'url','/ofertas/offer/'||o.id,'pricingType',o.pricing_type,'priceCents',o.price_amount_cents) end
   ) card
   from public.post_offer_links l
   left join public.services s on s.id=l.service_id and s.business_id=b.id and s.active
   left join public.business_offers o on o.id=l.offer_id and o.business_id=b.id and o.kind='service'
   where l.work_post_id=w.id and private.business_is_public(b.id)
 ) service on true
 left join lateral (
   select jsonb_build_object('name',s.name,'url','/ofertas/legacy/'||s.id,'pricingType',s.pricing_type,'priceCents',s.price_amount_cents) card
   from public.work_post_images i
   join public.portfolio_items p on p.id=i.portfolio_item_id and p.business_id=b.id and p.media_state='ready'
   join public.services s on s.id=p.service_id and s.business_id=b.id and s.active
   where service.card is null and i.post_id=w.id and i.business_id=b.id and private.business_is_public(b.id)
   order by i.sort_order,i.portfolio_item_id limit 1
 ) photo_service on true
 where w.status='published' and private.work_post_is_public(w.id) and (author_filter is null or exists(select 1 from public.business_members where business_id=b.id and role='owner' and user_id=author_filter))

 union all
 select p.id, coalesce(p.feed_published_at,p.created_at), 'portfolio'::text,
   jsonb_build_object('id',p.id,'kind','professional','authorId',null,'author',b.name,
     'title',coalesce(nullif(btrim(p.caption),''),s.name,'Trabalho de '||b.name),
     'description','','status','published','createdAt',p.created_at,
     'publishedAt',coalesce(p.feed_published_at,p.created_at),'profileUrl','/prestadores/'||b.slug,
     'portfolioUrl','/prestadores/'||b.slug||'/fotos/'||p.id,'businessId',b.id,
     'service',case when s.id is not null then jsonb_build_object('name',s.name,'url','/ofertas/legacy/'||s.id,'pricingType',s.pricing_type,'priceCents',s.price_amount_cents) end,
     'images',jsonb_build_array(jsonb_build_object('id',p.id,'path',p.storage_path,'bucket','business-portfolio')))
 from public.portfolio_items p
 join public.businesses b on b.id=p.business_id
 left join public.services s on s.id=p.service_id and s.business_id=b.id and s.active
 where author_filter is null and p.media_state='ready' and private.business_is_public(b.id)
   and exists (select 1 from storage.objects f where f.bucket_id='business-portfolio' and f.name=p.storage_path)
   and not exists (
     select 1 from public.work_post_images i
     join public.work_posts w on w.id=i.post_id and w.business_id=p.business_id
     where i.portfolio_item_id=p.id and i.business_id=p.business_id
       and w.status='published' and private.work_post_is_public(w.id)
   )

 union all
 select o.id, coalesce(s.feed_published_at,bo.feed_published_at,o.created_at),'service-'||o.source,
   jsonb_build_object('id',o.id,'kind','professional','authorId',null,'author',b.name,
     'title',o.name,'description',o.description,'status','published','createdAt',o.created_at,
     'publishedAt',coalesce(s.feed_published_at,bo.feed_published_at,o.created_at),
     'profileUrl','/prestadores/'||b.slug,'businessId',b.id,'standaloneService',o.source,
     'serviceImagePath',case when oi.media_state='ready' then oi.storage_path end,
     'service',jsonb_build_object('name',o.name,'url','/ofertas/'||o.source||'/'||o.id,
       'pricingType',o.pricing_type,'priceCents',o.price_amount_cents),'images','[]'::jsonb)
 from private.offer_rows() o
 join public.businesses b on b.id=o.business_id
 left join public.services s on o.source='legacy' and s.id=o.id
 left join public.business_offers bo on o.source='offer' and bo.id=o.id
 left join public.offer_images oi on oi.id=o.image_id and oi.business_id=b.id
 where author_filter is null and o.kind='service' and o.active and private.business_is_public(b.id)
   and (o.source='legacy' or private.offer_public(o.id))
   and not exists (
     select 1 from public.portfolio_items p
     join storage.objects f on f.bucket_id='business-portfolio' and f.name=p.storage_path
     where o.source='legacy' and p.business_id=b.id and p.service_id=o.id and p.media_state='ready'
   )
   and not exists (
     select 1 from public.post_offer_links l
     join public.work_posts w on w.id=l.work_post_id and w.business_id=b.id
     where ((o.source='legacy' and l.service_id=o.id) or (o.source='offer' and l.offer_id=o.id))
       and w.status='published' and private.work_post_is_public(w.id)
   )
 ), page as(select * from all_posts where before_time is null or (published_at,id,kind)<(before_time,before_id,before_kind) order by published_at desc,id desc,kind desc limit 11)
 select jsonb_build_object('items',coalesce((select jsonb_agg(payload order by published_at desc,id desc,kind desc) from(select * from page order by published_at desc,id desc,kind desc limit 10)x),'[]'),'hasNext',(select count(*)>10 from page));
$function$;

notify pgrst, 'reload schema';
commit;
