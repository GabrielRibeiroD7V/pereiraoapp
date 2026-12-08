begin;
set local lock_timeout='5s';

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('chat-attachments','chat-attachments',false,5242880,array['image/webp','audio/mp4','audio/wav']);

create table private.chat_media_rollout (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'off' check (mode in ('off','pilot','all')),
  pilot_users uuid[] not null default '{}'
);
insert into private.chat_media_rollout default values;
alter table private.chat_media_rollout enable row level security;
revoke all on private.chat_media_rollout from public,anon,authenticated;

-- Pilot only covers direct conversations whose two participants opted into testing.
create function private.chat_media_enabled(target uuid)
returns boolean language sql stable set search_path='' as $$
  select coalesce((select r.mode='all' or (r.mode='pilot' and exists(
    select 1 from private.account_conversations c where c.id=target
      and c.member_a=any(r.pilot_users) and c.member_b=any(r.pilot_users)
  )) from private.chat_media_rollout r where r.singleton), false);
$$;
revoke all on function private.chat_media_enabled(uuid) from public,anon,authenticated;

-- One immutable upload batch per client request. Paths are assigned by the server.
create table private.chat_uploads (
  id uuid primary key,
  conversation_id uuid not null,
  sender_id uuid not null,
  kind text not null check (kind in ('photo','voice')),
  files jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp() + interval '1 hour',
  message_id uuid unique,
  caption text,
  cleaned_at timestamptz
);
create index chat_uploads_sender on private.chat_uploads(sender_id,created_at desc);
alter table private.chat_uploads enable row level security;
revoke all on private.chat_uploads from public,anon,authenticated;

-- Only the validation function uploads or signs objects. Restrictive policies also
-- fence this bucket off from permissive policies installed for unrelated buckets.
create policy chat_objects_read_gate on storage.objects as restrictive for select to anon,authenticated
  using (bucket_id <> 'chat-attachments');
create policy chat_objects_insert_gate on storage.objects as restrictive for insert to anon,authenticated
  with check (bucket_id <> 'chat-attachments');
create policy chat_objects_update_gate on storage.objects as restrictive for update to anon,authenticated
  using (bucket_id <> 'chat-attachments') with check (bucket_id <> 'chat-attachments');
create policy chat_objects_delete_gate on storage.objects as restrictive for delete to anon,authenticated
  using (bucket_id <> 'chat-attachments');

create function private.chat_can_access(target uuid, actor uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from private.account_conversations c where c.id=target and private.account_conversation_actor(c,actor))
      or exists(select 1 from private.conversations c where c.id=target and private.conversation_actor(c,actor));
$$;
revoke all on function private.chat_can_access(uuid,uuid) from public,anon,authenticated;

