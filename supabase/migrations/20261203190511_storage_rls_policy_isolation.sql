-- P0 #146: consolidate Storage authorization in one restrictive dispatcher
-- per operation. The previous per-bucket guards used `bucket_id <> ...` and
-- become unsafe if deployment drift recreates any of them as PERMISSIVE,
-- because PostgreSQL combines permissive policies with OR.
begin;
set local lock_timeout = '5s';

drop policy if exists portfolio_objects_read_anon_guard on storage.objects;
drop policy if exists portfolio_objects_read_auth_guard on storage.objects;
drop policy if exists portfolio_objects_insert_guard on storage.objects;
drop policy if exists portfolio_objects_delete_guard on storage.objects;
drop policy if exists portfolio_objects_no_overwrite on storage.objects;

drop policy if exists profile_objects_read_guard on storage.objects;
drop policy if exists profile_objects_insert_guard on storage.objects;
drop policy if exists profile_objects_no_overwrite on storage.objects;
drop policy if exists profile_objects_no_delete on storage.objects;

drop policy if exists direct_post_object_read_guard on storage.objects;
drop policy if exists direct_post_object_insert_guard on storage.objects;
drop policy if exists direct_post_no_update on storage.objects;
drop policy if exists direct_post_no_delete on storage.objects;

drop policy if exists personal_objects_read_guard on storage.objects;
drop policy if exists personal_objects_insert_guard on storage.objects;
drop policy if exists personal_objects_delete_guard on storage.objects;
drop policy if exists personal_objects_no_update on storage.objects;

drop policy if exists team_storage_read_guard on storage.objects;
drop policy if exists team_storage_insert_guard on storage.objects;
drop policy if exists team_storage_no_update on storage.objects;
drop policy if exists team_storage_no_delete on storage.objects;

-- The existing positive, bucket-scoped permissive policies remain the entry
-- points. This restrictive policy is the common AND gate and cannot be
-- bypassed by another permissive policy on storage.objects.
create policy storage_six_buckets_select_anon_guard
on storage.objects as restrictive for select to anon
using (
  case objects.bucket_id
    when 'business-portfolio' then exists (
      select 1 from public.portfolio_items p
      where p.storage_path = objects.name and p.media_state = 'ready'
    )
    when 'business-profile' then exists (
      select 1 from public.business_profile_images p where p.storage_path = objects.name
    )
    when 'business-posts' then private.post_photo_object_access(objects.name, false)
    when 'business-offers' then private.offer_object(objects.name, false)
    when 'business-team' then private.team_object(objects.name, false)
    when 'personal-posts' then private.personal_object_access(objects.name, 'read')
    else true
  end
);

create policy storage_six_buckets_select_authenticated_guard
on storage.objects as restrictive for select to authenticated
using (
  case objects.bucket_id
    when 'business-portfolio' then exists (
      select 1
      from public.portfolio_items p
      where p.storage_path = objects.name
        and (
          p.media_state = 'ready'
          or private.can_manage_business(p.business_id)
        )
    )
    when 'business-profile' then exists (
      select 1
      from public.business_profile_images p
      where p.storage_path = objects.name
    )
    when 'business-posts' then private.post_photo_object_access(objects.name, false)
    when 'business-offers' then private.offer_object(objects.name, false)
    when 'business-team' then private.team_object(objects.name, false)
    when 'personal-posts' then private.personal_object_access(objects.name, 'read')
    else true
  end
);

create policy storage_six_buckets_insert_anon_guard
on storage.objects as restrictive for insert to anon
with check (
  case objects.bucket_id
    when 'business-portfolio' then false
    when 'business-profile' then false
    when 'business-posts' then false
    when 'business-offers' then false
    when 'business-team' then false
    when 'personal-posts' then false
    else true
  end
);

create policy storage_six_buckets_insert_authenticated_guard
on storage.objects as restrictive for insert to authenticated
with check (
  case objects.bucket_id
    when 'business-portfolio' then exists (
      select 1
      from public.portfolio_items p
      where p.storage_path = objects.name
        and p.media_state = 'pending'
        and private.can_manage_business(p.business_id)
    )
    when 'business-profile' then exists (
      select 1
      from public.business_profile_images p
      where p.storage_path = objects.name
        and p.media_state = 'pending'
        and private.can_manage_business(p.business_id)
    )
    when 'business-posts' then private.post_photo_object_access(objects.name, true)
    when 'business-offers' then private.offer_object(objects.name, true)
    when 'business-team' then private.team_object(objects.name, true)
    when 'personal-posts' then private.personal_object_access(objects.name, 'insert')
    else true
  end
);

-- Browser clients never overwrite objects in these buckets. Replacement uses
-- a newly prepared immutable path and an explicit finalize command.
create policy storage_six_buckets_update_guard
on storage.objects as restrictive for update to anon, authenticated
using (
  case objects.bucket_id
    when 'business-portfolio' then false
    when 'business-profile' then false
    when 'business-posts' then false
    when 'business-offers' then false
    when 'business-team' then false
    when 'personal-posts' then false
    else true
  end
)
with check (
  case objects.bucket_id
    when 'business-portfolio' then false
    when 'business-profile' then false
    when 'business-posts' then false
    when 'business-offers' then false
    when 'business-team' then false
    when 'personal-posts' then false
    else true
  end
);

-- Only the portfolio and personal-post workflows expose client deletion, and
-- only after their metadata has entered the explicit deleting state.
create policy storage_six_buckets_delete_anon_guard
on storage.objects as restrictive for delete to anon
using (
  case objects.bucket_id
    when 'business-portfolio' then false
    when 'business-profile' then false
    when 'business-posts' then false
    when 'business-offers' then false
    when 'business-team' then false
    when 'personal-posts' then false
    else true
  end
);

create policy storage_six_buckets_delete_authenticated_guard
on storage.objects as restrictive for delete to authenticated
using (
  case objects.bucket_id
    when 'business-portfolio' then exists (
      select 1
      from public.portfolio_items p
      where p.storage_path = objects.name
        and p.media_state = 'deleting'
        and private.can_manage_business(p.business_id)
    )
    when 'personal-posts' then private.personal_object_access(objects.name, 'delete')
    when 'business-profile' then false
    when 'business-posts' then false
    when 'business-offers' then false
    when 'business-team' then false
    else true
  end
);

comment on policy storage_six_buckets_select_anon_guard on storage.objects is
  'P0 #146: visitor bucket dispatcher; restrictive AND gate for reads';
comment on policy storage_six_buckets_select_authenticated_guard on storage.objects is
  'P0 #146: authenticated bucket dispatcher; restrictive AND gate for reads';
comment on policy storage_six_buckets_insert_anon_guard on storage.objects is
  'P0 #146: visitors cannot upload to application buckets';
comment on policy storage_six_buckets_insert_authenticated_guard on storage.objects is
  'P0 #146: authenticated bucket dispatcher; restrictive AND gate for uploads';
comment on policy storage_six_buckets_update_guard on storage.objects is
  'P0 #146: immutable browser objects across all six application buckets';
comment on policy storage_six_buckets_delete_anon_guard on storage.objects is
  'P0 #146: visitors cannot delete from application buckets';
comment on policy storage_six_buckets_delete_authenticated_guard on storage.objects is
  'P0 #146: deletion only through authorized lifecycle states';

commit;
