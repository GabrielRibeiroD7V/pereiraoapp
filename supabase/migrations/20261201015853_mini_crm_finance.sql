-- PROPOSTA Fase 3. Financeiro MANUAL do negócio, sem Asaas, cobrança ou movimentação.
-- Não aplicar remotamente sem autorização específica.
begin;
set local lock_timeout='5s';
create table private.crm_finance_entries(
 id uuid primary key,business_id uuid not null references public.businesses(id) on delete restrict,
 kind text not null check(kind in('income','expense')),
 description text not null check(length(btrim(description)) between 1 and 200),
 category text check(category in('materials','transport','rent','energy','staff','equipment','taxes','other')),
 client_id uuid,order_id uuid,total_cents bigint not null check(total_cents between 1 and 100000000000),
 due_date date not null check(due_date between '2000-01-01' and '2100-12-31'),
 notes text not null default '' check(length(notes)<=4000),state text not null default 'active' check(state in('active','cancelled')),
 version integer not null default 1 check(version>0),created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 unique(business_id,id),
 check((kind='expense' and category is not null and client_id is null and order_id is null) or(kind='income' and category is null)),
 check(order_id is null or client_id is not null),
 foreign key(business_id,client_id) references private.crm_clients(business_id,id) on delete restrict,
 foreign key(business_id,order_id,client_id) references private.crm_orders(business_id,id,client_id) on delete restrict
);
-- Uma única receita por ordem, inclusive cancelada; restauração explícita preserva o mesmo ID.
create unique index crm_finance_order_once on private.crm_finance_entries(business_id,order_id) where order_id is not null;
create index crm_finance_entry_due on private.crm_finance_entries(business_id,due_date,id);
create index crm_finance_entry_client on private.crm_finance_entries(business_id,client_id,due_date,id) where client_id is not null;
create table private.crm_finance_settlements(
 id uuid primary key,business_id uuid not null,entry_id uuid not null,
 amount_cents bigint not null check(amount_cents<>0 and abs(amount_cents)<=100000000000),
 effective_date date not null check(effective_date between '2000-01-01' and '2100-12-31'),
 method text not null check(method in('pix','cash','card','transfer','other')),
 reversal_of uuid,reason text not null default '' check(length(reason)<=1000),
 actor_id uuid references auth.users(id) on delete set null,created_at timestamptz not null default clock_timestamp(),
 unique(business_id,entry_id,id),
 check((reversal_of is null and amount_cents>0) or(reversal_of is not null and amount_cents<0 and length(btrim(reason))>=5)),
 foreign key(business_id,entry_id) references private.crm_finance_entries(business_id,id) on delete restrict,
 foreign key(business_id,entry_id,reversal_of) references private.crm_finance_settlements(business_id,entry_id,id) on delete restrict
);
create unique index crm_finance_reverse_once on private.crm_finance_settlements(business_id,entry_id,reversal_of) where reversal_of is not null;
create index crm_finance_cash_date on private.crm_finance_settlements(business_id,effective_date,entry_id,id);
create index crm_finance_settlement_actor on private.crm_finance_settlements(actor_id) where actor_id is not null;
create table private.crm_finance_operations(
 business_id uuid not null references public.businesses(id),request_id uuid not null,actor_id uuid references auth.users(id) on delete set null,
 payload_hash text not null,entry_id uuid not null,before_state jsonb,after_state jsonb not null,version integer not null check(version>0),reason text not null default '' check(length(reason)<=1000),created_at timestamptz not null default clock_timestamp(),primary key(business_id,request_id),unique(business_id,entry_id,version),
 foreign key(business_id,entry_id) references private.crm_finance_entries(business_id,id) on delete restrict
);
create index crm_finance_operation_actor on private.crm_finance_operations(actor_id) where actor_id is not null;
alter table private.crm_finance_entries enable row level security;
alter table private.crm_finance_settlements enable row level security;
alter table private.crm_finance_operations enable row level security;
create policy crm_finance_manager on private.crm_finance_entries for all to authenticated using(private.crm_access(business_id)) with check(private.crm_access(business_id));
create policy crm_finance_settlement_manager on private.crm_finance_settlements for select to authenticated using(private.crm_access(business_id));
revoke all on private.crm_finance_entries,private.crm_finance_settlements,private.crm_finance_operations from public,anon,authenticated;
create trigger immutable_tenant before update on private.crm_finance_entries for each row execute function private.crm_immutable_tenant();
create function private.crm_finance_preserve_settlement() returns trigger language plpgsql set search_path='' as $$
begin
 -- Exclusivamente a anonimização do ator por FK auth.users pode mudar; valores/histórico são imutáveis.
 if tg_op='UPDATE' and new.actor_id is null and old.actor_id is not null and (to_jsonb(new)-'actor_id')=(to_jsonb(old)-'actor_id') then return new;end if;
 raise exception 'Settlement history is immutable; append a reversal' using errcode='42501';
