-- Regression for the centralized restrictive dispatcher installed by #146.
begin;

select test.assert_true(
  (select count(*) = 7 from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'storage_six_buckets_%_guard'
     and permissive = 'RESTRICTIVE'),
  'storage P0: role-aware operation dispatchers are restrictive'
);
select test.assert_true(
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in (
        'portfolio_objects_read_anon_guard','portfolio_objects_read_auth_guard',
        'portfolio_objects_insert_guard','portfolio_objects_delete_guard','portfolio_objects_no_overwrite',
        'profile_objects_read_guard','profile_objects_insert_guard','profile_objects_no_overwrite','profile_objects_no_delete',
        'direct_post_object_read_guard','direct_post_object_insert_guard','direct_post_no_update','direct_post_no_delete',
        'personal_objects_read_guard','personal_objects_insert_guard','personal_objects_delete_guard','personal_objects_no_update',
        'team_storage_read_guard','team_storage_insert_guard','team_storage_no_update','team_storage_no_delete'
      )
  ),
  'storage P0: legacy negative per-bucket guards were removed'
);

-- A future permissive policy must not bypass the common restrictive gate.
create policy test_storage_broad_permissive on storage.objects for all to anon, authenticated
using (true) with check (true);

alter table storage.objects disable trigger user;
insert into storage.objects(bucket_id, name, metadata)
select bucket_id, 'audit/blocked-' || bucket_id || '.webp', '{"mimetype":"image/webp","size":100}'::jsonb
from unnest(array[
  'business-portfolio','business-posts','business-profile',
  'business-offers','business-team','personal-posts'
]) as bucket_id;
alter table storage.objects enable trigger user;

set local role anon;
set local request.jwt.claim.sub = '';
select test.assert_true(
  (select count(*) = 0 from storage.objects where name like 'audit/blocked-%'),
  'storage P0: visitante não lê objetos privados órfãos em nenhum dos seis buckets'
);
select test.expect_error(
  $q$insert into storage.objects(bucket_id,name,metadata) values('business-offers','audit/anon-write.webp','{"mimetype":"image/webp","size":100}')$q$,
  '42501',
  'storage P0: visitante não envia objeto mesmo com policy permissiva concorrente'
);
update storage.objects set metadata = metadata || '{"anon":true}'::jsonb where name like 'audit/blocked-%';
delete from storage.objects where name like 'audit/blocked-%';

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000f002';
select test.assert_true(
  (select count(*) = 0 from storage.objects where name like 'audit/blocked-%'),
  'storage P0: conta B não lê objetos privados sem autorização da conta A'
);
select test.expect_error(
  $q$insert into storage.objects(bucket_id,name,metadata) values('business-offers','audit/account-b-write.webp','{"mimetype":"image/webp","size":100}')$q$,
  '42501',
  'storage P0: conta B não envia objeto órfão em bucket de terceiros'
);
update storage.objects set metadata = metadata || '{"account_b":true}'::jsonb where name like 'audit/blocked-%';
delete from storage.objects where name like 'audit/blocked-%';

reset role;
select test.assert_true(
  (select count(*) = 6 from storage.objects where name like 'audit/blocked-%'
    and not (metadata ? 'anon') and not (metadata ? 'account_b')),
  'storage P0: edição e exclusão negadas preservam todos os objetos'
);

delete from storage.objects where name like 'audit/blocked-%';
drop policy test_storage_broad_permissive on storage.objects;
set local request.jwt.claim.sub = '';

-- Current-schema fixtures prove legitimate public reads across all six buckets.
insert into auth.users(id, email_confirmed_at) values
  ('00000000-0000-4000-8000-00000000f001', clock_timestamp()),
  ('00000000-0000-4000-8000-00000000f002', clock_timestamp());
insert into public.businesses(id,type,name,slug,city_id,status)
values('00000000-0000-4000-8000-00000000fb01','empresa','Storage Público','storage-publico','mundo-novo-ms','published');
insert into public.business_members(business_id,user_id,role)
values('00000000-0000-4000-8000-00000000fb01','00000000-0000-4000-8000-00000000f001','owner');

insert into public.portfolio_items(id,business_id,storage_path,media_state)
values(
  '00000000-0000-4000-8000-00000000fc01',
  '00000000-0000-4000-8000-00000000fb01',
  '00000000-0000-4000-8000-00000000fb01/portfolio/00000000-0000-4000-8000-00000000fc01.webp',
  'ready'
);
insert into public.business_profile_images(id,business_id,storage_path,media_state)
values(
  '00000000-0000-4000-8000-00000000fc02',
  '00000000-0000-4000-8000-00000000fb01',
  '00000000-0000-4000-8000-00000000fb01/profile/00000000-0000-4000-8000-00000000fc02.webp',
  'ready'
);
update public.businesses
set profile_avatar_path='00000000-0000-4000-8000-00000000fb01/profile/00000000-0000-4000-8000-00000000fc02.webp'
where id='00000000-0000-4000-8000-00000000fb01';

