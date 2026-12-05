-- Add archived-client pagination and order detail to the existing CRM read.
-- Keep the RPC signature, owner/admin access gate and grants unchanged.
create or replace function private.crm_read(target_business uuid,section text,q text,include_archived boolean,page_number integer,target_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 elsif section in ('clients', 'clients_archived') then
  select count(*) into total from private.crm_clients c where c.business_id=target_business and (case when section='clients_archived' then c.archived_at is not null else include_archived or c.archived_at is null end) and ((c.name||' '||c.phone||' '||c.whatsapp||' '||c.email) ilike '%'||q||'%' or (digits<>'' and (c.phone||' '||c.whatsapp) like '%'||digits||'%'));
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]') into result from(select c.* from private.crm_clients c where c.business_id=target_business and (case when section='clients_archived' then c.archived_at is not null else include_archived or c.archived_at is null end) and ((c.name||' '||c.phone||' '||c.whatsapp||' '||c.email) ilike '%'||q||'%' or(digits<>'' and(c.phone||' '||c.whatsapp) like '%'||digits||'%')) order by c.created_at desc,c.id limit 20 offset skip)t;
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
 elsif section='order' then
  select to_jsonb(o)||jsonb_build_object('client_name',c.name)
   into result
   from private.crm_orders o join private.crm_clients c on (c.business_id,c.id)=(o.business_id,o.client_id)
   where o.business_id=target_business and o.id=target_id;
  if result is null then raise exception 'Not found' using errcode='P0002';end if;return result;
 elsif section='catalog' then
  return(select coalesce(jsonb_agg(to_jsonb(t) order by t.name),'[]') from(
   select id,'offer' as source,name,description,price_amount_cents as price_cents from public.business_offers where business_id=target_business and deleted_at is null and active
   union all select id,'service',name,description,price_amount_cents from public.services where business_id=target_business and active)t);
 else raise exception 'Unknown CRM section' using errcode='23514';end if;
 return jsonb_build_object('items',result,'total',total,'page',page_number,'page_size',20);
end;$$;