end;$$;
revoke all on function private.crm_finance_preserve_settlement() from public,anon,authenticated;
create trigger preserve_settlement before update or delete on private.crm_finance_settlements for each row execute function private.crm_finance_preserve_settlement();
create view private.crm_finance_balances with(security_invoker=true) as
 select e.*,coalesce(s.paid_cents,0)::bigint as paid_cents,(e.total_cents-coalesce(s.paid_cents,0))::bigint as balance_cents,
 case when e.state='cancelled' then 'cancelled' when coalesce(s.paid_cents,0)=0 then 'pending' when s.paid_cents=e.total_cents then 'settled' else 'partial' end as status,
 c.name as client_name,o.title as order_title
 from private.crm_finance_entries e left join lateral(select sum(amount_cents) as paid_cents from private.crm_finance_settlements where business_id=e.business_id and entry_id=e.id)s on true
 left join private.crm_clients c on(c.business_id,c.id)=(e.business_id,e.client_id)
 left join private.crm_orders o on(o.business_id,o.id)=(e.business_id,e.order_id);
revoke all on private.crm_finance_balances from public,anon,authenticated;
create function private.crm_finance_date(raw text) returns date language plpgsql immutable set search_path='' as $$
declare d date;begin
 if raw is null or raw !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Date required' using errcode='23514';end if;
 d:=raw::date;if d not between '2000-01-01' and '2100-12-31' then raise exception 'Invalid date' using errcode='23514';end if;return d;
