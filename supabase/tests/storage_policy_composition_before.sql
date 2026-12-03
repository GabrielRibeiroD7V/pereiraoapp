-- Reproduces the audited deployment drift in the disposable PostgreSQL cluster.
-- No remote project or user object is read.
begin;

drop policy direct_post_object_read_guard on storage.objects;
create policy direct_post_object_read_guard on storage.objects for select to anon, authenticated
using (bucket_id <> 'business-posts' or private.post_photo_object_access(name, false));
drop policy profile_objects_read_guard on storage.objects;
create policy profile_objects_read_guard on storage.objects for select to anon, authenticated
using (bucket_id <> 'business-profile' or exists (
  select 1 from public.business_profile_images p where p.storage_path = objects.name
));
drop policy portfolio_objects_read_anon_guard on storage.objects;
create policy portfolio_objects_read_anon_guard on storage.objects for select to anon
using (bucket_id <> 'business-portfolio' or exists (
  select 1 from public.portfolio_items p where p.storage_path = objects.name and p.media_state = 'ready'
));
drop policy personal_objects_read_guard on storage.objects;
create policy personal_objects_read_guard on storage.objects for select to anon, authenticated
using (bucket_id <> 'personal-posts' or private.personal_object_access(name, 'read'));
drop policy team_storage_read_guard on storage.objects;
create policy team_storage_read_guard on storage.objects for select to anon, authenticated
using (bucket_id <> 'business-team' or private.team_object(name, false));

drop policy direct_post_object_insert_guard on storage.objects;
create policy direct_post_object_insert_guard on storage.objects for insert to anon, authenticated
with check (bucket_id <> 'business-posts' or private.post_photo_object_access(name, true));
drop policy profile_objects_insert_guard on storage.objects;
create policy profile_objects_insert_guard on storage.objects for insert to anon, authenticated
with check (bucket_id <> 'business-profile' or exists (
  select 1 from public.business_profile_images p
  where p.storage_path = objects.name and p.media_state = 'pending'
    and private.can_manage_business(p.business_id)
));

drop policy direct_post_no_update on storage.objects;
create policy direct_post_no_update on storage.objects for update to anon, authenticated
using (bucket_id <> 'business-posts') with check (bucket_id <> 'business-posts');
drop policy profile_objects_no_overwrite on storage.objects;
create policy profile_objects_no_overwrite on storage.objects for update to anon, authenticated
using (bucket_id <> 'business-profile') with check (bucket_id <> 'business-profile');
drop policy portfolio_objects_no_overwrite on storage.objects;
create policy portfolio_objects_no_overwrite on storage.objects for update to authenticated
using (bucket_id <> 'business-portfolio') with check (bucket_id <> 'business-portfolio');
drop policy personal_objects_no_update on storage.objects;
create policy personal_objects_no_update on storage.objects for update to anon, authenticated
using (bucket_id <> 'personal-posts') with check (bucket_id <> 'personal-posts');
drop policy team_storage_no_update on storage.objects;
create policy team_storage_no_update on storage.objects for update to anon, authenticated
using (bucket_id <> 'business-team') with check (bucket_id <> 'business-team');

drop policy direct_post_no_delete on storage.objects;
create policy direct_post_no_delete on storage.objects for delete to anon, authenticated
using (bucket_id <> 'business-posts');
drop policy profile_objects_no_delete on storage.objects;
create policy profile_objects_no_delete on storage.objects for delete to anon, authenticated
using (bucket_id <> 'business-profile');
drop policy portfolio_objects_delete_guard on storage.objects;
create policy portfolio_objects_delete_guard on storage.objects for delete to authenticated
using (bucket_id <> 'business-portfolio' or exists (
  select 1 from public.portfolio_items p where p.storage_path = objects.name
    and p.media_state = 'deleting' and private.can_manage_business(p.business_id)
));
drop policy personal_objects_delete_guard on storage.objects;
create policy personal_objects_delete_guard on storage.objects for delete to anon, authenticated
using (bucket_id <> 'personal-posts' or private.personal_object_access(name, 'delete'));
drop policy team_storage_no_delete on storage.objects;
create policy team_storage_no_delete on storage.objects for delete to anon, authenticated
using (bucket_id <> 'business-team');

select test.assert_true(
  (select count(*) = 17 from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname in (
       'direct_post_object_read_guard','profile_objects_read_guard',
       'portfolio_objects_read_anon_guard','personal_objects_read_guard','team_storage_read_guard',
       'direct_post_object_insert_guard','profile_objects_insert_guard',
       'direct_post_no_update','profile_objects_no_overwrite','portfolio_objects_no_overwrite',
       'personal_objects_no_update','team_storage_no_update',
       'direct_post_no_delete','profile_objects_no_delete','portfolio_objects_delete_guard',
       'personal_objects_delete_guard','team_storage_no_delete'
     ) and permissive = 'PERMISSIVE'),
  'reprodução: guards negativos estão permissivos como no estado auditado'
);

alter table storage.objects disable trigger user;
insert into storage.objects(bucket_id, name, metadata)
select bucket_id, 'audit/orphan-' || bucket_id || '.webp', '{"mimetype":"image/webp","size":100}'::jsonb
from unnest(array[
  'business-portfolio','business-posts','business-profile',
  'business-offers','business-team','personal-posts'
]) as bucket_id;
alter table storage.objects enable trigger user;

set local role anon;
set local request.jwt.claim.sub = '';
select test.assert_true(
  (select count(*) = 6 from storage.objects where name like 'audit/orphan-%'),
  'reprodução: OR entre guards permissivos expõe os seis buckets a visitante'
);
insert into storage.objects(bucket_id, name, metadata)
values ('business-offers', 'audit/anonymous-upload.webp', '{"mimetype":"image/webp","size":100}');
select test.assert_true(
  (select count(*) = 1 from storage.objects where name = 'audit/anonymous-upload.webp'),
  'reprodução: visitante insere objeto órfão no bucket sem trigger próprio'
);
update storage.objects set metadata = metadata || '{"changed":true}'::jsonb where name like 'audit/%';
select test.assert_true(
  (select count(*) = 7 from storage.objects where metadata->>'changed' = 'true'),
  'reprodução: guards permissivos liberam edição entre buckets'
);
delete from storage.objects where name like 'audit/%';
select test.assert_true(
  (select count(*) = 0 from storage.objects where name like 'audit/%'),
  'reprodução: guards permissivos liberam exclusão entre buckets'
);

rollback;
