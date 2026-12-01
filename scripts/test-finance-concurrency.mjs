// Local isolated PostgreSQL only; two connections and observed lock waiting, not timing assumptions.
import{spawn,spawnSync}from'node:child_process';
export async function testFinanceConcurrency(psql,args){
 const uid='00000000-0000-4000-8000-00000000f501',sid='00000000-0000-4000-8000-00000000f502',cid='00000000-0000-4000-8000-00000000f503',x='00000000-0000-4000-8000-00000000f504',y='00000000-0000-4000-8000-00000000f505';
 function sql(q){const r=spawnSync(psql,[...args,'-c',q],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();}
 sql(`insert into auth.users(id)values('${uid}');insert into auth.sessions(id,user_id)values('${sid}','${uid}');begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';select public.create_business('Finance concorrente','finance-concurrency','empresa','mundo-novo-ms');commit;`);
 const b=sql("select id from public.businesses where slug='finance-concurrency'");if(!/^[a-f0-9-]{36}$/.test(b))throw Error('Invalid local tenant');
 sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';select public.crm_command('${b}','client_save','${cid}',0,gen_random_uuid(),'{"name":"Cliente concorrente"}');commit;`);
 function connection(name){const child=spawn(psql,[...args,'-v','VERBOSITY=verbose'],{stdio:['pipe','pipe','pipe']}),r={child,out:'',error:'',code:null};child.stdout.on('data',d=>r.out+=d);child.stderr.on('data',d=>r.error+=d);r.done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',c=>{r.code=c;resolve(c);});});child.stdin.write(`set application_name='${name}';begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';\n`);return r;}
 async function until(check){const end=Date.now()+10000;while(!check()){if(Date.now()>end)throw Error('Finance concurrency timeout');await new Promise(r=>setTimeout(r,25));}}
 async function pair(first,second,errorCode=null,afterWait=()=>{}){const a=connection('finance-a'),z=connection('finance-b');try{a.child.stdin.write(first+";select 'FIRST_DONE';\n");await until(()=>{if(a.code!==null)throw Error(a.error);return a.out.includes('FIRST_DONE');});z.child.stdin.write(second+';commit;\n\\q\n');await until(()=>{if(z.code!==null)throw Error(z.error);return sql("select count(*) from pg_stat_activity where application_name='finance-b' and wait_event_type='Lock' and cardinality(pg_blocking_pids(pid))>0")==='1';});afterWait();a.child.stdin.end('commit;\n\\q\n');await Promise.all([a.done,z.done]);if(a.code!==0||(!errorCode&&z.code!==0)||(errorCode&&!(z.code!==0&&z.error.includes(errorCode))))throw Error(a.error+z.error);return z.out;}finally{for(const c of[a,z])if(c.code===null)c.child.kill('SIGTERM');}}
 const command=(action,id,version,nonce,p)=>`select public.crm_finance_command('${b}','${action}','${id}',${version},'${nonce}','${JSON.stringify(p)}')->>'version'`;
 const nonce=n=>'00000000-0000-4000-8000-00000000'+n;
 const save=(id,n,order)=>command('save',id,0,nonce(n),{kind:'income',description:'Receita concorrente',total_cents:10000,due_date:'2026-01-10',...(order?{order_id:order}:{})});
 const auth=q=>`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';${q};commit;`;
 sql(auth(save(x,'f506')));
 const pay=command('settle',x,1,nonce('f507'),{amount_cents:5000,effective_date:'2026-01-10',method:'pix'});await pair(pay,pay);
 if(sql(`select count(*)||':'||sum(amount_cents) from private.crm_finance_settlements where entry_id='${x}'`)!=='1:5000'||sql(`select count(*) from private.crm_audit where entity_id='${x}'`)!=='2')throw Error('Duplicate concurrent settlement');
 console.log('PASS: finance: concurrent lost-ACK retry produces one settlement/audit');
 sql(auth(save(y,'f508')));
 const a=command('settle',y,1,nonce('f509'),{amount_cents:7000,effective_date:'2026-01-10',method:'cash'}),z=command('settle',y,1,nonce('f510'),{amount_cents:7000,effective_date:'2026-01-10',method:'cash'});await pair(a,z,'40001');
 if(sql(`select paid_cents||':'||balance_cents from private.crm_finance_balances where id='${y}'`)!=='7000:3000')throw Error('Concurrent overpayment');
 console.log('PASS: finance: stale concurrent payment rejected; balance preserved');
 const payment=sql(`select id from private.crm_finance_settlements where entry_id='${x}'`),reverse=n=>command('reverse',x,2,nonce(n),{settlement_id:payment,effective_date:'2026-01-11',reason:'Estorno concorrente local'});await pair(reverse('f511'),reverse('f512'),'40001');
 if(sql(`select count(*)||':'||sum(amount_cents) from private.crm_finance_settlements where entry_id='${x}'`)!=='2:0')throw Error('Duplicate reversal');
 console.log('PASS: finance: concurrent reversal appends once and preserves original');
 const eid=nonce('f513'),oid=nonce('f514'),left=nonce('f515'),right=nonce('f516');
 sql(`insert into private.crm_estimates(id,business_id,client_id,title,status,total_cents)values('${eid}','${b}','${cid}','Serviço financeiro','approved',10000);insert into private.crm_orders(id,business_id,client_id,estimate_id,title,description,total_cents,status)values('${oid}','${b}','${cid}','${eid}','Serviço financeiro','',10000,'completed');`);
 await pair(save(left,'f517',oid),save(right,'f518',oid),'23505');
 if(sql(`select count(*) from private.crm_finance_entries where business_id='${b}' and order_id='${oid}'`)!=='1')throw Error('Duplicate concurrent order income');
 console.log('PASS: finance: concurrent distinct requests cannot duplicate order income');
 const denied=nonce('f519');
 try{await pair(`select pg_advisory_xact_lock(hashtextextended('crm:'||'${b}',0))`,save(denied,'f520'),'42501',()=>sql(`update public.business_members set role='viewer' where business_id='${b}' and user_id='${uid}'`));}
 finally{sql(`update public.business_members set role='owner' where business_id='${b}' and user_id='${uid}'`);}
 if(sql(`select count(*) from private.crm_finance_entries where id='${denied}'`)!=='0')throw Error('Permission revoked while waiting still wrote data');
 console.log('PASS: finance: authorization revalidated after lock; revoked membership cannot write');

}