create function public.begin_chat_upload(target uuid, upload_id uuid, media_kind text, media_files jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); batch private.chat_uploads; entry jsonb; prepared jsonb:='[]'; n int:=0; mime text; bytes int;
begin
  if not private.chat_can_access(target,actor) or not private.chat_media_enabled(target)
    then raise exception 'Media unavailable' using errcode='42501'; end if;
  if upload_id is null or media_kind is null or media_kind not in ('photo','voice')
    or jsonb_typeof(media_files) is distinct from 'array' then raise exception 'Invalid upload' using errcode='23514'; end if;
  if (media_kind='photo' and (jsonb_array_length(media_files) not between 2 and 10 or jsonb_array_length(media_files)%2<>0))
    or (media_kind='voice' and jsonb_array_length(media_files)<>1) then raise exception 'Invalid attachment count' using errcode='23514'; end if;
  for entry in select value from jsonb_array_elements(media_files) loop
    n:=n+1; mime:=entry->>'mime'; bytes:=(entry->>'bytes')::int;
    if bytes is null or bytes not between 1 and 5242880 or mime is null
      or (media_kind='photo' and (mime<>'image/webp' or (n>jsonb_array_length(media_files)/2 and bytes>256000)))
      or (media_kind='voice' and mime not in ('audio/mp4','audio/wav')) then
      raise exception 'Invalid attachment' using errcode='23514';
    end if;
    prepared:=prepared||jsonb_build_array(jsonb_build_object('mime',mime,'bytes',bytes,
      'thumbnail',media_kind='photo' and n>jsonb_array_length(media_files)/2,'path',
      target::text||'/'||upload_id::text||'/'||n||case mime when 'image/webp' then '.webp' when 'audio/mp4' then '.m4a' else '.wav' end));
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,311));
  select * into batch from private.chat_uploads where id=upload_id;
  if found then
    if batch.sender_id<>actor or batch.conversation_id<>target or batch.kind<>media_kind
      or jsonb_array_length(batch.files)<>jsonb_array_length(prepared) or not batch.files @> prepared
      or (batch.message_id is null and batch.expires_at<=clock_timestamp()) then
      raise exception 'Upload unavailable' using errcode='42501';
    end if;
    return jsonb_build_object('messageId',batch.message_id,'uploaded',(
      select coalesce(jsonb_agg(ordinal-1),'[]'::jsonb)
      from jsonb_array_elements(prepared) with ordinality as f(entry,ordinal)
      join storage.objects o on o.bucket_id='chat-attachments' and o.name=f.entry->>'path'));
  end if;
  if (select count(*) from private.chat_uploads where sender_id=actor and created_at>clock_timestamp()-interval '1 day')>=30
    or (select count(*) from private.chat_uploads where sender_id=actor and message_id is null and expires_at>clock_timestamp())>=3 then
    raise exception 'Upload limit' using errcode='23514';
  end if;
  if (select coalesce(sum((f->>'bytes')::bigint),0)
      from private.chat_uploads b cross join lateral jsonb_array_elements(b.files) f
      where b.sender_id=actor and b.created_at>clock_timestamp()-interval '1 day')
    + (select sum((f->>'bytes')::bigint) from jsonb_array_elements(prepared) f) > 157286400 then
    raise exception 'Daily upload byte limit' using errcode='23514';
  end if;
  insert into private.chat_uploads(id,conversation_id,sender_id,kind,files) values(upload_id,target,actor,media_kind,prepared);
  return jsonb_build_object('uploaded','[]'::jsonb);
end;
$$;

create function public.chat_upload_file(upload_id uuid, file_index int)
returns jsonb language sql stable security definer set search_path='' as $$
  select b.files->file_index from private.chat_uploads b
  where b.id=upload_id and b.sender_id=auth.uid() and b.message_id is null and b.expires_at>statement_timestamp()
    and file_index between 0 and 9 and private.chat_can_access(b.conversation_id,auth.uid())
    and private.chat_media_enabled(b.conversation_id);
$$;

create function public.cancel_chat_upload(upload_id uuid)
returns void language sql security definer set search_path='' as $$
  update private.chat_uploads set expires_at=least(expires_at,clock_timestamp())
  where id=upload_id and sender_id=auth.uid() and message_id is null;
$$;