end;$$;
revoke all on function private.crm_finance_date(text) from public,anon,authenticated;
create function private.crm_finance_read(business uuid,section text,payload jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a date;z date;today date;zone text;v_kind text;v_category text;client uuid;q text;v_state text;basis text;pg int;rows jsonb;monthly jsonb;total bigint;identity uuid;
begin
 if not private.crm_access(business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if section is null or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>65536 then raise exception 'Invalid finance query' using errcode='23514';end if;
 zone:=private.crm_agenda_context(business)->>'timezone';today:=(now() at time zone zone)::date;
 if section='context' then return jsonb_build_object('timezone',zone,'today',today);
 elsif section='order' then
  select to_jsonb(o)||jsonb_build_object('client_name',c.name,'finance_entry_id',(select id from private.crm_finance_entries where business_id=business and order_id=o.id)) into rows from private.crm_orders o join private.crm_clients c on(c.business_id,c.id)=(o.business_id,o.client_id) where o.business_id=business and o.id=(payload->>'id')::uuid;
  if rows is null then raise exception 'Not found' using errcode='P0002';end if;return rows;
 elsif section='get' then
  identity:=(payload->>'id')::uuid;pg:=coalesce((payload->>'history_page')::int,1);
  if pg not between 1 and 10000 then raise exception 'Invalid history page' using errcode='23514';end if;
  select to_jsonb(e)||jsonb_build_object(
   'settlement_count',(select count(*) from private.crm_finance_settlements where business_id=business and entry_id=e.id),
   'history_count',(select count(*) from private.crm_audit where business_id=business and kind='finance' and entity_id=e.id),
   'history_page',pg,'page_size',20,
   'settlements',(select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('reversed',exists(select 1 from private.crm_finance_settlements r where r.business_id=business and r.reversal_of=s.id)) order by s.created_at desc,s.id desc),'[]') from(select * from private.crm_finance_settlements where business_id=business and entry_id=e.id order by created_at desc,id desc limit 20 offset(pg-1)*20)s),
   'history',(select coalesce(jsonb_agg(jsonb_build_object('action',a.action,'version',a.version,'created_at',a.created_at,'before_total_cents',(select op.before_state->'total_cents' from private.crm_finance_operations op where op.business_id=business and op.entry_id=e.id and op.version=a.version),'after_total_cents',(select op.after_state->'total_cents' from private.crm_finance_operations op where op.business_id=business and op.entry_id=e.id and op.version=a.version),'before_paid_cents',(select op.before_state->'paid_cents' from private.crm_finance_operations op where op.business_id=business and op.entry_id=e.id and op.version=a.version),'after_paid_cents',(select op.after_state->'paid_cents' from private.crm_finance_operations op where op.business_id=business and op.entry_id=e.id and op.version=a.version),'reason',(select op.reason from private.crm_finance_operations op where op.business_id=business and op.entry_id=e.id and op.version=a.version)) order by a.id desc),'[]') from(select * from private.crm_audit where business_id=business and kind='finance' and entity_id=e.id order by id desc limit 20 offset(pg-1)*20)a)
  ) into rows from private.crm_finance_balances e where e.business_id=business and e.id=identity;
  if rows is null then raise exception 'Not found' using errcode='P0002';end if;return rows;
 elsif section not in('list','summary') then raise exception 'Unknown finance section' using errcode='23514';end if;
 a:=private.crm_finance_date(payload->>'from');z:=private.crm_finance_date(payload->>'to');
 v_kind:=coalesce(payload->>'kind','');v_category:=coalesce(payload->>'category','');client:=nullif(payload->>'client_id','')::uuid;q:=coalesce(payload->>'q','');v_state:=coalesce(payload->>'status','');basis:=coalesce(payload->>'basis','due');pg:=coalesce((payload->>'page')::int,1);
 if z<a or z-a>370 or length(q)>200 or pg not between 1 and 10000 or v_kind not in('','income','expense') or v_category not in('','materials','transport','rent','energy','staff','equipment','taxes','other') or v_state not in('','pending','partial','settled','cancelled','open') or basis not in('due','cash') then raise exception 'Invalid finance filters' using errcode='23514';end if;
 if section='list' then
  select count(*) into total from private.crm_finance_balances e where e.business_id=business and(v_kind='' or e.kind=v_kind) and(v_category='' or e.category=v_category) and(client is null or e.client_id=client) and e.description ilike '%'||q||'%' and(v_state='' or e.status=v_state or(v_state='open' and e.state='active' and e.balance_cents>0)) and(case when basis='due' then e.due_date between a and z else exists(select 1 from private.crm_finance_settlements s where s.business_id=business and s.entry_id=e.id and s.effective_date between a and z) end);
  select coalesce(jsonb_agg(to_jsonb(r) order by r.sort_date,r.id),'[]') into rows from(select e.*,case when basis='due' then e.due_date else(select min(effective_date) from private.crm_finance_settlements where business_id=business and entry_id=e.id and effective_date between a and z) end as sort_date from private.crm_finance_balances e where e.business_id=business and(v_kind='' or e.kind=v_kind) and(v_category='' or e.category=v_category) and(client is null or e.client_id=client) and e.description ilike '%'||q||'%' and(v_state='' or e.status=v_state or(v_state='open' and e.state='active' and e.balance_cents>0)) and(case when basis='due' then e.due_date between a and z else exists(select 1 from private.crm_finance_settlements s where s.business_id=business and s.entry_id=e.id and s.effective_date between a and z) end) order by sort_date,e.id limit 20 offset(pg-1)*20)r;
  return jsonb_build_object('items',rows,'total',total,'page',pg,'page_size',20);
 end if;
 -- Caixa vem SOMENTE das baixas e estornos datados, inclusive de lançamentos depois cancelados.
 with entries as materialized(select * from private.crm_finance_balances e where e.business_id=business and(v_kind='' or e.kind=v_kind) and(v_category='' or e.category=v_category) and(client is null or e.client_id=client) and e.description ilike '%'||q||'%'),
 cash as(select e.kind,s.amount_cents,s.effective_date from private.crm_finance_settlements s join entries e on e.id=s.entry_id where s.business_id=business and s.effective_date between a and z)
 select jsonb_build_object('received_cents',coalesce((select sum(amount_cents) from cash where kind='income'),0),'spent_cents',coalesce((select sum(amount_cents) from cash where kind='expense'),0),
 'receivable_cents',coalesce((select sum(balance_cents) from entries where state='active' and kind='income'),0),'payable_cents',coalesce((select sum(balance_cents) from entries where state='active' and kind='expense'),0),
 'expected_income_cents',coalesce((select sum(total_cents) from entries where state='active' and kind='income' and due_date between a and z),0),'expected_expense_cents',coalesce((select sum(total_cents) from entries where state='active' and kind='expense' and due_date between a and z),0),
 'months',(select coalesce(jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'received_cents',coalesce((select sum(amount_cents) from cash where kind='income' and date_trunc('month',effective_date)=m),0),'spent_cents',coalesce((select sum(amount_cents) from cash where kind='expense' and date_trunc('month',effective_date)=m),0),'expected_income_cents',coalesce((select sum(total_cents) from entries where state='active' and kind='income' and due_date between a and z and date_trunc('month',due_date)=m),0),'expected_expense_cents',coalesce((select sum(total_cents) from entries where state='active' and kind='expense' and due_date between a and z and date_trunc('month',due_date)=m),0)) order by m),'[]') from generate_series(date_trunc('month',a),date_trunc('month',z),interval '1 month')m),
 'upcoming',(select coalesce(jsonb_agg(to_jsonb(t) order by due_date,id),'[]') from(select * from entries where state='active' and balance_cents>0 order by due_date,id limit 10)t),
 'today',today,'timezone',zone) into rows;
 -- Resultado calculado no servidor; transporte textual mantém centavos além do Number seguro.
 select coalesce(jsonb_agg(m||jsonb_build_object('result_cents',(m->>'received_cents')::numeric-(m->>'spent_cents')::numeric) order by m->>'month'),'[]') into monthly from jsonb_array_elements(rows->'months') m;
 select coalesce(jsonb_agg(m||(select jsonb_object_agg(k,to_jsonb(v#>>'{}')) from jsonb_each(m) kv(k,v) where right(k,6)='_cents') order by m->>'month'),'[]') into monthly from jsonb_array_elements(monthly) m;
 rows:=rows||jsonb_build_object('months',monthly,'result_cents',(rows->>'received_cents')::numeric-(rows->>'spent_cents')::numeric);
 select rows||jsonb_object_agg(k,to_jsonb(v#>>'{}')) into rows from jsonb_each(rows) kv(k,v) where right(k,6)='_cents';
 return rows;
end;$$;
revoke all on function private.crm_finance_read(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.crm_finance_read(uuid,text,jsonb) to authenticated;
create function public.crm_finance_query(target_business uuid,section text default 'summary',payload jsonb default '{}') returns jsonb language sql stable security invoker set search_path='' as $$select private.crm_finance_read(target_business,section,payload);$$;
revoke all on function public.crm_finance_query(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.crm_finance_query(uuid,text,jsonb) to authenticated;

create function private.crm_finance_write(business uuid,command text,identity uuid,expected_version integer,request_id uuid,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare old private.crm_finance_entries;receipt private.crm_finance_operations;original private.crm_finance_settlements;ord private.crm_orders;hash text;paid bigint;amount bigint;day date;today date;kind text;cat text;client uuid;orderid uuid;method text;action text;result jsonb;version int;
begin
 if not private.crm_access(business) then raise exception 'CRM access denied' using errcode='42501';end if;
 if command is null or command not in('save','settle','reverse','cancel','restore') or identity is null or expected_version is null or expected_version<0 or request_id is null or payload is null or jsonb_typeof(payload)<>'object' or length(payload::text)>65536 then raise exception 'Invalid finance command' using errcode='23514';end if;
 if (payload - (case command when 'save' then array['kind','description','category','client_id','order_id','total_cents','due_date','notes'] when 'settle' then array['amount_cents','effective_date','method'] when 'reverse' then array['settlement_id','effective_date','reason'] else array['reason'] end)) <> '{}'::jsonb then raise exception 'Unknown finance fields' using errcode='23514';end if;
 perform pg_advisory_xact_lock(hashtextextended('crm:'||business::text,0));
 if not private.crm_access(business) then raise exception 'CRM access revoked' using errcode='42501';end if;
 hash:=encode(extensions.digest(jsonb_build_array(command,identity,expected_version,payload)::text,'sha256'),'hex');
 select * into receipt from private.crm_finance_operations where business_id=business and crm_finance_operations.request_id=crm_finance_write.request_id;
 if found then
  if receipt.actor_id is distinct from auth.uid() or receipt.payload_hash<>hash then raise exception 'Request reuse mismatch' using errcode='23514';end if;
  return private.crm_finance_read(business,'get',jsonb_build_object('id',receipt.entry_id));
 end if;
 select * into old from private.crm_finance_entries where business_id=business and id=identity for update;
 if(old.id is null and expected_version<>0) or(old.id is not null and old.version<>expected_version) then raise exception 'Entry changed' using errcode='40001';end if;
 select coalesce(sum(amount_cents),0) into paid from private.crm_finance_settlements where business_id=business and entry_id=identity;
 today:=(now() at time zone(private.crm_agenda_context(business)->>'timezone'))::date;
 if command='save' then
  if old.id is not null and(old.state<>'active' or exists(select 1 from private.crm_finance_settlements where business_id=business and entry_id=identity)) then raise exception 'Entry with settlement history cannot be edited' using errcode='23514';end if;
  kind:=payload->>'kind';cat:=nullif(payload->>'category','');client:=nullif(payload->>'client_id','')::uuid;orderid:=nullif(payload->>'order_id','')::uuid;
  if coalesce(payload->>'total_cents','')!~'^[0-9]{1,12}$' then raise exception 'Integer cents required' using errcode='23514';end if;amount:=(payload->>'total_cents')::bigint;
  day:=private.crm_finance_date(payload->>'due_date');
  if client is not null and not exists(select 1 from private.crm_clients where business_id=business and id=client and(archived_at is null or id=old.client_id or exists(select 1 from private.crm_orders o where o.business_id=business and o.id=orderid and o.client_id=client and o.status='completed'))) then raise exception 'Client unavailable' using errcode='23514';end if;
  if orderid is not null then
   select * into ord from private.crm_orders where business_id=business and id=orderid;
   if ord.id is null or kind is distinct from 'income' or ord.status<>'completed' or(client is not null and client<>ord.client_id) then raise exception 'Completed order and same client required' using errcode='23514';end if;client:=ord.client_id;
  end if;
  if old.id is null and(select count(*) from private.crm_finance_entries where business_id=business)>=10000 then raise exception 'Finance entry limit' using errcode='54000';end if;
  insert into private.crm_finance_entries(id,business_id,kind,description,category,client_id,order_id,total_cents,due_date,notes) values(identity,business,kind,btrim(payload->>'description'),cat,client,orderid,amount,day,btrim(coalesce(payload->>'notes','')))
  on conflict(id) do update set kind=excluded.kind,description=excluded.description,category=excluded.category,client_id=excluded.client_id,order_id=excluded.order_id,total_cents=excluded.total_cents,due_date=excluded.due_date,notes=excluded.notes,version=crm_finance_entries.version+1,updated_at=clock_timestamp() where crm_finance_entries.business_id=business;
  if not found then raise exception 'Identity conflict' using errcode='23514';end if;
  action:=case when old.id is null then 'finance_create' else 'finance_edit' end;
 else
  if old.id is null then raise exception 'Not found' using errcode='P0002';end if;
  if command='restore' then
   if old.state<>'cancelled' or paid<>0 then raise exception 'Cannot restore' using errcode='23514';end if;
  elsif old.state<>'active' then raise exception 'Cancelled entry' using errcode='23514';end if;
  if command in('settle','reverse') then
   day:=private.crm_finance_date(payload->>'effective_date');if day>today then raise exception 'Future cash is not received' using errcode='23514';end if;
   if command='settle' then
    if coalesce(payload->>'amount_cents','')!~'^[0-9]{1,12}$' then raise exception 'Integer cents required' using errcode='23514';end if;
    amount:=(payload->>'amount_cents')::bigint;method:=payload->>'method';
    if amount<=0 or amount>old.total_cents-paid then raise exception 'Settlement exceeds balance' using errcode='23514';end if;
    insert into private.crm_finance_settlements(id,business_id,entry_id,amount_cents,effective_date,method,actor_id) values(gen_random_uuid(),business,identity,amount,day,method,auth.uid());
   else
    select * into original from private.crm_finance_settlements where business_id=business and entry_id=identity and id=(payload->>'settlement_id')::uuid and reversal_of is null;
    if original.id is null or day<original.effective_date then raise exception 'Invalid reversal' using errcode='23514';end if;
    insert into private.crm_finance_settlements(id,business_id,entry_id,amount_cents,effective_date,method,reversal_of,reason,actor_id) values(gen_random_uuid(),business,identity,-original.amount_cents,day,original.method,original.id,btrim(payload->>'reason'),auth.uid());
   end if;
  else
   if paid<>0 or length(btrim(coalesce(payload->>'reason',''))) not between 5 and 1000 then raise exception 'Reverse settlements before cancelling; reason required' using errcode='23514';end if;
  end if;
  update private.crm_finance_entries set state=case command when 'cancel' then 'cancelled' when 'restore' then 'active' else state end,version=crm_finance_entries.version+1,updated_at=clock_timestamp() where business_id=business and id=identity;
  action:='finance_'||command;
 end if;
 select e.version into version from private.crm_finance_entries e where business_id=business and id=identity;
 insert into private.crm_finance_operations(business_id,request_id,actor_id,payload_hash,entry_id,before_state,after_state,version,reason) values(business,request_id,auth.uid(),hash,identity,case when old.id is null then null else to_jsonb(old)||jsonb_build_object('paid_cents',paid) end,(select to_jsonb(e) from private.crm_finance_balances e where e.business_id=business and e.id=identity),version,case when command in('cancel','restore','reverse') then btrim(coalesce(payload->>'reason','')) else '' end);
 insert into private.crm_audit(business_id,actor_id,entity_id,kind,action,version) values(business,auth.uid(),identity,'finance',action,version);
 return private.crm_finance_read(business,'get',jsonb_build_object('id',identity));
end;$$;
revoke all on function private.crm_finance_write(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.crm_finance_write(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
create function public.crm_finance_command(target_business uuid,command text,identity uuid,expected_version integer,request_id uuid,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$select private.crm_finance_write(target_business,command,identity,expected_version,request_id,payload);$$;
revoke all on function public.crm_finance_command(uuid,text,uuid,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.crm_finance_command(uuid,text,uuid,integer,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