insert into public.work_posts(id,business_id,title,status,published_at)
values('00000000-0000-4000-8000-00000000fd01','00000000-0000-4000-8000-00000000fb01','Post público','published',clock_timestamp());
insert into public.work_post_photos(id,business_id,post_id,storage_path,expected_bytes,media_state,selected,staged,sort_order)
values(
  '00000000-0000-4000-8000-00000000fc03',
  '00000000-0000-4000-8000-00000000fb01',
  '00000000-0000-4000-8000-00000000fd01',
  '00000000-0000-4000-8000-00000000fb01/posts/00000000-0000-4000-8000-00000000fc03.webp',
  100,'ready',true,false,0
);

insert into public.business_offers(id,business_id,kind,name,area_id,active)
select '00000000-0000-4000-8000-00000000fe01','00000000-0000-4000-8000-00000000fb01','service','Oferta pública',id,true
from public.offer_areas order by id limit 1;
insert into public.offer_images(id,offer_id,storage_path,media_state)
values(
  '00000000-0000-4000-8000-00000000fc04',
  '00000000-0000-4000-8000-00000000fe01',
  '00000000-0000-4000-8000-00000000fb01/offers/00000000-0000-4000-8000-00000000fc04.webp',
  'ready'
);
update public.business_offers set image_id='00000000-0000-4000-8000-00000000fc04'
where id='00000000-0000-4000-8000-00000000fe01';

insert into public.business_team_members(
  id,business_id,name,consent_version,consent_by,consent_at,photo_path
) values(
  '00000000-0000-4000-8000-00000000ff01','00000000-0000-4000-8000-00000000fb01',
  'Pessoa Pública','team-public-v1','00000000-0000-4000-8000-00000000f001',clock_timestamp(),
  '00000000-0000-4000-8000-00000000fb01/00000000-0000-4000-8000-00000000ff01/00000000-0000-4000-8000-00000000fc05.webp'
);
insert into private.team_images(id,member_id,business_id,path,ready)
values(
  '00000000-0000-4000-8000-00000000fc05','00000000-0000-4000-8000-00000000ff01',
  '00000000-0000-4000-8000-00000000fb01',
  '00000000-0000-4000-8000-00000000fb01/00000000-0000-4000-8000-00000000ff01/00000000-0000-4000-8000-00000000fc05.webp',true
);

insert into public.personal_posts(id,author_id,title,status,published_at)
values('00000000-0000-4000-8000-00000000fd02','00000000-0000-4000-8000-00000000f001','Pessoal público','published',clock_timestamp());
insert into public.personal_post_images(id,post_id,author_id,storage_path,expected_bytes,media_state,selected,sort_order)
values(
  '00000000-0000-4000-8000-00000000fc06','00000000-0000-4000-8000-00000000fd02',
  '00000000-0000-4000-8000-00000000f001',
  '00000000-0000-4000-8000-00000000f001/personal/00000000-0000-4000-8000-00000000fc06.webp',
  100,'ready',true,0
);

alter table storage.objects disable trigger user;
insert into storage.objects(bucket_id,name,metadata) values
  ('business-portfolio','00000000-0000-4000-8000-00000000fb01/portfolio/00000000-0000-4000-8000-00000000fc01.webp','{"mimetype":"image/webp","size":100}'),
  ('business-profile','00000000-0000-4000-8000-00000000fb01/profile/00000000-0000-4000-8000-00000000fc02.webp','{"mimetype":"image/webp","size":100}'),
  ('business-posts','00000000-0000-4000-8000-00000000fb01/posts/00000000-0000-4000-8000-00000000fc03.webp','{"mimetype":"image/webp","size":100}'),
  ('business-offers','00000000-0000-4000-8000-00000000fb01/offers/00000000-0000-4000-8000-00000000fc04.webp','{"mimetype":"image/webp","size":100}'),
  ('business-team','00000000-0000-4000-8000-00000000fb01/00000000-0000-4000-8000-00000000ff01/00000000-0000-4000-8000-00000000fc05.webp','{"mimetype":"image/webp","size":100}'),
  ('personal-posts','00000000-0000-4000-8000-00000000f001/personal/00000000-0000-4000-8000-00000000fc06.webp','{"mimetype":"image/webp","size":100}');
alter table storage.objects enable trigger user;

set local role anon;
select test.assert_true(
  (select count(*) = 6 from storage.objects where name like '00000000-0000-4000-8000-%'),
  'storage P0: visitante continua lendo mídias legitimamente publicadas nos seis buckets'
);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000f002';
select test.assert_true(
  (select count(*) = 6 from storage.objects where name like '00000000-0000-4000-8000-%'),
  'storage P0: conta B lê somente as seis mídias públicas da conta A'
);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000f001';
select test.assert_true(
  (select count(*) = 6 from storage.objects where name like '00000000-0000-4000-8000-%'),
  'storage P0: proprietário mantém leitura das próprias mídias publicadas'
);

rollback;