create function public.finish_chat_upload(upload_id uuid, message_caption text)
returns uuid language plpgsql security definer set search_path='' as $$
declare batch private.chat_uploads; result uuid; summary text; media text; verified jsonb;
begin
  select * into batch from private.chat_uploads where id=upload_id for update;
  if not found or batch.sender_id is distinct from auth.uid() or not private.chat_can_access(batch.conversation_id,auth.uid())
    then raise exception 'Upload unavailable' using errcode='42501'; end if;
  if batch.message_id is not null then return batch.message_id; end if;
  if not private.chat_media_enabled(batch.conversation_id) then raise exception 'Media unavailable' using errcode='42501'; end if;
  if batch.expires_at<=clock_timestamp() or message_caption is null or char_length(message_caption)>2000
    or (batch.kind='voice' and btrim(message_caption)<>'') then raise exception 'Invalid upload' using errcode='23514'; end if;
  select jsonb_agg(entry || jsonb_strip_nulls(jsonb_build_object(
    'width',o.user_metadata->'width','height',o.user_metadata->'height','duration',o.user_metadata->'duration')) order by ordinal)
  into verified
  from jsonb_array_elements(batch.files) with ordinality as f(entry,ordinal)
  join storage.objects o on o.bucket_id='chat-attachments' and o.name=entry->>'path'
    and o.metadata->>'size'=entry->>'bytes' and o.metadata->>'mimetype'=entry->>'mime'
    and case when batch.kind='photo' then
      jsonb_typeof(o.user_metadata->'width')='number' and jsonb_typeof(o.user_metadata->'height')='number'
      and (o.user_metadata->>'width')::numeric between 1 and case when (entry->>'thumbnail')::boolean then 320 else 1600 end
      and (o.user_metadata->>'height')::numeric between 1 and case when (entry->>'thumbnail')::boolean then 320 else 1600 end
    else jsonb_typeof(o.user_metadata->'duration')='number' and (o.user_metadata->>'duration')::numeric>0
      and (o.user_metadata->>'duration')::numeric<=300 end;
  if jsonb_array_length(verified) is distinct from jsonb_array_length(batch.files) then
    raise exception 'Attachments not ready' using errcode='23514';
  end if;
  media:=case when batch.kind='voice' then 'voice' when jsonb_array_length(batch.files)=2 then 'photo' else 'photos' end;
  summary:=case media when 'voice' then 'Mensagem de voz' when 'photo' then 'Foto' else jsonb_array_length(batch.files)/2||' fotos' end;
  perform set_config('pereirao.chat_media',media,true);
  if exists(select 1 from private.account_conversations where id=batch.conversation_id) then
    -- Keep the existing send checks, but use a server-generated key to prevent collision with a text request.
    result:=private.add_account_message(batch.conversation_id,summary,gen_random_uuid());
  else
    result:=private.add_conversation_message(batch.conversation_id,summary,auth.uid());
  end if;
  perform set_config('pereirao.chat_media','',true);
  update private.chat_uploads set message_id=result,caption=btrim(message_caption), files=verified where id=batch.id;
  return result;
end;
$$;

create function public.chat_attachment_path(upload_id uuid, file_index int)
returns text language sql stable security definer set search_path='' as $$
  select b.files->file_index->>'path' from private.chat_uploads b
  where b.id=upload_id and b.message_id is not null and file_index between 0 and 9
    and private.chat_can_access(b.conversation_id,auth.uid())
    and private.chat_media_enabled(b.conversation_id)
    and (exists(select 1 from private.account_messages m where m.id=b.message_id and m.conversation_id=b.conversation_id)
      or exists(select 1 from private.conversation_messages m where m.id=b.message_id and m.conversation_id=b.conversation_id));
$$;

create function public.chat_messages_with_media(target_conversation uuid,before_message uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
  with page as (select public.account_conversation_messages(target_conversation,before_message) data),
  receipt as (
    select case when c.member_a=auth.uid() then c.member_b_read_at else c.member_a_read_at end as peer_read
      from private.account_conversations c where c.id=target_conversation
    union all
    select case when c.customer_id=auth.uid() then c.business_read_at else c.customer_read_at end
      from private.conversations c where c.id=target_conversation
  )
  select jsonb_set(data,'{items}',coalesce((
    select jsonb_agg(item || case when b.id is null then '{}'::jsonb else jsonb_build_object(
      'media',jsonb_build_object('id',b.id,'kind',b.kind,'files',(
        select jsonb_agg(f-'path'-'thumbnail' order by ordinal)
        from jsonb_array_elements(b.files) with ordinality as a(f,ordinal)
        where not (f->>'thumbnail')::boolean),'caption',b.caption),
      'read',coalesce((select peer_read from receipt limit 1)>=(item->>'createdAt')::timestamptz,false)) end order by n)
    from jsonb_array_elements(data->'items') with ordinality as p(item,n)
    left join private.chat_uploads b on b.message_id=(item->>'id')::uuid and b.conversation_id=target_conversation
      and private.chat_media_enabled(target_conversation)
  ),'[]'::jsonb)) from page;
$$;

create function public.chat_conversations_with_media()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(item || jsonb_build_object('mediaEnabled', rollout.enabled)
    || case when b.id is null then '{}'::jsonb else jsonb_build_object(
    'lastMedia',jsonb_build_object('kind',b.kind,'count',case when b.kind='photo' then jsonb_array_length(b.files)/2 else 1 end,
      'duration',b.files->0->'duration')) end order by n),'[]')
  from jsonb_array_elements(public.account_conversations_query()) with ordinality as p(item,n)
  cross join lateral (select private.chat_media_enabled((item->>'id')::uuid) as enabled) rollout
  left join lateral (
    (select m.id from private.account_messages m where m.conversation_id=(item->>'id')::uuid order by m.created_at desc,m.id desc limit 1)
    union all
    (select m.id from private.conversation_messages m where m.conversation_id=(item->>'id')::uuid order by m.created_at desc,m.id desc limit 1)
  ) recent on true
  left join private.chat_uploads b on b.message_id=recent.id and b.conversation_id=(item->>'id')::uuid and rollout.enabled;
