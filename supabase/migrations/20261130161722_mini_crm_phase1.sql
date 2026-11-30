-- PROPOSTA Fase 1. Não aplicar remotamente sem revisão/autorização específica.
-- Sem alterações de usuários, negócios existentes, mensagens, assinaturas ou cobrança.
begin;
set local lock_timeout='5s';
create function private.crm_access(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and private.account_enabled(auth.uid())
 and exists(select 1 from public.business_members m where m.business_id=target and m.user_id=auth.uid() and m.role in('owner','admin'))
 and not exists(select 1 from private.business_moderation m where m.business_id=target and m.suspended)
 and exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now()))
 and exists(select 1 from public.businesses b where b.id=target and b.deleted_at is null and b.status<>'suspended'),false);
$$;
revoke all on function private.crm_access(uuid) from public,anon,authenticated;
grant execute on function private.crm_access(uuid) to authenticated;

create table private.crm_clients(
 id uuid primary key,business_id uuid not null references public.businesses(id) on delete restrict,
 name text not null check(length(btrim(name)) between 1 and 160),phone text not null default '' check(phone='' or phone ~ '^[0-9]{10,15}$'),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^[0-9]{10,15}$'),email text not null default '' check(length(email)<=254 and (email='' or email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')),
 address text not null default '' check(length(address)<=500),notes text not null default '' check(length(notes)<=4000),
 archived_at timestamptz,version integer not null default 1 check(version>0),created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),unique(business_id,id)
);
create index crm_clients_business on private.crm_clients(business_id,archived_at,created_at desc,id);
create table private.crm_estimates(
 id uuid primary key,business_id uuid not null references public.businesses(id) on delete restrict,client_id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 160),description text not null default '' check(length(description)<=4000),
 status text not null default 'draft' check(status in('draft','sent','approved','refused','cancelled')),
 total_cents bigint not null default 0 check(total_cents between 0 and 100000000000),version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),unique(business_id,id),
 foreign key(business_id,client_id) references private.crm_clients(business_id,id) on delete restrict
);
create index crm_estimates_business on private.crm_estimates(business_id,status,created_at desc,id);
create index crm_estimates_client on private.crm_estimates(business_id,client_id,created_at desc,id);
-- Índice único aditivo necessário à FK composta; não altera ofertas ou seus preços.
alter table public.business_offers add constraint crm_offer_tenant_key unique(id,business_id);
create table private.crm_estimate_items(
 id uuid primary key default gen_random_uuid(),business_id uuid not null,estimate_id uuid not null,position integer not null check(position between 0 and 49),
 description text not null check(length(btrim(description)) between 1 and 1000),quantity numeric(12,3) not null check(quantity>0 and quantity<=10000),
 unit_cents bigint not null check(unit_cents between 0 and 100000000),total_cents bigint generated always as(round(quantity*unit_cents)::bigint) stored,
 offer_id uuid,service_id uuid,check(num_nonnulls(offer_id,service_id)<=1),unique(business_id,estimate_id,position),
 foreign key(business_id,estimate_id) references private.crm_estimates(business_id,id) on delete cascade,
 foreign key(offer_id,business_id) references public.business_offers(id,business_id) on delete set null(offer_id),
 foreign key(service_id,business_id) references public.services(id,business_id) on delete set null(service_id)
);
create index crm_items_offer on private.crm_estimate_items(offer_id,business_id) where offer_id is not null;
create index crm_items_service on private.crm_estimate_items(service_id,business_id) where service_id is not null;
create table private.crm_orders(
 id uuid primary key,business_id uuid not null references public.businesses(id) on delete restrict,client_id uuid not null,estimate_id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 160),description text not null check(length(description)<=4000),total_cents bigint not null check(total_cents between 0 and 100000000000),
 status text not null default 'planned' check(status in('planned','in_progress','completed','cancelled')),version integer not null default 1 check(version>0),
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),unique(business_id,estimate_id),unique(business_id,id),
 foreign key(business_id,client_id) references private.crm_clients(business_id,id),foreign key(business_id,estimate_id) references private.crm_estimates(business_id,id)
);
create index crm_orders_business on private.crm_orders(business_id,status,created_at desc,id);
create index crm_orders_client on private.crm_orders(business_id,client_id,created_at desc,id);
create table private.crm_operations(
 business_id uuid not null references public.businesses(id),request_id uuid not null,actor_id uuid references auth.users(id) on delete set null,
 command text not null,payload_hash text not null,result_kind text not null check(result_kind in('client','estimate','order')),result_id uuid not null,created_at timestamptz not null default clock_timestamp(),primary key(business_id,request_id)
);
create index crm_operations_created on private.crm_operations(created_at);
create index crm_operations_actor on private.crm_operations(actor_id) where actor_id is not null;
create table private.crm_audit(
 id bigint generated always as identity primary key,business_id uuid not null references public.businesses(id),actor_id uuid references auth.users(id) on delete set null,
 entity_id uuid not null,kind text not null,action text not null,version integer not null,created_at timestamptz not null default clock_timestamp()
);
create index crm_audit_business on private.crm_audit(business_id,created_at desc,id);
create index crm_audit_actor on private.crm_audit(actor_id) where actor_id is not null;

