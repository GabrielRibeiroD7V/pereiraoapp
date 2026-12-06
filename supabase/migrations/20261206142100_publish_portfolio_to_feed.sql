begin;
set local lock_timeout = '5s';

create function public.publish_portfolio_to_feed(target_business uuid, target_photo uuid, post_title text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  photo public.portfolio_items%rowtype;
begin
  if not private.can_manage_business(target_business) then
    raise exception 'Business manager required' using errcode = '42501';
  end if;
  if post_title is null or char_length(btrim(post_title)) not between 2 and 120 then
    raise exception 'Invalid publication title' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(9142026);
  select * into photo from public.portfolio_items
    where id = target_photo and business_id = target_business and media_state = 'ready';
  if not found then raise exception 'Portfolio photo unavailable' using errcode = '42501'; end if;

  if exists (
    select 1 from public.work_post_images i
    join public.work_posts w on w.id = i.post_id and w.business_id = i.business_id
    where i.portfolio_item_id = target_photo and i.business_id = target_business and w.status = 'published'
  ) then return; end if;

  -- Reutiliza a mesma ID da foto para a publicação gerada neste fluxo.
  perform 1 from public.work_posts where id = target_photo and business_id = target_business;
  if found then
    if not exists (select 1 from public.work_post_images
      where post_id = target_photo and business_id = target_business and portfolio_item_id = target_photo) then
      raise exception 'Existing publication has different content' using errcode = '40001';
    end if;
    perform public.work_post_command('publish', target_business, target_photo);
    return;
  end if;

  perform public.publish_work_post_composition(target_business, target_photo, btrim(post_title),
    coalesce(photo.caption, ''), jsonb_build_array(jsonb_build_object('id', target_photo, 'kind', 'portfolio')));
  if photo.service_id is not null and exists (select 1 from public.services
      where id = photo.service_id and business_id = target_business and active) then
    perform public.set_post_offer('professional', target_photo, photo.service_id, 'legacy');
  end if;
end;
$$;
revoke all on function public.publish_portfolio_to_feed(uuid, uuid, text) from public, anon;
grant execute on function public.publish_portfolio_to_feed(uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';
commit;
