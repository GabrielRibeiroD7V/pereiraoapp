export type CrmBusiness={id:string;name:string;type:'empresa'|'autonomo';role:'owner'|'admin'};
export type Client={id:string;business_id:string;name:string;phone:string;whatsapp:string;email:string;address:string;notes:string;archived_at:string|null;version:number;created_at:string;updated_at:string};
export type ClientInput=Pick<Client,'name'|'phone'|'whatsapp'|'email'|'address'|'notes'>;
export type EstimateStatus='draft'|'sent'|'approved'|'refused'|'cancelled';
export type OrderStatus='planned'|'in_progress'|'completed'|'cancelled';
export type EstimateItem={id?:string;description:string;quantity:number;unit_cents:number;total_cents?:number;offer_id?:string|null;service_id?:string|null};
export type Estimate={id:string;business_id:string;client_id:string;client_name?:string;title:string;description:string;status:EstimateStatus;total_cents:number;version:number;created_at:string;updated_at:string;items?:EstimateItem[];order_id?:string|null};
export type Order={id:string;business_id:string;client_id:string;client_name?:string;estimate_id:string;title:string;description:string;total_cents:number;status:OrderStatus;version:number;created_at:string;updated_at:string};
export type ClientHistory=Client&{estimates:Estimate[];orders:Order[]};
export type CatalogItem={id:string;source:'offer'|'service';name:string;description:string|null;price_cents:number|null};
export type Dashboard={clients:number;open_estimates:number;active_orders:number;approved_estimates:number};
export type Page<T>={items:T[];total:number;page:number;page_size:number};
export type Query={q?:string;include_archived?:boolean;page_number?:number;target_id?:string};
export type Command='client_save'|'client_archive'|'estimate_save'|'estimate_status'|'order_create'|'order_status';
export interface CrmRepository{
 businesses():Promise<CrmBusiness[]>;
 query<T>(business:string,section:string,query?:Query):Promise<T>;
 command<T>(business:string,command:Command,id:string,version:number,requestId:string,payload:Record<string,unknown>):Promise<T>;
}
export const estimateLabels:Record<EstimateStatus,string>={draft:'Rascunho',sent:'Enviado',approved:'Aprovado',refused:'Recusado',cancelled:'Cancelado'};
export const orderLabels:Record<OrderStatus,string>={planned:'Planejado',in_progress:'Em andamento',completed:'Concluído',cancelled:'Cancelado'};
export const estimateNext:Record<EstimateStatus,EstimateStatus[]>={draft:['sent','cancelled'],sent:['approved','refused','cancelled'],approved:['cancelled'],refused:[],cancelled:[]};
export const orderNext:Record<OrderStatus,OrderStatus[]>={planned:['in_progress','cancelled'],in_progress:['completed','cancelled'],completed:[],cancelled:[]};
export const money=(cents:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
export const date=(value:string)=>new Intl.DateTimeFormat('pt-BR',{dateStyle:'short'}).format(new Date(value));
export const emptyClient=():ClientInput=>({name:'',phone:'',whatsapp:'',email:'',address:'',notes:''});
export function validateClient(input:ClientInput){
 if(!input.name.trim()||input.name.trim().length>160)return 'Informe o nome do cliente (até 160 caracteres).';
 for(const phone of [input.phone,input.whatsapp])if(phone&&!/^\d{10,15}$/.test(phone))return 'Informe telefone e WhatsApp com DDD (10 a 15 dígitos).';
 if(input.email&&(input.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(input.email)))return 'Confira o e-mail.';
 if(input.address.length>500||input.notes.length>4000)return 'Use até 500 caracteres no endereço e 4.000 nas observações.';
 return '';
}
/** Decimal inputs are explicit; blank is unknown, never a fictional zero. */
export function cents(value:string):number|null{
 const text=value.trim();const raw=/^\d+\.\d{1,2}$/.test(text)?text.replace('.',','):text;if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw))return null;
 const [whole,part='']=raw.replace(/\./g,'').split(',');const n=Number(whole)*100+Number(part.padEnd(2,'0'));
 return Number.isSafeInteger(n)&&n<=100000000?n:null;
}
export const moneyInput=(n:number)=>`${Math.floor(n/100)},${String(n%100).padStart(2,'0')}`;
export function quantity(value:string){if(!/^\d+(?:[.,]\d{1,3})?$/.test(value.trim()))return null;const n=Number(value.replace(',','.'));return n>0&&n<=10000?n:null;}
export function estimateTotal(items:EstimateItem[]){return items.reduce((sum,i)=>sum+Math.floor((Math.round(i.quantity*1000)*i.unit_cents+500)/1000),0);}
export function validateItems(items:EstimateItem[]){return items.length<1||items.length>50||items.some(i=>!i.description.trim()||i.description.length>1000||!Number.isFinite(i.quantity)||i.quantity<=0||i.quantity>10000||Math.abs(Math.round(i.quantity*1000)-i.quantity*1000)>0.000001||!Number.isSafeInteger(i.unit_cents)||i.unit_cents<0||i.unit_cents>100000000)||estimateTotal(items)>100000000000?'Confira os itens, quantidades e valores (até 50 itens).':'';}
export function crmError(error:unknown){
 const code=error&&typeof error==='object'&&'code' in error?String(error.code):'';
 if(['PGRST202','42883'].includes(code))return 'Minha Gestão está em preparação. Tente novamente mais tarde.';
 if(code==='42501')return 'Você não tem acesso à gestão deste negócio. Confira sua conta e suas permissões.';
 if(code==='40001')return 'Os dados mudaram em outra sessão. Reabra o cadastro antes de salvar novamente.';
 if(code==='P0002')return 'Registro não encontrado neste negócio.';
 if(['23514','23502','22P02','22003','23503'].includes(code))return 'Confira os campos, os valores e o cliente selecionado. O registro pode estar arquivado ou indisponível.';
 if(code==='54000')return 'O limite de registros ou itens deste negócio foi atingido. Revise os dados ou entre em contato com o suporte.';
 if(code==='23505')return 'Este registro já existe. Atualize a lista antes de tentar novamente.';
 return 'Não foi possível confirmar a operação. Confira sua conexão e tente novamente; a mesma tentativa não será duplicada.';
}
