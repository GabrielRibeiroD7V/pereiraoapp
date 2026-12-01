import type{Order}from'../model';
export type Kind='income'|'expense';
export type FinanceStatus='pending'|'partial'|'settled'|'cancelled';
export type FinanceCommand='save'|'settle'|'reverse'|'cancel'|'restore';
export const categories={materials:'Materiais',transport:'Transporte',rent:'Aluguel',energy:'Energia',staff:'Funcionários',equipment:'Equipamentos',taxes:'Impostos',other:'Outros'};
export const methods={pix:'Pix',cash:'Dinheiro',card:'Cartão',transfer:'Transferência',other:'Outro'};
export type Settlement={id:string;entry_id:string;business_id:string;amount_cents:number;effective_date:string;method:keyof typeof methods;reversal_of:string|null;reason:string;reversed:boolean;created_at:string};
export type FinanceEntry={id:string;business_id:string;kind:Kind;description:string;category:keyof typeof categories|null;client_id:string|null;client_name?:string;order_id:string|null;order_title?:string;total_cents:number;paid_cents:number;balance_cents:number;due_date:string;notes:string;state:'active'|'cancelled';status:FinanceStatus;version:number;settlements?:Settlement[];settlement_count?:number;history_count?:number;history_page?:number;page_size?:number;history?:{action:string;version:number;created_at:string;reason?:string;before_total_cents?:number|null;after_total_cents?:number;before_paid_cents?:number|null;after_paid_cents?:number}[]};
export type FinanceContext={timezone:string;today:string};
export type FinanceOrder=Order&{finance_entry_id:string|null};
export type FinanceSummary={received_cents:number;spent_cents:number;receivable_cents:number;payable_cents:number;expected_income_cents:number;expected_expense_cents:number;months:{month:string;received_cents:number;spent_cents:number;expected_income_cents:number;expected_expense_cents:number}[];upcoming:FinanceEntry[];today:string;timezone:string};
export interface FinanceRepository{query<T>(business:string,section:string,payload?:Record<string,unknown>):Promise<T>;command(business:string,command:FinanceCommand,id:string,version:number,request:string,payload:Record<string,unknown>):Promise<FinanceEntry>}
export const statusLabel=(e:Pick<FinanceEntry,'kind'|'status'>)=>({pending:'Pendente',partial:e.kind==='income'?'Recebida parcialmente':'Paga parcialmente',settled:e.kind==='income'?'Recebida':'Paga',cancelled:'Cancelada'}[e.status]);
export const dateLabel=(d:string)=>d.split('-').reverse().join('/');
export function parseMoney(raw:string){if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw.trim()))return null;const [w,p='']=raw.trim().replace(/\./g,'').split(',');const n=Number(w)*100+Number(p.padEnd(2,'0'));return Number.isSafeInteger(n)&&n>0&&n<=100000000000?n:null;}
export function validDate(d:string){return /^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='2000-01-01'&&d<='2100-12-31'&&Number.isFinite(Date.parse(d+'T12:00Z'))&&new Date(d+'T12:00Z').toISOString().slice(0,10)===d;}
export function monthRange(d:string){const next=new Date(d.slice(0,7)+'-01T12:00Z');next.setUTCMonth(next.getUTCMonth()+1);next.setUTCDate(0);return{from:d.slice(0,7)+'-01',to:next.toISOString().slice(0,10)};}
export function validRange(a:string,z:string){return validDate(a)&&validDate(z)&&z>=a&&(Date.parse(z)-Date.parse(a))/86400000<=370;}
export function validateCash(amount:string,day:string,today:string,balance:number){const cents=parseMoney(amount);return !cents||cents>balance?'Informe um valor positivo de até o saldo pendente.':!validDate(day)||day>today?'Informe a data em que o pagamento já ocorreu.':'';}
