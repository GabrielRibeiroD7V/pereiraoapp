import {useState} from 'react';
import {useCrmWrite} from './hooks';
import {emptyClient,validateClient} from './model';
import type {Client,ClientInput} from './model';
import {FormDialog} from './shared';
export function ClientForm({business,client,onClose,onSaved}:{business:string;client?:Client;onClose:()=>void;onSaved:(c:Client)=>void}){
 const initial:ClientInput=client?{name:client.name,phone:client.phone,whatsapp:client.whatsapp,email:client.email,address:client.address,notes:client.notes}:emptyClient();
 const [input,setInput]=useState(initial),[id]=useState(()=>client?.id??crypto.randomUUID()),[validation,setValidation]=useState('');
 const action=useCrmWrite(business),dirty=JSON.stringify(input)!==JSON.stringify(initial);
 function field(key:keyof ClientInput,value:string){setInput(v=>({...v,[key]:['phone','whatsapp'].includes(key)?value.replace(/\D/g,''):value}));}
 return <FormDialog title={client?'Editar cliente':'Cadastrar cliente'} dirty={dirty} pending={action.pending} onClose={onClose}><form className="crm-form" onSubmit={async event=>{event.preventDefault();const clean={...input,name:input.name.trim(),email:input.email.trim()};const error=validateClient(clean);setValidation(error);if(error)return;const saved=await action.execute<Client>('client_save',id,client?.version??0,clean);if(saved)onSaved(saved);}}>
  <p className="field-help">Cadastro privado deste negócio. Apenas o nome é obrigatório.</p>
  <fieldset disabled={action.pending}><label>Nome<input autoFocus required maxLength={160} value={input.name} onChange={e=>field('name',e.target.value)} autoComplete="off"/></label><div className="crm-form-grid"><label>Telefone<input inputMode="tel" maxLength={20} value={input.phone} onChange={e=>field('phone',e.target.value)} autoComplete="off"/></label><label>WhatsApp<input inputMode="tel" maxLength={20} value={input.whatsapp} onChange={e=>field('whatsapp',e.target.value)} autoComplete="off"/></label></div><label>E-mail<input type="email" maxLength={254} value={input.email} onChange={e=>field('email',e.target.value)} autoComplete="off"/></label><label>Endereço<textarea maxLength={500} rows={2} value={input.address} onChange={e=>field('address',e.target.value)}/></label><label>Observações internas<textarea maxLength={4000} rows={3} value={input.notes} onChange={e=>field('notes',e.target.value)}/></label></fieldset>
  {(validation||action.error)&&<p role="alert" className="form-error">{validation||action.error}</p>}
  <button className="button button--primary" disabled={action.pending}>{action.pending?'Salvando…':'Salvar cliente'}</button>
 </form></FormDialog>;
}
