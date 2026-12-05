begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-00000000ca11','crm-operational-a@example.invalid'),
 ('00000000-0000-4000-8000-00000000ca12','crm-operational-b@example.invalid'),
 ('00000000-0000-4000-8000-00000000ca13','crm-operational-viewer@example.invalid');
insert into auth.sessions(id,user_id) values
 ('00000000-0000-4000-8000-00000000cb11','00000000-0000-4000-8000-00000000ca11'),
 ('00000000-0000-4000-8000-00000000cb12','00000000-0000-4000-8000-00000000ca12'),
 ('00000000-0000-4000-8000-00000000cb13','00000000-0000-4000-8000-00000000ca13');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ca12';
set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000cb12';
select public.create_business('CRM operacional B','crm-operacional-b','autonomo','mundo-novo-ms') as b \gset
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ca11';
set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000cb11';
select public.create_business('CRM operacional A','crm-operacional-a','empresa','mundo-novo-ms') as a \gset
select public.crm_command(:'a','client_save','00000000-0000-4000-8000-00000000cc11',0,gen_random_uuid(),
 '{"name":"Atendimento principal","phone":"67999991234"}');
select public.crm_command(:'a','estimate_save','00000000-0000-4000-8000-00000000ce11',0,gen_random_uuid(),
 '{"client_id":"00000000-0000-4000-8000-00000000cc11","title":"Operação de teste","items":[{"description":"Inteiro","quantity":62,"unit_cents":1990},{"description":"Fracionário","quantity":1.5,"unit_cents":257}]}');
select public.crm_command(:'a','estimate_status','00000000-0000-4000-8000-00000000ce11',1,gen_random_uuid(),'{"status":"sent"}');
select public.crm_command(:'a','estimate_status','00000000-0000-4000-8000-00000000ce11',2,gen_random_uuid(),'{"status":"approved"}');
select public.crm_command(:'a','order_create','00000000-0000-4000-8000-00000000cf11',3,gen_random_uuid(),
 '{"estimate_id":"00000000-0000-4000-8000-00000000ce11"}');
select test.assert_true(public.crm_query(:'a','order','',false,1,'00000000-0000-4000-8000-00000000cf11')
 @> '{"client_name":"Atendimento principal","total_cents":123766,"status":"planned","version":1}', 'crm operational: order lookup keeps client and exact historical value');
select public.crm_command(:'a','order_status','00000000-0000-4000-8000-00000000cf11',1,gen_random_uuid(),'{"status":"cancelled"}');
select public.crm_command(:'a','client_archive','00000000-0000-4000-8000-00000000cc11',1,gen_random_uuid(),'{"archived":true}');
reset role;
insert into public.business_members(business_id,user_id,role) values
 (:'a','00000000-0000-4000-8000-00000000ca12','admin'),(:'a','00000000-0000-4000-8000-00000000ca13','viewer');
insert into private.crm_clients(id,business_id,name,archived_at)
select gen_random_uuid(),:'a','Cliente histórico '||n,case when n<=21 then now() end from generate_series(1,24)n;
select test.assert_true((select actor_id='00000000-0000-4000-8000-00000000ca11' and version=2 and created_at is not null
 from private.crm_audit where entity_id='00000000-0000-4000-8000-00000000cf11' and action='order_status'),
 'crm operational: actor, date, operation and version are recorded without a reason');
set local role authenticated;
select test.assert_true(public.crm_query(:'a','clients')->>'total'='3'
 and public.crm_query(:'a','clients','',true)->>'total'='25', 'crm operational: existing active and all reads preserved');
select test.assert_true(public.crm_query(:'a','clients_archived','',false,1)->>'total'='22'
 and jsonb_array_length(public.crm_query(:'a','clients_archived','',false,1)->'items')=20
 and jsonb_array_length(public.crm_query(:'a','clients_archived','',false,2)->'items')=2,
 'crm operational: filter applies before pagination');
select test.assert_true(public.crm_query(:'a','clients_archived','(67) 99999-1234')->>'total'='1','crm operational: formatted contact search');
select public.crm_command(:'a','client_archive','00000000-0000-4000-8000-00000000cc11',2,gen_random_uuid(),'{"archived":false}');
select test.assert_true(public.crm_query(:'a','clients_archived','(67) 99999-1234')->>'total'='0'
 and jsonb_array_length(public.crm_query(:'a','client','',false,1,'00000000-0000-4000-8000-00000000cc11')->'orders')=1,
 'crm operational: restoring a client retains the order history');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ca12';
set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000cb12';
select test.assert_true(public.crm_query(:'a','clients_archived')->>'total'='21'
 and public.crm_query(:'a','order','',false,1,'00000000-0000-4000-8000-00000000cf11')->>'status'='cancelled',
 'crm operational: authorized admin can read both sections');
select test.expect_error(format('select public.crm_query(%L,%L,%L,false,1,%L)',:'b','order','','00000000-0000-4000-8000-00000000cf11'),
 'P0002','crm operational: order ID does not cross businesses even for a dual member');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000ca13';
set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000cb13';
select test.expect_error(format('select public.crm_query(%L,%L)',:'a','clients_archived'),'42501','crm operational: viewer cannot read archived clients');
select test.expect_error(format('select public.crm_query(%L,%L,%L,false,1,%L)',:'a','order','','00000000-0000-4000-8000-00000000cf11'),
 '42501','crm operational: viewer cannot open order by direct link');
set local role anon;
select test.expect_error(format('select public.crm_query(%L,%L)',:'a','clients_archived'),'42501','crm operational: anonymous denied');
rollback;
