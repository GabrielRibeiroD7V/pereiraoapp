begin;
insert into auth.users(id,email) values('00000000-0000-4000-8000-00000000f301','finance-a@example.invalid'),('00000000-0000-4000-8000-00000000f302','finance-b@example.invalid'),('00000000-0000-4000-8000-00000000f303','finance-viewer@example.invalid');
insert into auth.sessions(id,user_id) values('00000000-0000-4000-8000-00000000f311','00000000-0000-4000-8000-00000000f301'),('00000000-0000-4000-8000-00000000f312','00000000-0000-4000-8000-00000000f302'),('00000000-0000-4000-8000-00000000f313','00000000-0000-4000-8000-00000000f303');
set local role authenticated;set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f301';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f311';
select public.create_business('Finance A','finance-a','empresa','mundo-novo-ms') as a \gset
select public.crm_command(:'a','client_save','00000000-0000-4000-8000-00000000f321',0,gen_random_uuid(),'{"name":"Cliente financeiro"}');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f302';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f312';
select public.create_business('Finance B','finance-b','autonomo','mundo-novo-ms') as b \gset
select public.crm_command(:'b','client_save','00000000-0000-4000-8000-00000000f322',0,gen_random_uuid(),'{"name":"Cliente B"}');
reset role;
insert into public.business_members(business_id,user_id,role) values(:'a','00000000-0000-4000-8000-00000000f303','viewer');
set local role anon;
select test.expect_error('select public.crm_finance_query(null)','42501','finance: anon denied');
set local role authenticated;set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f303';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f313';
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'a'),'42501','finance: viewer denied');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{}'')',:'a'),'42501','finance: viewer cannot write');
reset role;
insert into private.platform_admins(user_id)values('00000000-0000-4000-8000-00000000f303');
set local role authenticated;
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'a'),'42501','finance: platform admin has no implicit private access');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f301';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f311';
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'b'),'42501','finance: outsider denied');
select test.expect_error('select * from private.crm_finance_entries','42501','finance: no direct entry access');
select test.expect_error('select * from private.crm_finance_balances','42501','finance: no direct view access');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{"kind":"income","description":"Cross client","client_id":"00000000-0000-4000-8000-00000000f322","total_cents":100,"due_date":"2026-01-01"}'')',:'a'),'23514','finance: another tenant client denied');
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f331',0,'00000000-0000-4000-8000-00000000f341','{"kind":"income","description":"Receita prevista","total_cents":15000,"due_date":"2026-01-15","client_id":"00000000-0000-4000-8000-00000000f321"}') as created \gset
select test.assert_true(:'created'::jsonb->>'paid_cents'='0' and :'created'::jsonb->>'balance_cents'='15000' and :'created'::jsonb->>'status'='pending','finance: forecast is not cash');
select test.assert_true(public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f331',0,'00000000-0000-4000-8000-00000000f341','{"kind":"income","description":"Receita prevista","total_cents":15000,"due_date":"2026-01-15","client_id":"00000000-0000-4000-8000-00000000f321"}')->>'version'='1','finance: create retry stable');
select public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f331',1,'00000000-0000-4000-8000-00000000f342','{"amount_cents":5000,"effective_date":"2026-01-10","method":"pix"}') as partial \gset
select test.assert_true(:'partial'::jsonb->>'balance_cents'='10000' and :'partial'::jsonb->>'status'='partial','finance: partial balance');
select test.assert_true(public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f331',1,'00000000-0000-4000-8000-00000000f342','{"amount_cents":5000,"effective_date":"2026-01-10","method":"pix"}')->>'version'='2','finance: lost ACK settlement retry no duplicate');
select test.expect_error(format('select public.crm_finance_command(%L,''settle'',''00000000-0000-4000-8000-00000000f331'',1,gen_random_uuid(),''{"amount_cents":10000,"effective_date":"2026-01-10","method":"cash"}'')',:'a'),'40001','finance: stale settlement denied');
select test.expect_error(format('select public.crm_finance_command(%L,''settle'',''00000000-0000-4000-8000-00000000f331'',2,gen_random_uuid(),''{"amount_cents":10001,"effective_date":"2026-01-10","method":"cash"}'')',:'a'),'23514','finance: overpayment denied');
select test.expect_error(format('select public.crm_finance_command(%L,''settle'',''00000000-0000-4000-8000-00000000f331'',2,gen_random_uuid(),''{"amount_cents":100,"effective_date":"2100-01-01","method":"cash"}'')',:'a'),'23514','finance: future cash denied');
select test.expect_error(format('select public.crm_finance_command(%L,''cancel'',''00000000-0000-4000-8000-00000000f331'',2,gen_random_uuid(),''{"reason":"cancelar teste"}'')',:'a'),'23514','finance: reverse first before cancelling');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',''00000000-0000-4000-8000-00000000f331'',2,gen_random_uuid(),''{"kind":"income","description":"changed","total_cents":50000,"due_date":"2026-01-15"}'')',:'a'),'23514','finance: settled entry history frozen');
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f332',0,gen_random_uuid(),'{"kind":"expense","description":"Material","category":"materials","total_cents":3000,"due_date":"2026-01-12"}');
select public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f332',1,gen_random_uuid(),'{"amount_cents":2000,"effective_date":"2026-01-11","method":"card"}');
select public.crm_finance_query(:'a','summary','{"from":"2026-01-01","to":"2026-01-31"}') as summary \gset
select test.assert_true(:'summary'::jsonb->>'received_cents'='5000' and :'summary'::jsonb->>'spent_cents'='2000' and :'summary'::jsonb->>'receivable_cents'='10000' and :'summary'::jsonb->>'payable_cents'='1000' and :'summary'::jsonb->>'expected_income_cents'='15000','finance: cash forecast balance distinct');
select test.assert_true(:'summary'::jsonb->'months'->0->>'received_cents'='5000','finance: monthly evolution backend');
select test.assert_true(:'summary'::jsonb->>'result_cents'='3000' and :'summary'::jsonb->'months'->0->>'result_cents'='3000' and jsonb_typeof(:'summary'::jsonb->'received_cents')='string','finance: realized result computed server side and cents transported as text');
select public.crm_finance_command(:'a','reverse','00000000-0000-4000-8000-00000000f331',2,gen_random_uuid(),jsonb_build_object('settlement_id',:'partial'::jsonb->'settlements'->0->>'id','effective_date','2026-02-01','reason','Estorno manual de teste')) as reversed \gset
select test.assert_true(:'reversed'::jsonb->>'balance_cents'='15000' and jsonb_array_length(:'reversed'::jsonb->'settlements')=2,'finance: reversal append preserves original');
select public.crm_finance_command(:'a','cancel','00000000-0000-4000-8000-00000000f331',3,gen_random_uuid(),'{"reason":"Cancelamento de teste"}');
select test.assert_true(public.crm_finance_query(:'a','summary','{"from":"2026-01-01","to":"2026-01-31"}')->>'received_cents'='5000','finance: cancellation does not erase historical cash');
select test.assert_true(public.crm_finance_query(:'a','summary','{"from":"2026-02-01","to":"2026-02-28"}')->>'received_cents'='-5000','finance: reversal belongs to effective month');
select public.crm_finance_command(:'a','restore','00000000-0000-4000-8000-00000000f331',4,gen_random_uuid(),'{"reason":"Restaurar mesmo registro"}');
select test.expect_error(format('select public.crm_finance_command(%L,''reverse'',''00000000-0000-4000-8000-00000000f331'',5,gen_random_uuid(),%L)',:'a',jsonb_build_object('settlement_id',:'partial'::jsonb->'settlements'->0->>'id','effective_date','2026-02-01','reason','Repetir estorno')),'23505','finance: cannot reverse twice');
select test.assert_true((public.crm_finance_query(:'a','list','{"from":"2026-01-01","to":"2026-01-31","kind":"expense","category":"materials","status":"partial","q":"Material"}')->>'total')::int=1,'finance: filters scoped');
select test.assert_true((public.crm_finance_query(:'a','list','{"from":"2026-02-01","to":"2026-02-28","basis":"cash"}')->>'total')::int=1,'finance: cash date filter');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{"kind":"income","description":"x","total_cents":1.5,"due_date":"2026-01-01"}'')',:'a'),'23514','finance: fractional cents denied');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{"kind":"income","description":"x","total_cents":1,"due_date":"2026-01-01","card_number":"forbidden"}'')',:'a'),'23514','finance: unknown sensitive fields rejected');
reset role;
select test.assert_true((select count(*)=2 from private.crm_finance_entries where business_id=:'a'),'finance: entries unique');
select test.assert_true((select count(*)=3 from private.crm_finance_settlements where business_id=:'a'),'finance: immutable settlement/reversal rows');
select test.expect_error('update private.crm_finance_settlements set amount_cents=1','42501','finance: settlement history cannot be rewritten');
select test.assert_true((select bool_and(relrowsecurity) from pg_class where oid in('private.crm_finance_entries'::regclass,'private.crm_finance_settlements'::regclass,'private.crm_finance_operations'::regclass)),'finance: all new tables RLS');
insert into private.crm_estimates(id,business_id,client_id,title,status,total_cents) values('00000000-0000-4000-8000-00000000f351',:'a','00000000-0000-4000-8000-00000000f321','Original','approved',15000);
insert into private.crm_orders(id,business_id,client_id,estimate_id,title,description,total_cents,status) values('00000000-0000-4000-8000-00000000f352',:'a','00000000-0000-4000-8000-00000000f321','00000000-0000-4000-8000-00000000f351','Original','',15000,'completed');
insert into public.business_members(business_id,user_id,role) values(:'a','00000000-0000-4000-8000-00000000f302','admin');
set local role authenticated;set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f302';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f312';
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f353',0,gen_random_uuid(),'{"kind":"income","description":"Ordem receita","total_cents":12000,"due_date":"2026-01-15","order_id":"00000000-0000-4000-8000-00000000f352"}') as linked \gset
select test.assert_true(:'linked'::jsonb->>'client_id'='00000000-0000-4000-8000-00000000f321','finance: admin linked order resolves same client');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{"kind":"income","description":"Duplicate order","total_cents":15000,"due_date":"2026-01-15","order_id":"00000000-0000-4000-8000-00000000f352"}'')',:'a'),'23505','finance: one income per order even different nonce');
select test.expect_error(format('select public.crm_finance_query(%L,''get'',''{"id":"00000000-0000-4000-8000-00000000f331"}'')',:'b'),'P0002','finance: manager of B cannot read A identity via B');
select test.expect_error(format('select public.crm_finance_command(%L,''save'',gen_random_uuid(),0,gen_random_uuid(),''{"kind":"income","description":"Cross order","order_id":"00000000-0000-4000-8000-00000000f352","total_cents":100,"due_date":"2026-01-01"}'')',:'b'),'23514','finance: cross tenant service denied');
select test.assert_true(public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f332',2,gen_random_uuid(),'{"amount_cents":1000,"effective_date":"2026-01-12","method":"transfer"}')->>'status'='settled','finance: expense can be fully settled');
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f354',0,gen_random_uuid(),'{"kind":"income","description":"Histórico paginado","total_cents":100,"due_date":"2026-01-15"}');
select set_config('test.finance_business',:'a',true);
do $$begin for i in 1..25 loop perform public.crm_finance_command(current_setting('test.finance_business')::uuid,'save','00000000-0000-4000-8000-00000000f354',i,gen_random_uuid(),jsonb_build_object('kind','income','description','Histórico '||i,'total_cents',100+i,'due_date','2026-01-15'));end loop;end;$$;
select test.assert_true(jsonb_array_length(public.crm_finance_query(:'a','get','{"id":"00000000-0000-4000-8000-00000000f354"}')->'history')=20 and jsonb_array_length(public.crm_finance_query(:'a','get','{"id":"00000000-0000-4000-8000-00000000f354","history_page":2}')->'history')=6,'finance: audit history pagination preserves all 26 changes');

reset role;
select test.assert_true((select before_state->>'total_cents'='124' and after_state->>'total_cents'='125' from private.crm_finance_operations where entry_id='00000000-0000-4000-8000-00000000f354' and version=26),'finance: monetary edit before/after snapshots retained');
select test.assert_true((select total_cents=15000 and status='completed' and version=1 from private.crm_orders where id='00000000-0000-4000-8000-00000000f352'),'finance: original service snapshot untouched');
grant select,update on private.crm_finance_entries to authenticated;
set local role authenticated;
select test.expect_error(format('update private.crm_finance_entries set business_id=%L where id=''00000000-0000-4000-8000-00000000f353''',:'b'),'42501','finance: tenant immutable even manager of both');
set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f303';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f313';
select test.assert_true((select count(*)=0 from private.crm_finance_entries),'finance: viewer RLS defense even with accidental grant');
reset role;
insert into private.account_restrictions(user_id,suspended)values('00000000-0000-4000-8000-00000000f301',true);
set local role authenticated;set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f301';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f311';
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'a'),'42501','finance: suspended account read denied');
select test.expect_error(format('select public.crm_finance_command(%L,''settle'',''00000000-0000-4000-8000-00000000f331'',5,gen_random_uuid(),''{}'')',:'a'),'42501','finance: suspended account write denied');
reset role;
delete from private.account_restrictions where user_id='00000000-0000-4000-8000-00000000f301';
insert into private.business_moderation(business_id,suspended)values(:'a',true);
set local role authenticated;
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'a'),'42501','finance: suspended business denied');
reset role;
delete from private.business_moderation where business_id=:'a';
-- Large but valid signed ledger fixture: paired manual receipts/reversals, current balance remains valid.
-- Isolated PostgreSQL only; proves JSON/format precision beyond Number.MAX_SAFE_INTEGER.
savepoint isolated_140;
set local role authenticated;
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f360',0,gen_random_uuid(),'{"kind":"income","description":"Cenário 150 receita","total_cents":15000,"due_date":"2026-01-15"}') as isolated_income \gset
select test.assert_true(:'isolated_income'::jsonb->>'paid_cents'='0','finance: isolated 150 income initially has zero received');
select public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f360',1,gen_random_uuid(),'{"amount_cents":5000,"effective_date":"2026-01-10","method":"pix"}') as isolated_partial \gset
select test.assert_true(:'isolated_partial'::jsonb->>'balance_cents'='10000','finance: isolated 50 receipt leaves 100 balance');
select public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f360',2,gen_random_uuid(),'{"amount_cents":10000,"effective_date":"2026-01-10","method":"pix"}') as isolated_full \gset
select test.assert_true(:'isolated_full'::jsonb->>'balance_cents'='0' and :'isolated_full'::jsonb->>'status'='settled','finance: isolated second receipt closes balance');
select public.crm_finance_command(:'a','save','00000000-0000-4000-8000-00000000f361',0,gen_random_uuid(),'{"kind":"expense","description":"Cenário 150 despesa","category":"materials","total_cents":3000,"due_date":"2026-01-15"}');
select public.crm_finance_command(:'a','settle','00000000-0000-4000-8000-00000000f361',1,gen_random_uuid(),'{"amount_cents":1000,"effective_date":"2026-01-10","method":"cash"}');
select public.crm_finance_query(:'a','summary','{"from":"2026-01-01","to":"2026-01-31","q":"Cenário 150"}') as isolated_summary \gset
select test.assert_true(:'isolated_summary'::jsonb->>'result_cents'='14000' and :'isolated_summary'::jsonb->>'payable_cents'='2000' and :'isolated_summary'::jsonb->>'received_cents'='15000','finance: isolated 150 received minus 10 paid equals 140 realized');
reset role;
rollback to isolated_140;
release savepoint isolated_140;
savepoint precision_fixture;
insert into private.crm_finance_entries(id,business_id,kind,description,total_cents,due_date)values('00000000-0000-4000-8000-00000000f355',:'a','income','Precisão de centavos',100000000000,'2026-01-15');
create temporary table precision_payment_ids as select gen_random_uuid() as id from generate_series(1,90100);
insert into private.crm_finance_settlements(id,business_id,entry_id,amount_cents,effective_date,method)select id,:'a','00000000-0000-4000-8000-00000000f355',100000000000,'2026-01-10','cash' from precision_payment_ids;
insert into private.crm_finance_settlements(id,business_id,entry_id,amount_cents,effective_date,method,reversal_of,reason)select gen_random_uuid(),:'a','00000000-0000-4000-8000-00000000f355',-100000000000,'2026-02-01','cash',id,'Estorno sintético de precisão' from precision_payment_ids;
insert into private.crm_finance_settlements(id,business_id,entry_id,amount_cents,effective_date,method)values(gen_random_uuid(),:'a','00000000-0000-4000-8000-00000000f355',1,'2026-01-10','cash');
set local role authenticated;
select public.crm_finance_query(:'a','summary','{"from":"2026-01-01","to":"2026-02-28","q":"Precisão de centavos"}') as precision_summary \gset
select test.assert_true(:'precision_summary'::jsonb->>'received_cents'='1' and :'precision_summary'::jsonb->'months'->0->>'received_cents'='9010000000000001' and jsonb_typeof(:'precision_summary'::jsonb->'months'->0->'received_cents')='string','finance: huge monthly ledger preserves exact cent beyond JS numeric range');
select test.assert_true(:'precision_summary'::jsonb->'months'->1->>'result_cents'='-9010000000000000','finance: huge later reversal stays in its own month');
reset role;
rollback to precision_fixture;
release savepoint precision_fixture;
delete from auth.sessions where id='00000000-0000-4000-8000-00000000f312';
set local role authenticated;set local request.jwt.claim.sub='00000000-0000-4000-8000-00000000f302';set local request.jwt.claim.session_id='00000000-0000-4000-8000-00000000f312';
select test.expect_error(format('select public.crm_finance_query(%L,''context'')',:'a'),'42501','finance: revoked session denied');
reset role;
select test.assert_true((select phase='initial_free' from private.platform_access_policy),'finance: indefinite free unchanged');
rollback;
