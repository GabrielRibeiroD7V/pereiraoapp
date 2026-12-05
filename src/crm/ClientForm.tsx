import { useState } from 'react';
import { useCrmWrite } from './hooks';
import { emptyClient, validateClient } from './model';
import type { Client, ClientInput } from './model';
import { FormDialog } from './shared';

export function ClientForm({ business, client, onClose, onSaved }: {
  business: string; client?: Client; onClose: () => void; onSaved: (client: Client) => void;
}) {
  const initial: ClientInput = client ? { name: client.name, phone: client.phone, whatsapp: client.whatsapp,
    email: client.email, address: client.address, notes: client.notes } : emptyClient();
  const [input, setInput] = useState(initial);
  const [id] = useState(() => client?.id ?? crypto.randomUUID());
  const [validation, setValidation] = useState('');
  const action = useCrmWrite(business);
  function field(key: keyof ClientInput, value: string) {
    setInput(fields => ({ ...fields, [key]: key === 'phone' || key === 'whatsapp' ? value.replace(/\D/g, '') : value }));
  }
  return <FormDialog title={client ? 'Editar cliente' : 'Novo cliente'}
    dirty={JSON.stringify(input) !== JSON.stringify(initial)} pending={action.pending} onClose={onClose}>
    <form className="crm-form crm-operational-form" onSubmit={async event => {
      event.preventDefault();
      const clean = { ...input, name: input.name.trim(), email: input.email.trim() };
      const error = validateClient(clean);
      setValidation(error);
      if (error) return;
      const saved = await action.execute<Client>('client_save', id, client?.version ?? 0, clean);
      if (saved) onSaved(saved);
    }}>
      <fieldset disabled={action.pending}>
        <label>Nome<input autoFocus required maxLength={160} value={input.name}
          onChange={event => field('name', event.target.value)} autoComplete="off" /></label>
        <div className="crm-form-grid">
          <label>Telefone<input type="tel" maxLength={20} value={input.phone}
            onChange={event => field('phone', event.target.value)} autoComplete="off" /></label>
          <label>WhatsApp<input type="tel" maxLength={20} value={input.whatsapp}
            onChange={event => field('whatsapp', event.target.value)} autoComplete="off" /></label>
        </div>
        <details open={client?.email || client?.address || client?.notes ? true : undefined}>
          <summary>Mais dados de contato (opcional)</summary>
          <label>E-mail<input type="email" maxLength={254} value={input.email}
            onChange={event => field('email', event.target.value)} autoComplete="off" /></label>
          <label>Endereço<textarea maxLength={500} rows={2} value={input.address}
            onChange={event => field('address', event.target.value)} /></label>
          <label>Observações internas<textarea maxLength={4000} rows={2} value={input.notes}
            onChange={event => field('notes', event.target.value)} /></label>
        </details>
      </fieldset>
      {(validation || action.error) && <p role="alert" className="form-error">{validation || action.error}</p>}
      <button className="button button--primary" disabled={action.pending}>{action.pending ? 'Salvando…' : 'Salvar cliente'}</button>
    </form>
  </FormDialog>;
}
