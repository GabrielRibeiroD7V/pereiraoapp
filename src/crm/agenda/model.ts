import type {WorkingHours} from '../../hours/model';
export type AppointmentStatus='scheduled'|'in_progress'|'completed'|'cancelled';
export const statusLabels:Record<AppointmentStatus,string>={scheduled:'Agendado',in_progress:'Em andamento',completed:'Concluído',cancelled:'Cancelado'};
export const transitions:Record<AppointmentStatus,AppointmentStatus[]>={scheduled:['in_progress','completed','cancelled'],in_progress:['completed','cancelled'],completed:[],cancelled:[]};
export type Appointment={id:string;business_id:string;client_id:string;client_name?:string;order_id:string|null;order_title?:string;title:string;description:string;notes:string;starts_at:string;ends_at:string;timezone:string;status:AppointmentStatus;version:number;outside_hours?:boolean|null;history?:{action:string;version:number;created_at:string}[]};
export type AgendaContext={timezone:string;hours:WorkingHours|null};
export type Conflict=Pick<Appointment,'id'|'title'|'starts_at'|'ends_at'|'version'>;
export type SaveResult={saved:true;appointment:Appointment;outside_hours?:boolean|null}|{saved:false;conflicts:Conflict[];conflict_token:string};
export type AgendaPage={items:Appointment[];total:number;page:number;page_size:number;days:Record<string,number>;timezone:string};
export interface AgendaRepository{query<T>(business:string,section:string,payload?:Record<string,unknown>):Promise<T>;command(business:string,command:'save'|'status',id:string,version:number,request:string,payload:Record<string,unknown>):Promise<SaveResult>}
export type Mode='month'|'week'|'day'|'list';
export const modes:Record<Mode,string>={month:'Mensal',week:'Semanal',day:'Diário',list:'Lista'};
export function localDateTime(instant:string|Date,zone:string){const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(instant));const v=(key:string)=>p.find(x=>x.type===key)!.value;return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}`;}
// Does not use the host timezone. Ambiguous/nonexistent DST wall times require a different selection.
export function toInstant(local:string,zone:string):string|null{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))return null;
 const base=Date.parse(local+'Z');if(!Number.isFinite(base))return null;
 const candidates=new Set<string>();
 for(const shift of [-86400000,-21600000,0,21600000,86400000]){const sample=base+shift;const offset=Date.parse(localDateTime(new Date(sample),zone)+'Z')-sample;const candidate=new Date(base-offset).toISOString();if(localDateTime(candidate,zone)===local)candidates.add(candidate);}
 return candidates.size===1?[...candidates][0]!:null;
}
export function addDays(date:string,count:number){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10);}
export function daysBetween(from:string,to:string){const dates:string[]=[];for(let d=from;d<to;d=addDays(d,1))dates.push(d);return dates;}
export function viewRange(date:string,mode:Mode){
 if(mode==='day')return{from:date,to:addDays(date,1)};
 if(mode==='list')return{from:date,to:addDays(date,90)};
 if(mode==='week'){const weekday=new Date(date+'T12:00Z').getUTCDay(),from=addDays(date,-((weekday+6)%7));return{from,to:addDays(from,7)};}
 const from=date.slice(0,7)+'-01',d=new Date(from+'T12:00Z');d.setUTCMonth(d.getUTCMonth()+1);return{from,to:d.toISOString().slice(0,10)};
}
export function overlaps(a:Pick<Appointment,'starts_at'|'ends_at'>,b:Pick<Appointment,'starts_at'|'ends_at'>){return Date.parse(a.starts_at)<Date.parse(b.ends_at)&&Date.parse(b.starts_at)<Date.parse(a.ends_at);}
export function validateTime(start:string,end:string,zone:string){const a=toInstant(start,zone),z=toInstant(end,zone);if(!a||!z)return 'Confira a data e o horário. Horários ambíguos ou inexistentes não são aceitos.';if(a<'2000'||z>='2101'||Date.parse(z)<=Date.parse(a)||Date.parse(z)-Date.parse(a)>7*86400000)return 'O término deve ser posterior ao início, com duração de até sete dias (2000–2100).';return '';}
export function outsideHours(hours:WorkingHours|null,start:string,end:string):boolean|null{
 if(!hours?.enabled)return null;
 const a=Date.parse(start),z=Date.parse(end);if(!Number.isFinite(a)||!Number.isFinite(z)||z<=a)return null;
 const first=addDays(localDateTime(start,hours.timezone).slice(0,10),-1),last=addDays(localDateTime(end,hours.timezone).slice(0,10),1),ranges:{start:number;end:number}[]=[];
 for(const day of daysBetween(first,last)){const weekday=new Date(day+'T12:00Z').getUTCDay();for(const p of hours.schedule[weekday]??[]){const s=toInstant(day+'T'+p.start,hours.timezone),e=toInstant((p.end<=p.start?addDays(day,1):day)+'T'+p.end,hours.timezone);if(s&&e)ranges.push({start:Date.parse(s),end:Date.parse(e)});}}
 let cursor=a;for(const r of ranges.sort((x,y)=>x.start-y.start)){if(r.start>cursor)break;if(r.end>cursor)cursor=r.end;if(cursor>=z)return false;}return true;
}
export function when(instant:string,zone:string){return new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'short',timeStyle:'short'}).format(new Date(instant));}

export function shiftReference(date:string,mode:Mode,direction:number){if(mode!=='month')return addDays(date,direction*(mode==='week'?7:mode==='list'?90:1));const d=new Date(date.slice(0,7)+'-01T12:00Z');d.setUTCMonth(d.getUTCMonth()+direction);return d.toISOString().slice(0,10);}

// Calendar day boundaries can cross historical midnight DST gaps; form wall times stay strict.
export function dayBoundary(date:string,zone:string){for(let minute=0;minute<=120;minute++){const time=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');const instant=toInstant(date+'T'+time,zone);if(instant)return instant;}return null;}