create function private.crm_immutable_tenant() returns trigger language plpgsql set search_path='' as $$
begin
 if new.business_id is distinct from old.business_id or new.id is distinct from old.id then raise exception 'Tenant and identity are immutable' using errcode='42501';end if;return new;
end;$$;
revoke all on function private.crm_immutable_tenant() from public,anon,authenticated;
do $$declare t text;begin
 foreach t in array array['crm_clients','crm_estimates','crm_estimate_items','crm_orders'] loop
  execute format('alter table private.%I enable row level security',t);
  execute format('create policy crm_manager on private.%I for all to authenticated using(private.crm_access(business_id)) with check(private.crm_access(business_id))',t);
  execute format('create trigger immutable_tenant before update on private.%I for each row execute function private.crm_immutable_tenant()',t);
  execute format('revoke all on private.%I from public,anon,authenticated',t);
 end loop;
end;$$;
alter table private.crm_operations enable row level security;
alter table private.crm_audit enable row level security;
revoke all on private.crm_operations,private.crm_audit from public,anon,authenticated;

create function private.crm_business_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.account_enabled(auth.uid()) then raise exception 'Authentication required' using errcode='42501';end if;
 return(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'type',b.type,'role',m.role) order by b.name,b.id),'[]') from public.businesses b join public.business_members m on m.business_id=b.id and m.user_id=auth.uid() and m.role in('owner','admin') where private.crm_access(b.id));
end;$$;
revoke all on function private.crm_business_list() from public,anon,authenticated;
grant execute on function private.crm_business_list() to authenticated;
create function public.crm_businesses() returns jsonb language sql stable security invoker set search_path='' as $$select private.crm_business_list();$$;
revoke all on function public.crm_businesses() from public,anon,authenticated;
grant execute on function public.crm_businesses() to authenticated;

