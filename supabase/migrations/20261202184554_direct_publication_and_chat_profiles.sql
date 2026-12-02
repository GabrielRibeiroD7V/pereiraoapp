begin;
set local lock_timeout = '5s';

-- Composition and publication share a transaction so a failed edit leaves the live version intact.
create function public.publish_work_post_composition(
  target_business uuid, target_post uuid, post_title text, post_description text, image_refs jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(9142026);
  perform public.save_work_post_composition(target_business, target_post, post_title, post_description, image_refs);
  perform public.work_post_command('publish', target_business, target_post);
end;
$$;

create function public.save_personal_post_and_publish(target_post uuid, composition jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.personal_post_command('save', target_post, composition);
  perform public.personal_post_command('publish', target_post);
end;
$$;

revoke all on function public.publish_work_post_composition(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.save_personal_post_and_publish(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.publish_work_post_composition(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function public.save_personal_post_and_publish(uuid, jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.my_conversations()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'kind','business','businessId',c.business_id,'businessName',b.name,'businessSlug',b.slug,
  'businessAvatarPath',coalesce(b.profile_avatar_path,b.avatar_path),
  'customerId',case when c.customer_id<>(select auth.uid()) then c.customer_id end,'customerName',coalesce(nullif(p.display_name,''),'Cliente'),'customerAvatarUrl',p.avatar_url,
  'side',case when c.customer_id=(select auth.uid()) then 'customer' else 'professional' end,
  'updatedAt',c.updated_at,'lastMessage',(select body from private.conversation_messages where conversation_id=c.id order by created_at desc,id desc limit 1),
  'unreadCount',(select count(*) from private.conversation_messages m where m.conversation_id=c.id and m.sender_id<>(select auth.uid()) and m.created_at>coalesce(case when c.customer_id=(select auth.uid()) then c.customer_read_at else c.business_read_at end,'epoch'::timestamptz))
 ) order by c.updated_at desc,c.id desc),'[]'::jsonb)
 from private.conversations c join public.businesses b on b.id=c.business_id left join public.profiles p on p.id=c.customer_id
 where private.conversation_actor(c,(select auth.uid()));
$function$;
CREATE OR REPLACE FUNCTION public.message_business_target(target_business uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',b.id,'name',b.name,'slug',b.slug,'businessAvatarPath',coalesce(b.profile_avatar_path,b.avatar_path),'kind','business')
 from public.businesses b where b.id=target_business and private.business_is_public(b.id) and auth.uid() is not null;
$function$;

create or replace function private.queue_message_push(recipient uuid,sender uuid,conversation uuid,sender_name text,message_body text)
returns void language plpgsql security definer set search_path='' as $$
declare secret text;
begin
 if recipient=sender or not exists(select 1 from private.message_push_subscriptions where user_id=recipient) then return;end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='pereirao_message_push_webhook' limit 1;
 if secret is null then return;end if;
 perform net.http_post(
  url:='https://yazdjiwaksamizrbqewq.supabase.co/functions/v1/message-push',
  headers:=jsonb_build_object('content-type','application/json','x-pereirao-push-secret',secret),
  body:=jsonb_build_object('recipientId',recipient,'conversationId',conversation,'senderId',sender,'senderName',sender_name)
 );
exception when others then return;
end;$$;

commit;
