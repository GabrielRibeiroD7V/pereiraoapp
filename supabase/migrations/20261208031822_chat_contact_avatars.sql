begin;
set local lock_timeout='5s';

-- Enrich only conversations already visible to the caller. A personal avatar
-- takes precedence; draft or moderated professional profiles are never exposed.
create or replace function public.chat_conversations_with_media()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(item || jsonb_build_object('mediaEnabled', rollout.enabled)
    || case when contact.id is null then '{}'::jsonb else jsonb_build_object(
      'contactProfile', jsonb_build_object('businessId', contact.id, 'slug', contact.slug, 'avatarPath', contact.avatar_path)) end
    || case when b.id is null then '{}'::jsonb else jsonb_build_object(
      'lastMedia',jsonb_build_object('kind',b.kind,'count',case when b.kind='photo' then jsonb_array_length(b.files)/2 else 1 end,
        'duration',b.files->0->'duration')) end order by n),'[]')
  from jsonb_array_elements(public.account_conversations_query()) with ordinality as p(item,n)
  cross join lateral (select private.chat_media_enabled((item->>'id')::uuid) as enabled) rollout
  left join lateral (
    select company.id, company.slug, coalesce(nullif(company.profile_avatar_path,''),nullif(company.avatar_path,'')) as avatar_path
    from public.business_members member
    join public.businesses company on company.id=member.business_id
    where member.role='owner'
      and member.user_id=(case item->>'side'
        when 'account' then item->>'peerId'
        when 'professional' then item->>'customerId' end)::uuid
      and coalesce(case item->>'side'
        when 'account' then item->>'peerAvatarUrl'
        when 'professional' then item->>'customerAvatarUrl' end,'') not like 'https://%'
      and private.business_is_public(company.id)
    order by (coalesce(nullif(company.profile_avatar_path,''),nullif(company.avatar_path,'')) is not null) desc, company.id
    limit 1
  ) contact on true
  left join lateral (
    (select m.id from private.account_messages m where m.conversation_id=(item->>'id')::uuid order by m.created_at desc,m.id desc limit 1)
    union all
    (select m.id from private.conversation_messages m where m.conversation_id=(item->>'id')::uuid order by m.created_at desc,m.id desc limit 1)
  ) recent on true
  left join private.chat_uploads b on b.message_id=recent.id and b.conversation_id=(item->>'id')::uuid and rollout.enabled;
$$;

commit;
