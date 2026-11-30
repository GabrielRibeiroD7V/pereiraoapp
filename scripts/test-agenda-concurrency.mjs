// Local isolated PostgreSQL only; two connections and observed lock waiting, not timing assumptions.
import{spawn,spawnSync}from'node:child_process';
export async function testAgendaConcurrency(psql,args){
 const uid='00000000-0000-4000-8000-00000000b101',sid='00000000-0000-4000-8000-00000000b102',cid='00000000-0000-4000-8000-00000000b103',x='00000000-0000-4000-8000-00000000b104',y='00000000-0000-4000-8000-00000000b105';
 function sql(q){const r=spawnSync(psql,[...args,'-c',q],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();}
 sql(`insert into auth.users(id)values('${uid}');insert into auth.sessions(id,user_id)values('${sid}','${uid}');begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';select public.create_business('Agenda concorrente','agenda-concurrency','empresa','mundo-novo-ms');commit;`);
 const b=sql("select id from public.businesses where slug='agenda-concurrency'");if(!/^[a-f0-9-]{36}$/.test(b))throw Error('Invalid local tenant');
 sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';select public.crm_command('${b}','client_save','${cid}',0,gen_random_uuid(),'{"name":"Cliente concorrente"}');commit;`);
 function connection(name){const child=spawn(psql,[...args,'-v','VERBOSITY=verbose'],{stdio:['pipe','pipe','pipe']}),r={child,out:'',error:'',code:null};child.stdout.on('data',d=>r.out+=d);child.stderr.on('data',d=>r.error+=d);r.done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',c=>{r.code=c;resolve(c);});});child.stdin.write(`set application_name='${name}';begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';\n`);return r;}
 async function until(check){const end=Date.now()+10000;while(!check()){if(Date.now()>end)throw Error('Agenda concurrency timeout');await new Promise(r=>setTimeout(r,25));}}
 async function pair(first,second,expectError=false){const a=connection('agenda-a'),z=connection('agenda-b');try{a.child.stdin.write(first+";select 'FIRST_DONE';\n");await until(()=>{if(a.code!==null)throw Error(a.error);return a.out.includes('FIRST_DONE');});z.child.stdin.write(second+';commit;\n\\q\n');await until(()=>{if(z.code!==null)throw Error(z.error);return sql("select count(*) from pg_stat_activity where application_name='agenda-b' and wait_event_type='Lock' and cardinality(pg_blocking_pids(pid))>0")==='1';});a.child.stdin.end('commit;\n\\q\n');await Promise.all([a.done,z.done]);if(a.code!==0||(!expectError&&z.code!==0)||(expectError&&!(z.code!==0&&/40001/.test(z.error))))throw Error(a.error+z.error);return z.out;}finally{for(const c of[a,z])if(c.code===null)c.child.kill('SIGTERM');}}
 const save=(id,nonce,version,start,end)=>`select public.crm_agenda_command('${b}','save','${id}',${version},'${nonce}','{"client_id":"${cid}","title":"Slot concorrente","timezone":"America/Campo_Grande","starts_at":"2026-12-15T${start}:00Z","ends_at":"2026-12-15T${end}:00Z"}')->>'saved'`;
 const a=save(x,'00000000-0000-4000-8000-00000000b106',0,'12:00','13:00'),overlap=save(y,'00000000-0000-4000-8000-00000000b107',0,'12:30','13:30');
 const response=await pair(a,overlap);if(!response.includes('false')||sql(`select count(*) from private.crm_appointments where business_id='${b}'`)!=='1')throw Error('Concurrent overlap bypassed review');
 console.log('PASS: agenda: concurrent insertion sees committed conflicting slot and requires review');
 const retry=save(y,'00000000-0000-4000-8000-00000000b108',0,'14:00','15:00');await pair(retry,retry);
 if(sql(`select count(*)||':'||max(version) from private.crm_appointments where id='${y}'`)!=='1:1'||sql(`select count(*) from private.crm_audit where entity_id='${y}'`)!=='1')throw Error('Duplicate concurrent appointment/audit');
 console.log('PASS: agenda: simultaneous exact retry creates one appointment and one audit');
 await pair(save(x,'00000000-0000-4000-8000-00000000b109',1,'16:00','17:00'),save(x,'00000000-0000-4000-8000-00000000b110',1,'18:00','19:00'),true);
 if(sql(`select version||':'||to_char(starts_at at time zone 'UTC','HH24:MI') from private.crm_appointments where id='${x}'`)!=='2:16:00')throw Error('Concurrent stale overwrite');
 console.log('PASS: agenda: stale concurrent reschedule fails 40001 and preserves winner');
}
