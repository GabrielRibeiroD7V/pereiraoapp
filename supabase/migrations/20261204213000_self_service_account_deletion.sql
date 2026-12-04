begin;
set local lock_timeout = '5s';

-- GoTrue revoga sessões e anonimiza as credenciais na mesma transação.
-- O identificador permanece para conversas, auditoria e registros vinculados.
create function private.close_deleted_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.account_restrictions(user_id, suspended)
    values (new.id, true)
    on conflict (user_id) do update set suspended = true;

  delete from private.message_push_subscriptions where user_id = new.id;
  delete from public.professional_registration_backups where user_id = new.id;
  delete from public.personal_posts where author_id = new.id;
  delete from public.profiles where id = new.id;

  -- Outros titulares mantêm os dados da empresa e sua publicação.
  with retired as (
    update public.businesses b
      set status = 'unpublished',
          deleted_at = coalesce(b.deleted_at, statement_timestamp()),
          whatsapp = null,
          instagram = null,
          updated_at = statement_timestamp()
      where exists (
        select 1 from public.business_members m
        where m.business_id = b.id and m.user_id = new.id and m.role = 'owner'
      )
      and not exists (
        select 1 from public.business_members m join auth.users u on u.id = m.user_id
        where m.business_id = b.id and m.user_id <> new.id and m.role = 'owner' and u.deleted_at is null
      )
      returning b.id
  )
  update public.work_posts
    set status = 'unpublished', updated_at = statement_timestamp()
    where business_id in (select id from retired) and status = 'published';

  delete from public.business_members where user_id = new.id;
  return new;
end;
$$;
revoke all on function private.close_deleted_account() from public, anon, authenticated;

create trigger close_deleted_pereirao_account
  after update of deleted_at on auth.users
  for each row
  when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.close_deleted_account();

commit;
