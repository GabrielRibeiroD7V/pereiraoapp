// Two genuine connections to the isolated test cluster; accepts no remote connection URL.
import {spawn,spawnSync} from 'node:child_process';
export async function testCrmConcurrency(psql,args){
 const uid='00000000-0000-4000-8000-00000000ec01',sid='00000000-0000-4000-8000-00000000ed01',client='00000000-0000-4000-8000-00000000ee01';
 function sql(text){const r=spawnSync(psql,[...args,'-c',text],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();}
 sql(`insert into auth.users(id)values('${uid}');insert into auth.sessions(id,user_id)values('${sid}','${uid}');begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';select public.create_business('CRM concorrente','crm-concurrency','empresa','mundo-novo-ms');commit;`);
 const business=sql("select id from public.businesses where slug='crm-concurrency'");if(!/^[a-f0-9-]{36}$/.test(business))throw Error('Invalid local tenant');
 function connection(name){const child=spawn(psql,[...args,'-v','VERBOSITY=verbose'],{stdio:['pipe','pipe','pipe']}),state={child,out:'',error:'',code:null};child.stdout.on('data',d=>state.out+=d);child.stderr.on('data',d=>state.error+=d);state.done=new Promise((r,j)=>{child.on('error',j);child.on('close',c=>{state.code=c;r(c);});});child.stdin.write(`set application_name='${name}';begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';set local request.jwt.claim.session_id='${sid}';\n`);return state;}
 async function until(check){const end=Date.now()+10000;while(!check()){if(Date.now()>end)throw Error('CRM lock test timed out');await new Promise(r=>setTimeout(r,25));}}
 async function pair(first,second,conflict){const a=connection('crm-test-a'),b=connection('crm-test-b');try{
  a.child.stdin.write(first+";select 'CRM_FIRST_DONE';\n");await until(()=>{if(a.code!==null)throw Error(a.error);return a.out.includes('CRM_FIRST_DONE');});
  b.child.stdin.write(second+';commit;\n\\q\n');await until(()=>{if(b.code!==null)throw Error(b.error);return sql("select count(*) from pg_stat_activity where application_name='crm-test-b' and wait_event_type='Lock' and cardinality(pg_blocking_pids(pid))>0")==='1';});
  a.child.stdin.end('commit;\n\\q\n');await Promise.all([a.done,b.done]);if(a.code!==0||(!conflict&&b.code!==0)||(conflict&&!(b.code!==0&&/40001/.test(b.error))))throw Error(a.error+b.error);
 }finally{for(const c of[a,b])if(c.code===null)c.child.kill('SIGTERM');}}
 const create=`select public.crm_command('${business}','client_save','${client}',0,'00000000-0000-4000-8000-00000000ef01','{"name":"Concorrente"}')`;
 await pair(create,create,false);
 if(sql(`select count(*)||':'||max(version) from private.crm_clients where business_id='${business}'`)!=='1:1')throw Error('Concurrent duplicate client');
 if(sql(`select count(*) from private.crm_audit where business_id='${business}'`)!=='1')throw Error('Concurrent duplicate audit');
 console.log('PASS: CRM: concurrent identical requests wait and persist one client/audit');
 const edit=(name,request)=>`select public.crm_command('${business}','client_save','${client}',1,'${request}','{"name":"${name}"}')`;
 await pair(edit('Primeira edição','00000000-0000-4000-8000-00000000ef02'),edit('Edição obsoleta','00000000-0000-4000-8000-00000000ef03'),true);
 if(sql(`select name||':'||version from private.crm_clients where id='${client}'`)!=='Primeira edição:2')throw Error('Concurrent overwrite');
 console.log('PASS: CRM: stale concurrent edit returns 40001 without overwriting winner');
}
