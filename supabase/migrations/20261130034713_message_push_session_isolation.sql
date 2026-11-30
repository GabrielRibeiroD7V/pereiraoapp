-- PROPOSTA: revisar antes de aplicar remotamente. Não apaga/recria inscrições.
begin;
set local lock_timeout='5s';
alter table private.message_push_subscriptions add column session_id uuid, add column binding_id uuid;
alter table private.message_push_subscriptions add constraint message_push_session_binding check ((session_id is null)=(binding_id is null));
create function private.message_push_session() returns uuid language plpgsql stable security definer set search_path='' as $$
declare sid uuid;
begin
 sid:=nullif(auth.jwt()->>'session_id','')::uuid;
 if auth.uid() is null or not private.account_enabled(auth.uid()) or not exists(select 1 from auth.sessions where id=sid and user_id=auth.uid() and (not_after is null or not_after>now())) then
  raise exception 'Active session required' using errcode='42501';
 end if;
 return sid;
end;$$;
revoke all on function private.message_push_session() from public,anon,authenticated;
create function public.message_push_device_ready() returns boolean language plpgsql stable security definer set search_path='' as $$
begin perform private.message_push_session();return true;end;$$;
revoke all on function public.message_push_device_ready() from public,anon,authenticated;
grant execute on function public.message_push_device_ready() to authenticated;
-- Clientes anteriores continuam registrados, mas novos registros sempre ficam ligados à sessão.
create or replace function public.save_message_push_subscription(push_endpoint text,push_p256dh text,push_auth text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); sid uuid:=private.message_push_session();
begin
 if push_endpoint is null or char_length(push_endpoint) not between 20 and 2048 or push_endpoint !~ '^https://' or push_endpoint ~ '[[:space:]]' or push_p256dh is null or push_auth is null then raise exception 'Invalid subscription' using errcode='23514';end if;
 insert into private.message_push_subscriptions(user_id,endpoint,p256dh,auth,session_id,binding_id) values(actor,push_endpoint,push_p256dh,push_auth,sid,gen_random_uuid())
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,session_id=excluded.session_id,binding_id=excluded.binding_id,updated_at=clock_timestamp();
end;$$;
create or replace function public.remove_message_push_subscription(push_endpoint text)
returns void language plpgsql security definer set search_path='' as $$
declare sid uuid:=private.message_push_session();
begin
 delete from private.message_push_subscriptions s where s.user_id=auth.uid() and s.endpoint=push_endpoint and (s.session_id is null or s.session_id=sid);
end;$$;
create function public.message_push_device_control(expected_user uuid,push_endpoint text,operation text,push_binding uuid,push_p256dh text default null,push_auth text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();sid uuid:=private.message_push_session();
begin
 if actor is distinct from expected_user then raise exception 'Authentication required' using errcode='42501';end if;
 if push_binding is null or push_endpoint is null or char_length(push_endpoint) not between 20 and 2048 or push_endpoint !~ '^https://' or push_endpoint ~ '[[:space:]]' then raise exception 'Invalid device' using errcode='23514';end if;
 if operation='save' then
  perform public.save_message_push_subscription(push_endpoint,push_p256dh,push_auth);
  update private.message_push_subscriptions set binding_id=push_binding where user_id=actor and endpoint=push_endpoint and session_id=sid;
 elsif operation='remove' then
  delete from private.message_push_subscriptions s where s.user_id=actor and s.endpoint=push_endpoint and s.session_id=sid and s.binding_id=push_binding;
 elsif operation is distinct from 'check' then raise exception 'Invalid operation' using errcode='23514';end if;
 return exists(select 1 from private.message_push_subscriptions s where s.user_id=actor and s.endpoint=push_endpoint and s.session_id=sid and s.binding_id=push_binding and (operation<>'check' or (push_p256dh is null and push_auth is null) or (s.p256dh=push_p256dh and s.auth=push_auth)));
end;$$;
revoke all on function public.message_push_device_control(uuid,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.message_push_device_control(uuid,text,text,uuid,text,text) to authenticated;
create or replace function public.message_push_targets(target_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('endpoint',p.endpoint,'p256dh',p.p256dh,'auth',p.auth,'bindingId',p.binding_id)),'[]'::jsonb)
 from private.message_push_subscriptions p where p.user_id=target_user and private.account_enabled(p.user_id)
 and (p.session_id is null or exists(select 1 from auth.sessions s where s.id=p.session_id and s.user_id=p.user_id and (s.not_after is null or s.not_after>now())));
$$;
-- Grants existentes da função de destinos permanecem somente service_role.
notify pgrst,'reload schema';
commit;
