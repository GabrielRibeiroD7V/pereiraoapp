-- PROPOSTA Fase 2: não aplicar remotamente sem autorização específica.
begin;
set local lock_timeout='5s';
-- Chave aditiva: garante que ordem e cliente do compromisso são do mesmo tenant e par.
alter table private.crm_orders add constraint crm_order_client_tenant_key unique(business_id,id,client_id);
create table private.crm_appointments(
 id uuid primary key,business_id uuid not null references public.businesses(id) on delete restrict,
 client_id uuid not null,order_id uuid,
 title text not null check(length(btrim(title)) between 1 and 160),description text not null default '' check(length(description)<=4000),notes text not null default '' check(length(notes)<=4000),
 starts_at timestamptz not null,ends_at timestamptz not null,
 timezone text not null check(timezone in('America/Campo_Grande','America/Sao_Paulo')),
 status text not null default 'scheduled' check(status in('scheduled','in_progress','completed','cancelled')),
 version integer not null default 1 check(version>0),created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),unique(business_id,id),
 check(starts_at>='2000-01-01Z'::timestamptz and ends_at<'2101-01-01Z'::timestamptz and ends_at>starts_at and ends_at-starts_at<=interval '7 days'),
 check(date_trunc('minute',starts_at)=starts_at and date_trunc('minute',ends_at)=ends_at),
 foreign key(business_id,client_id) references private.crm_clients(business_id,id) on delete restrict,
 foreign key(business_id,order_id,client_id) references private.crm_orders(business_id,id,client_id) on delete restrict
);
create index crm_appointments_business_time on private.crm_appointments(business_id,starts_at,ends_at,id);
create index crm_appointments_business_state on private.crm_appointments(business_id,status,starts_at,id);
create index crm_appointments_client on private.crm_appointments(business_id,client_id,starts_at,id);
create index crm_appointments_order on private.crm_appointments(business_id,order_id,client_id) where order_id is not null;
create table private.crm_appointment_operations(
 business_id uuid not null references public.businesses(id),request_id uuid not null,actor_id uuid references auth.users(id) on delete set null,
 payload_hash text not null,appointment_id uuid not null,created_at timestamptz not null default clock_timestamp(),primary key(business_id,request_id),
 foreign key(business_id,appointment_id) references private.crm_appointments(business_id,id) on delete restrict
);
create index crm_appointment_operation_actor on private.crm_appointment_operations(actor_id) where actor_id is not null;
alter table private.crm_appointments enable row level security;
alter table private.crm_appointment_operations enable row level security;
create policy crm_appointment_manager on private.crm_appointments for all to authenticated using(private.crm_access(business_id)) with check(private.crm_access(business_id));
revoke all on private.crm_appointments,private.crm_appointment_operations from public,anon,authenticated;
create trigger immutable_tenant before update on private.crm_appointments for each row execute function private.crm_immutable_tenant();

create function private.crm_agenda_context(business uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare zone text;hours public.business_working_hours;
begin
 if not private.crm_access(business) then raise exception 'CRM access denied' using errcode='42501';end if;
 select * into hours from public.business_working_hours where business_id=business;
 select coalesce(hours.timezone,case when c.state_code='PR' then 'America/Sao_Paulo' else 'America/Campo_Grande' end) into zone from public.businesses b join public.cities c on c.id=b.city_id where b.id=business;
 return jsonb_build_object('timezone',zone,'hours',case when hours.business_id is null then null else jsonb_build_object('enabled',hours.enabled,'timezone',hours.timezone,'schedule',hours.schedule,'acceptsOutsideHours',hours.accepts_outside_hours,'updatedAt',hours.updated_at) end);
end;$$;
revoke all on function private.crm_agenda_context(uuid) from public,anon,authenticated;

create function private.crm_agenda_conflicts(business uuid,identity uuid,a timestamptz,z timestamptz) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'starts_at',starts_at,'ends_at',ends_at,'version',version) order by starts_at,id),'[]') from private.crm_appointments
 where business_id=business and id<>identity and status in('scheduled','in_progress') and starts_at<z and ends_at>a;
