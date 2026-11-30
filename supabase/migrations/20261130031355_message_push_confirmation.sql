begin;
set local lock_timeout='5s';
-- No new table/backfill. Reuses the existing registration/removal operations.
create function public.message_push_subscription_control(expected_user uuid,push_endpoint text,operation text,push_p256dh text default null,push_auth text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or actor is distinct from expected_user or not private.account_enabled(actor) then raise exception 'Authentication required' using errcode='42501';end if;
 if push_endpoint is null or char_length(push_endpoint) not between 20 and 2048 or push_endpoint !~ '^https://' or push_endpoint ~ '[[:space:]]' then raise exception 'Invalid endpoint' using errcode='23514';end if;
 if operation='save' then
  perform public.save_message_push_subscription(push_endpoint,push_p256dh,push_auth);
 elsif operation='remove' then
  perform public.remove_message_push_subscription(push_endpoint);
 elsif operation is distinct from 'check' then
  raise exception 'Invalid operation' using errcode='23514';
 end if;
 return exists(select 1 from private.message_push_subscriptions s where s.user_id=actor and s.endpoint=push_endpoint
  and (operation<>'check' or (push_p256dh is null and push_auth is null) or (s.p256dh=push_p256dh and s.auth=push_auth)));
end;$$;
revoke all on function public.message_push_subscription_control(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.message_push_subscription_control(uuid,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