create function private.crm_read(target_business uuid,section text,q text,include_archived boolean,page_number integer,target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;total bigint;skip integer;digits text;
begin
 if not private.crm_access(target_business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if section is null or q is null or length(q)>200 or page_number is null or page_number not between 1 and 10000 then raise exception 'Invalid query' using errcode='23514';end if;
 skip:=(page_number-1)*20;digits:=regexp_replace(q,'[^0-9]','','g');
 if section='dashboard' then return jsonb_build_object(
  'clients',(select count(*) from private.crm_clients where business_id=target_business and archived_at is null),
  'open_estimates',(select count(*) from private.crm_estimates where business_id=target_business and status in('draft','sent')),
  'active_orders',(select count(*) from private.crm_orders where business_id=target_business and status in('planned','in_progress')),
  'approved_estimates',(select count(*) from private.crm_estimates where business_id=target_business and status='approved'));
 elsif section='clients' then
  select count(*) into total from private.crm_clients c where c.business_id=target_business and (include_archived or c.archived_at is null) and ((c.name||' '||c.phone||' '||c.whatsapp||' '||c.email) ilike '%'||q||'%' or (digits<>'' and (c.phone||' '||c.whatsapp) like '%'||digits||'%'));
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]') into result from(select c.* from private.crm_clients c where c.business_id=target_business and (include_archived or c.archived_at is null) and ((c.name||' '||c.phone||' '||c.whatsapp||' '||c.email) ilike '%'||q||'%' or(digits<>'' and(c.phone||' '||c.whatsapp) like '%'||digits||'%')) order by c.created_at desc,c.id limit 20 offset skip)t;
 elsif section='client' then
  select to_jsonb(c)||jsonb_build_object('estimates',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') from(select e.* from private.crm_estimates e where e.business_id=target_business and e.client_id=c.id order by e.created_at desc limit 50)t),'orders',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') from(select o.* from private.crm_orders o where o.business_id=target_business and o.client_id=c.id order by o.created_at desc limit 50)t)) into result from private.crm_clients c where c.business_id=target_business and c.id=target_id;
  if result is null then raise exception 'Not found' using errcode='P0002';end if;return result;
 elsif section='estimates' then
  select count(*) into total from private.crm_estimates e join private.crm_clients c on(c.business_id,c.id)=(e.business_id,e.client_id) where e.business_id=target_business and (e.title||' '||c.name) ilike '%'||q||'%';
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]') into result from(select e.*,c.name as client_name,(select o.id from private.crm_orders o where o.business_id=e.business_id and o.estimate_id=e.id) as order_id from private.crm_estimates e join private.crm_clients c on(c.business_id,c.id)=(e.business_id,e.client_id) where e.business_id=target_business and(e.title||' '||c.name) ilike '%'||q||'%' order by e.created_at desc,e.id limit 20 offset skip)t;
 elsif section='estimate' then
  select to_jsonb(e)||jsonb_build_object('client_name',c.name,'order_id',(select o.id from private.crm_orders o where o.business_id=e.business_id and o.estimate_id=e.id),'items',(select coalesce(jsonb_agg(to_jsonb(i) order by i.position),'[]') from private.crm_estimate_items i where i.business_id=e.business_id and i.estimate_id=e.id)) into result from private.crm_estimates e join private.crm_clients c on(c.business_id,c.id)=(e.business_id,e.client_id) where e.business_id=target_business and e.id=target_id;
  if result is null then raise exception 'Not found' using errcode='P0002';end if;return result;
 elsif section='orders' then
  select count(*) into total from private.crm_orders o join private.crm_clients c on(c.business_id,c.id)=(o.business_id,o.client_id) where o.business_id=target_business and(o.title||' '||c.name) ilike '%'||q||'%';
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]') into result from(select o.*,c.name as client_name from private.crm_orders o join private.crm_clients c on(c.business_id,c.id)=(o.business_id,o.client_id) where o.business_id=target_business and(o.title||' '||c.name) ilike '%'||q||'%' order by o.created_at desc,o.id limit 20 offset skip)t;
 elsif section='catalog' then
  return(select coalesce(jsonb_agg(to_jsonb(t) order by t.name),'[]') from(
   select id,'offer' as source,name,description,price_amount_cents as price_cents from public.business_offers where business_id=target_business and deleted_at is null and active
   union all select id,'service',name,description,price_amount_cents from public.services where business_id=target_business and active)t);
 else raise exception 'Unknown CRM section' using errcode='23514';end if;
 return jsonb_build_object('items',result,'total',total,'page',page_number,'page_size',20);