$$;
revoke all on function private.crm_agenda_conflicts(uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;

create function private.crm_agenda_outside(business uuid,a timestamptz,z timestamptz) returns boolean language plpgsql stable security definer set search_path='' as $$
declare h public.business_working_hours;coverage tstzmultirange;
begin
 select * into h from public.business_working_hours where business_id=business and enabled;
 if h.business_id is null then return null;end if;
 select range_agg(tstzrange((d::date+(p->>'start')::time) at time zone h.timezone,((d::date+case when(p->>'end')::time<=(p->>'start')::time then 1 else 0 end)+(p->>'end')::time) at time zone h.timezone,'[)')) into coverage
 from generate_series((a at time zone h.timezone)::date-1,(z at time zone h.timezone)::date,interval '1 day') d
 cross join lateral jsonb_array_elements(h.schedule->extract(dow from d)::int) p;
 return not coalesce(coverage @> tstzrange(a,z,'[)'),false);
end;$$;
revoke all on function private.crm_agenda_outside(uuid,timestamptz,timestamptz) from public,anon,authenticated;

create function private.crm_agenda_read(business uuid,section text,payload jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a timestamptz;z timestamptz;zone text;q text;state text;client uuid;ord uuid;pg integer;rows jsonb;total bigint;days jsonb;identity uuid;
begin
 if not private.crm_access(business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>65536 then raise exception 'Invalid agenda query' using errcode='23514';end if;
 if section='context' then return private.crm_agenda_context(business);
 elsif section='order' then
  select to_jsonb(o)||jsonb_build_object('client_name',c.name) into rows from private.crm_orders o join private.crm_clients c on(c.business_id,c.id)=(o.business_id,o.client_id) where o.business_id=business and o.id=(payload->>'id')::uuid;
  if rows is null then raise exception 'Not found' using errcode='P0002';end if;return rows;
 elsif section='get' then
  identity:=(payload->>'id')::uuid;
  select to_jsonb(t)||jsonb_build_object('client_name',c.name,'order_title',o.title,'outside_hours',private.crm_agenda_outside(business,t.starts_at,t.ends_at),'history',(select coalesce(jsonb_agg(jsonb_build_object('action',action,'version',version,'created_at',created_at) order by id),'[]') from private.crm_audit where business_id=business and entity_id=t.id and kind='appointment')) into rows
  from private.crm_appointments t join private.crm_clients c on(c.business_id,c.id)=(t.business_id,t.client_id) left join private.crm_orders o on(o.business_id,o.id)=(t.business_id,t.order_id) where t.business_id=business and t.id=identity;
  if rows is null then raise exception 'Not found' using errcode='P0002';end if;return rows;
 elsif section not in('list','history') then raise exception 'Unknown agenda section' using errcode='23514';end if;
 a:=case when section='history' then '2000-01-01Z'::timestamptz else(payload->>'from')::timestamptz end;z:=case when section='history' then '2101-01-01Z'::timestamptz else(payload->>'to')::timestamptz end;q:=coalesce(payload->>'q','');state:=coalesce(payload->>'status','');pg:=coalesce((payload->>'page')::integer,1);client:=nullif(payload->>'client_id','')::uuid;ord:=nullif(payload->>'order_id','')::uuid;
 if a is null or z is null or not isfinite(a) or not isfinite(z) or z<=a or (section='list' and z-a>interval '370 days') or(section='history' and client is null and ord is null) or length(q)>200 or pg not between 1 and 10000 or state not in('','scheduled','in_progress','completed','cancelled') then raise exception 'Invalid agenda range' using errcode='23514';end if;
 zone:=private.crm_agenda_context(business)->>'timezone';
 select count(*) into total from private.crm_appointments t join private.crm_clients c on(c.business_id,c.id)=(t.business_id,t.client_id) where t.business_id=business and t.starts_at<z and t.ends_at>a and (state='' or t.status=state) and(client is null or t.client_id=client) and(ord is null or t.order_id=ord) and(t.title||' '||t.description||' '||c.name) ilike '%'||q||'%';
 select coalesce(jsonb_agg(to_jsonb(r) order by r.starts_at,r.id),'[]') into rows from(select t.*,c.name as client_name from private.crm_appointments t join private.crm_clients c on(c.business_id,c.id)=(t.business_id,t.client_id) where t.business_id=business and t.starts_at<z and t.ends_at>a and(state='' or t.status=state) and(client is null or t.client_id=client) and(ord is null or t.order_id=ord) and(t.title||' '||t.description||' '||c.name) ilike '%'||q||'%' order by t.starts_at,t.id limit 20 offset(pg-1)*20)r;
 if section='history' then days:='{}';else
 select coalesce(jsonb_object_agg(day,count),'{}') into days from(select d::date::text as day,count(t.id) from generate_series((a at time zone zone)::date,((z-interval '1 microsecond') at time zone zone)::date,interval '1 day') d
 left join private.crm_appointments t on t.business_id=business and t.starts_at<((d::date+1)::timestamp at time zone zone) and t.ends_at>(d::date::timestamp at time zone zone) and(state='' or t.status=state) and(client is null or t.client_id=client) and(ord is null or t.order_id=ord)
 left join private.crm_clients c on(c.business_id,c.id)=(t.business_id,t.client_id)
 where t.id is null or(t.title||' '||t.description||' '||c.name) ilike '%'||q||'%' group by d)r;end if;
 return jsonb_build_object('items',rows,'total',total,'page',pg,'page_size',20,'days',days,'timezone',zone);
end;$$;
revoke all on function private.crm_agenda_read(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.crm_agenda_read(uuid,text,jsonb) to authenticated;
create function public.crm_agenda_query(target_business uuid,section text default 'list',payload jsonb default '{}') returns jsonb language sql stable security invoker set search_path='' as $$select private.crm_agenda_read(target_business,section,payload);$$;
revoke all on function public.crm_agenda_query(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.crm_agenda_query(uuid,text,jsonb) to authenticated;

create function private.crm_agenda_write(business uuid,command text,identity uuid,expected_version integer,request_id uuid,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare old private.crm_appointments;receipt private.crm_appointment_operations;a timestamptz;z timestamptz;client uuid;ord uuid;zone text;conflicts jsonb;token text;hash text;state text;action text;result jsonb;
begin
 if not private.crm_access(business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if command is null or command not in('save','status') or identity is null or expected_version is null or expected_version<0 or request_id is null or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>65536 or payload?'business_id' then raise exception 'Invalid agenda command' using errcode='23514';end if;
 perform pg_advisory_xact_lock(hashtextextended('crm:'||business::text,0));
 if not private.crm_access(business) then raise exception 'CRM access revoked' using errcode='42501';end if;
 hash:=encode(extensions.digest(jsonb_build_array(command,identity,expected_version,payload)::text,'sha256'),'hex');
 select * into receipt from private.crm_appointment_operations where business_id=business and crm_appointment_operations.request_id=crm_agenda_write.request_id;
 if found then
  if receipt.actor_id is distinct from auth.uid() or receipt.payload_hash<>hash then raise exception 'Request reuse mismatch' using errcode='23514';end if;
  return jsonb_build_object('saved',true,'appointment',private.crm_agenda_read(business,'get',jsonb_build_object('id',receipt.appointment_id)));
 end if;
 select * into old from private.crm_appointments where business_id=business and id=identity for update;
 if(old.id is null and expected_version<>0) or(old.id is not null and old.version<>expected_version) then raise exception 'Appointment changed' using errcode='40001';end if;
 if command='save' then
  if old.id is not null and old.status<>'scheduled' then raise exception 'Appointment cannot be edited' using errcode='23514';end if;
  client:=(payload->>'client_id')::uuid;ord:=nullif(payload->>'order_id','')::uuid;
  if client is null or not exists(select 1 from private.crm_clients where business_id=business and id=client and(archived_at is null or id=old.client_id)) then raise exception 'Client unavailable' using errcode='23514';end if;
  zone:=private.crm_agenda_context(business)->>'timezone';
  if payload->>'timezone' is distinct from zone then raise exception 'Agenda timezone changed; refresh context' using errcode='40001';end if;
  -- ISO com offset obrigatório evita depender do fuso da conexão; precisão de minuto.
  if coalesce(payload->>'starts_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$' or coalesce(payload->>'ends_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.000)?(?:Z|[+-]\d{2}:\d{2})$' then raise exception 'Explicit timestamps required' using errcode='23514';end if;
  a:=(payload->>'starts_at')::timestamptz;z:=(payload->>'ends_at')::timestamptz;
  if not isfinite(a) or not isfinite(z) or a<'2000-01-01Z'::timestamptz or z>='2101-01-01Z'::timestamptz or z<=a or z-a>interval '7 days' then raise exception 'Invalid appointment time' using errcode='23514';end if;
  conflicts:=private.crm_agenda_conflicts(business,identity,a,z);token:=encode(extensions.digest(jsonb_build_array(identity,client,ord,a,z,conflicts)::text,'sha256'),'hex');
  if jsonb_array_length(conflicts)>0 and payload->>'conflict_token' is distinct from token then return jsonb_build_object('saved',false,'conflicts',conflicts,'conflict_token',token);end if;
  insert into private.crm_appointments(id,business_id,client_id,order_id,title,description,notes,starts_at,ends_at,timezone) values(identity,business,client,ord,btrim(payload->>'title'),btrim(coalesce(payload->>'description','')),btrim(coalesce(payload->>'notes','')),a,z,zone)
  on conflict(id) do update set client_id=excluded.client_id,order_id=excluded.order_id,title=excluded.title,description=excluded.description,notes=excluded.notes,starts_at=excluded.starts_at,ends_at=excluded.ends_at,timezone=excluded.timezone,version=crm_appointments.version+1,updated_at=clock_timestamp() where crm_appointments.business_id=business;
  if not found then raise exception 'Identity conflict' using errcode='23514';end if;
  action:=case when old.id is null then 'appointment_create' when old.starts_at<>a or old.ends_at<>z then 'appointment_reschedule' else 'appointment_edit' end;
 else
  state:=payload->>'status';
  if old.id is null or state is null or not((old.status='scheduled' and state in('in_progress','completed','cancelled')) or(old.status='in_progress' and state in('completed','cancelled'))) then raise exception 'Invalid appointment transition' using errcode='23514';end if;
  update private.crm_appointments set status=state,version=version+1,updated_at=clock_timestamp() where business_id=business and id=identity;
  action:='appointment_'||state;
 end if;
 select to_jsonb(t) into result from private.crm_appointments t where business_id=business and id=identity;
 insert into private.crm_appointment_operations(business_id,request_id,actor_id,payload_hash,appointment_id) values(business,request_id,auth.uid(),hash,identity);
 insert into private.crm_audit(business_id,actor_id,entity_id,kind,action,version) values(business,auth.uid(),identity,'appointment',action,(result->>'version')::integer);
 return jsonb_build_object('saved',true,'appointment',private.crm_agenda_read(business,'get',jsonb_build_object('id',identity)),'outside_hours',private.crm_agenda_outside(business,(result->>'starts_at')::timestamptz,(result->>'ends_at')::timestamptz));
end;$$;
revoke all on function private.crm_agenda_write(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.crm_agenda_write(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
create function public.crm_agenda_command(target_business uuid,command text,identity uuid,expected_version integer,request_id uuid,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.crm_agenda_write(target_business,command,identity,expected_version,request_id,payload);$$;
revoke all on function public.crm_agenda_command(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.crm_agenda_command(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