$$;

create function public.expired_chat_uploads()
returns table(id uuid, paths jsonb) language sql stable security definer set search_path='' as $$
  select b.id,b.files from private.chat_uploads b
  where b.cleaned_at is null and (
    (b.message_id is null and b.expires_at<statement_timestamp()-interval '15 minutes') or
    (b.message_id is not null
      and not exists(select 1 from private.account_messages m where m.id=b.message_id)
      and not exists(select 1 from private.conversation_messages m where m.id=b.message_id)))
  order by b.created_at limit 100;
$$;
create function public.mark_chat_upload_cleaned(upload_id uuid)
returns void language sql security definer set search_path='' as $$
  update private.chat_uploads b set cleaned_at=clock_timestamp()
  where b.id=upload_id and b.id in(select id from public.expired_chat_uploads())
    and not exists(select 1 from storage.objects o join jsonb_array_elements(b.files) f on o.name=f->>'path'
      where o.bucket_id='chat-attachments');
$$;

revoke all on function public.begin_chat_upload(uuid,uuid,text,jsonb),public.chat_upload_file(uuid,int),
 public.cancel_chat_upload(uuid),public.finish_chat_upload(uuid,text),public.chat_attachment_path(uuid,int),
 public.chat_messages_with_media(uuid,uuid),public.chat_conversations_with_media(),
 public.expired_chat_uploads(),public.mark_chat_upload_cleaned(uuid) from public,anon,authenticated;
grant execute on function public.begin_chat_upload(uuid,uuid,text,jsonb),public.chat_upload_file(uuid,int),
 public.cancel_chat_upload(uuid),public.finish_chat_upload(uuid,text),public.chat_attachment_path(uuid,int),
 public.chat_messages_with_media(uuid,uuid),public.chat_conversations_with_media() to authenticated;
grant execute on function public.expired_chat_uploads(),public.mark_chat_upload_cleaned(uuid) to service_role;

create or replace function private.queue_message_push(recipient uuid,sender uuid,conversation uuid,sender_name text,message_body text)
returns void language plpgsql security definer set search_path='' as $$
declare secret text;
begin
  if recipient=sender or not exists(select 1 from private.message_push_subscriptions where user_id=recipient) then return; end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name='pereirao_message_push_webhook' limit 1;
  if secret is null then return; end if;
  perform net.http_post(
    url:='https://yazdjiwaksamizrbqewq.supabase.co/functions/v1/message-push',
    headers:=jsonb_build_object('content-type','application/json','x-pereirao-push-secret',secret),
    body:=jsonb_build_object('recipientId',recipient,'conversationId',conversation,'senderId',sender,
      'senderName',sender_name,'mediaKind',nullif(current_setting('pereirao.chat_media',true),''))
  );
exception when others then return;
end;
$$;

notify pgrst,'reload schema';
commit;