end;$$;
revoke all on function private.crm_read(uuid,text,text,boolean,integer,uuid) from public,anon,authenticated;
grant execute on function private.crm_read(uuid,text,text,boolean,integer,uuid) to authenticated;
create function public.crm_query(target_business uuid,section text default 'dashboard',q text default '',include_archived boolean default false,page_number integer default 1,target_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$select private.crm_read(target_business,section,q,include_archived,page_number,target_id);$$;
revoke all on function public.crm_query(uuid,text,text,boolean,integer,uuid) from public,anon,authenticated;
grant execute on function public.crm_query(uuid,text,text,boolean,integer,uuid) to authenticated;

create function private.crm_result(target_business uuid,kind text,target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if kind='client' then return(select to_jsonb(c) from private.crm_clients c where c.business_id=target_business and c.id=target_id);
 elsif kind='estimate' then return private.crm_read(target_business,'estimate','',false,1,target_id);
 else return(select to_jsonb(o) from private.crm_orders o where o.business_id=target_business and o.id=target_id);end if;
end;$$;
revoke all on function private.crm_result(uuid,text,uuid) from public,anon,authenticated;

create function private.crm_write(target_business uuid,command text,entity_id uuid,expected_version integer,request_id uuid,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c private.crm_clients;e private.crm_estimates;o private.crm_orders;op private.crm_operations;v_id uuid:=entity_id;kind text;hash text;item jsonb;qty numeric;unit bigint;pos integer:=0;v_status text;audit_action text:=command;result jsonb;
begin
 if not private.crm_access(target_business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if command is null or command not in('client_save','client_archive','estimate_save','estimate_status','order_create','order_status') or entity_id is null or request_id is null or expected_version is null or expected_version<0 or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>65536 or payload?'business_id' then raise exception 'Invalid CRM command' using errcode='23514';end if;
 perform pg_advisory_xact_lock(hashtextextended('crm:'||target_business::text,0));
 if not private.crm_access(target_business) then raise exception 'CRM access revoked' using errcode='42501';end if;
 hash:=encode(extensions.digest(jsonb_build_array(command,entity_id,expected_version,payload)::text,'sha256'),'hex');
 select * into op from private.crm_operations x where x.business_id=target_business and x.request_id=crm_write.request_id;
 if found then
  if op.actor_id is distinct from auth.uid() or op.payload_hash<>hash then raise exception 'Request reuse mismatch' using errcode='23514';end if;
  return private.crm_result(target_business,op.result_kind,op.result_id);
 end if;
 if command in('client_save','client_archive') then
  kind:='client';select * into c from private.crm_clients x where x.business_id=target_business and x.id=entity_id for update;
  if (c.id is null and expected_version<>0) or(c.id is not null and c.version<>expected_version) then raise exception 'Client changed' using errcode='40001';end if;
  if command='client_save' then
   if c.id is null and (select count(*) from private.crm_clients where business_id=target_business)>=10000 then raise exception 'Client limit' using errcode='54000';end if;
   insert into private.crm_clients(id,business_id,name,phone,whatsapp,email,address,notes) values(entity_id,target_business,btrim(payload->>'name'),coalesce(payload->>'phone',''),coalesce(payload->>'whatsapp',''),btrim(coalesce(payload->>'email','')),btrim(coalesce(payload->>'address','')),btrim(coalesce(payload->>'notes','')))
   on conflict(id) do update set name=excluded.name,phone=excluded.phone,whatsapp=excluded.whatsapp,email=excluded.email,address=excluded.address,notes=excluded.notes,version=crm_clients.version+1,updated_at=clock_timestamp() where crm_clients.business_id=target_business;
   if not found then raise exception 'Client identity conflict' using errcode='23514';end if;
  else
   if c.id is null or jsonb_typeof(payload->'archived') is distinct from 'boolean' then raise exception 'Invalid archive' using errcode='23514';end if;
   update private.crm_clients set archived_at=case when(payload->>'archived')::boolean then clock_timestamp() else null end,version=version+1,updated_at=clock_timestamp() where business_id=target_business and id=entity_id;
  end if;
 elsif command='estimate_save' then
  kind:='estimate';select * into e from private.crm_estimates x where x.business_id=target_business and x.id=entity_id for update;
  if(e.id is null and expected_version<>0) or(e.id is not null and(e.version<>expected_version or e.status<>'draft')) then raise exception 'Estimate changed or immutable' using errcode='40001';end if;
  if not exists(select 1 from private.crm_clients where business_id=target_business and id=(payload->>'client_id')::uuid and archived_at is null) then raise exception 'Client unavailable' using errcode='23514';end if;
  if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') not between 1 and 50 then raise exception 'Use 1 to 50 items' using errcode='23514';end if;
  insert into private.crm_estimates(id,business_id,client_id,title,description) values(entity_id,target_business,(payload->>'client_id')::uuid,btrim(payload->>'title'),btrim(coalesce(payload->>'description','')))
  on conflict(id) do update set client_id=excluded.client_id,title=excluded.title,description=excluded.description,version=crm_estimates.version+1,updated_at=clock_timestamp() where crm_estimates.business_id=target_business;
  if not found then raise exception 'Estimate identity conflict' using errcode='23514';end if;
  delete from private.crm_estimate_items where business_id=target_business and estimate_id=entity_id;
  for item in select value from jsonb_array_elements(payload->'items') loop
   qty:=(item->>'quantity')::numeric;unit:=(item->>'unit_cents')::bigint;
   if qty is null or qty<>round(qty,3) or item->>'unit_cents' !~ '^[0-9]+$' then raise exception 'Invalid amount' using errcode='23514';end if;
   insert into private.crm_estimate_items(business_id,estimate_id,position,description,quantity,unit_cents,offer_id,service_id)
   values(target_business,entity_id,pos,btrim(item->>'description'),qty,unit,nullif(item->>'offer_id','')::uuid,nullif(item->>'service_id','')::uuid);pos:=pos+1;
  end loop;
  update private.crm_estimates set total_cents=(select sum(total_cents) from private.crm_estimate_items where business_id=target_business and estimate_id=entity_id) where business_id=target_business and id=entity_id;
 elsif command='estimate_status' then
  kind:='estimate';select * into e from private.crm_estimates x where x.business_id=target_business and x.id=entity_id for update;v_status:=payload->>'status';
  if e.id is null or e.version<>expected_version then raise exception 'Estimate changed' using errcode='40001';end if;
  if v_status is null or not((e.status='draft' and v_status in('sent','cancelled')) or(e.status='sent' and v_status in('approved','refused','cancelled')) or(e.status='approved' and v_status='cancelled' and not exists(select 1 from private.crm_orders where business_id=target_business and estimate_id=e.id))) then raise exception 'Invalid estimate transition' using errcode='23514';end if;
  update private.crm_estimates set status=v_status,version=version+1,updated_at=clock_timestamp() where business_id=target_business and id=entity_id;
 elsif command='order_create' then
  kind:='order';select * into e from private.crm_estimates x where x.business_id=target_business and x.id=(payload->>'estimate_id')::uuid for update;
  if e.id is null or e.version<>expected_version or e.status<>'approved' or not exists(select 1 from private.crm_clients where business_id=target_business and id=e.client_id and archived_at is null) then raise exception 'Approved estimate required' using errcode='23514';end if;
  select * into o from private.crm_orders where business_id=target_business and estimate_id=e.id;
  if o.id is not null then v_id:=o.id;audit_action:='order_reused';
  else insert into private.crm_orders(id,business_id,client_id,estimate_id,title,description,total_cents) values(entity_id,target_business,e.client_id,e.id,e.title,e.description,e.total_cents);end if;
 elsif command='order_status' then
  kind:='order';select * into o from private.crm_orders x where x.business_id=target_business and x.id=entity_id for update;v_status:=payload->>'status';
  if o.id is null or o.version<>expected_version then raise exception 'Order changed' using errcode='40001';end if;
  if v_status is null or not((o.status='planned' and v_status in('in_progress','cancelled')) or(o.status='in_progress' and v_status in('completed','cancelled'))) then raise exception 'Invalid order transition' using errcode='23514';end if;
  update private.crm_orders set status=v_status,version=version+1,updated_at=clock_timestamp() where business_id=target_business and id=entity_id;
 else raise exception 'Unknown CRM command' using errcode='23514';end if;
 result:=private.crm_result(target_business,kind,v_id);
 insert into private.crm_operations(business_id,request_id,actor_id,command,payload_hash,result_kind,result_id) values(target_business,request_id,auth.uid(),command,hash,kind,v_id);
 insert into private.crm_audit(business_id,actor_id,entity_id,kind,action,version) values(target_business,auth.uid(),v_id,kind,audit_action,(result->>'version')::integer);
 return result;
end;$$;
revoke all on function private.crm_write(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.crm_write(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
create function public.crm_command(target_business uuid,command text,entity_id uuid,expected_version integer,request_id uuid,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.crm_write(target_business,command,entity_id,expected_version,request_id,payload);$$;
revoke all on function public.crm_command(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.crm_command(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
