import { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useCrmRead, useCrmWrite } from './hooks';
import { cents, estimateTotal, money, moneyInput, quantity, validateItems } from './model';
import type { CatalogItem, Client, ClientHistory, Estimate, EstimateItem, Page } from './model';
import { FormDialog, LoadState, Pages } from './shared';

type ItemDraft = { key: string; description: string; quantity: string; price: string; offer_id?: string | null; service_id?: string | null };
const newItem = (item?: EstimateItem): ItemDraft => ({
  key: crypto.randomUUID(), description: item?.description ?? '',
  quantity: String(item?.quantity ?? 1).replace('.', ','), price: item ? moneyInput(item.unit_cents) : '',
  offer_id: item?.offer_id, service_id: item?.service_id,
});

export function EstimateForm({ business, estimate, clientId, onClose, onSaved }: {
  business: string; estimate?: Estimate; clientId?: string; onClose: () => void; onSaved: (estimate: Estimate) => void;
}) {
  const [id] = useState(() => estimate?.id ?? crypto.randomUUID());
  const [client, setClient] = useState(estimate?.client_id ?? clientId ?? '');
  const [title, setTitle] = useState(estimate?.title ?? '');
  const [description, setDescription] = useState(estimate?.description ?? '');
  const [items, setItems] = useState<ItemDraft[]>(() => estimate?.items?.map(newItem) ?? [newItem()]);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [validation, setValidation] = useState('');
  const clients = useCrmRead<Page<Client>>(business, 'clients', { q: search, page_number: page });
  const chosen = useCrmRead<ClientHistory>(business, 'client', { target_id: client }, !!client);
  const catalog = useCrmRead<CatalogItem[]>(business, 'catalog', {}, catalogOpen);
  const action = useCrmWrite(business);

  const numeric: EstimateItem[] = items.map(item => ({
    description: item.description.trim(), quantity: quantity(item.quantity) ?? NaN, unit_cents: cents(item.price) ?? NaN,
    ...(item.offer_id ? { offer_id: item.offer_id } : {}), ...(item.service_id ? { service_id: item.service_id } : {}),
  }));
  const initial = [
    estimate?.client_id ?? clientId ?? '', estimate?.title ?? '', estimate?.description ?? '',
    estimate?.items?.map(item => [item.description, String(item.quantity).replace('.', ','), moneyInput(item.unit_cents), item.offer_id ?? null,
      item.service_id ?? null]) ?? [['', '1', '', null, null]],
  ];
  const dirty = JSON.stringify([client, title, description, items.map(item =>
    [item.description, item.quantity, item.price, item.offer_id ?? null, item.service_id ?? null])]) !== JSON.stringify(initial);
  const options = [...(clients.data?.items ?? [])];
  if (chosen.data && !options.some(option => option.id === client)) options.unshift(chosen.data);
  const validItems = !validateItems(numeric);

  function change(key: string, field: 'description' | 'quantity' | 'price', value: string) {
    setItems(current => current.map(item => item.key === key ? { ...item, [field]: value } : item));
  }

  function addCatalog(value: string) {
    const ref = catalog.data?.find(item => `${item.source}:${item.id}` === value);
    if (!ref) return;
    const item = {
      ...newItem(), description: ref.name, price: ref.price_cents === null ? '' : moneyInput(ref.price_cents),
      ...(ref.source === 'offer' ? { offer_id: ref.id } : { service_id: ref.id }),
    };
    setItems(current => {
      if (current.length >= 50) return current;
      const first = current[0];
      return current.length === 1 && first && !first.description && !first.price ? [item] : [...current, item];
    });
  }

  return <FormDialog title={estimate ? 'Editar orçamento' : 'Novo orçamento'} dirty={dirty}
    pending={action.pending} onClose={onClose}>
    <form className="crm-form crm-operational-form" onSubmit={async event => {
      event.preventDefault();
      const error = !client ? 'Selecione um cliente.' : !title.trim() ? 'Informe o título do orçamento.' : validateItems(numeric);
      setValidation(error);
      if (error) return;
      const saved = await action.execute<Estimate>('estimate_save', id, estimate?.version ?? 0, {
        client_id: client, title: title.trim(), description: description.trim(), items: numeric,
      });
      if (saved) onSaved(saved);
    }}>
      <fieldset disabled={action.pending}>
        <LoadState {...clients} retry={clients.refresh} />
        <label>Cliente<select required value={client} onChange={event => setClient(event.target.value)}>
          <option value="">Selecione um cliente ativo</option>
          {options.map(option => <option key={option.id} disabled={!!option.archived_at} value={option.id}>
            {option.name}{option.archived_at ? ' (arquivado)' : ''}
          </option>)}
        </select></label>
        <details className="crm-operational-details" open={search || clients.data && clients.data.total > clients.data.page_size ? true : undefined}>
          <summary>Buscar mais clientes</summary>
          <div className="crm-search">
            <input aria-label="Pesquisar cliente" maxLength={200} placeholder="Nome ou contato" value={q}
              onChange={event => setQ(event.target.value)}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                setPage(1);
                setSearch(q.trim());
              }} />
            <button type="button" className="button button--secondary" aria-label="Buscar cliente"
              onClick={() => { setPage(1); setSearch(q.trim()); }}><Search size={17} aria-hidden="true" /></button>
          </div>
          {clients.data && (page > 1 || clients.data.total > clients.data.page_size) &&
            <Pages data={clients.data} page={page} setPage={setPage} />}
        </details>
        <label>Título do orçamento<input required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <details className="crm-operational-details" open={estimate?.description ? true : undefined}>
          <summary>Descrição do trabalho (opcional)</summary>
          <label className="sr-only" htmlFor="crm-estimate-notes">Descrição</label>
          <textarea id="crm-estimate-notes" rows={2} maxLength={4000} value={description}
            onChange={event => setDescription(event.target.value)} />
        </details>
        <h3>Itens do orçamento</h3>
        {items.map((item, index) => {
          const parsed = numeric[index]!;
          const hasPrice = Number.isFinite(parsed.quantity) && Number.isFinite(parsed.unit_cents);
          return <fieldset className="crm-line-item" key={item.key}>
            <legend>Item {index + 1}</legend>
            <label>Descrição do item {index + 1}<input required maxLength={1000} value={item.description}
              onChange={event => change(item.key, 'description', event.target.value)} /></label>
            <div className="crm-item-values">
              <label>Quantidade {index + 1}<input inputMode="decimal" required maxLength={12} value={item.quantity}
                onChange={event => change(item.key, 'quantity', event.target.value)} /></label>
              <label>Valor unitário {index + 1}<input inputMode="decimal" placeholder="0,00" required maxLength={16}
                value={item.price} onChange={event => change(item.key, 'price', event.target.value)} /></label>
            </div>
            <div className="crm-line-footer">
              <span>Subtotal <strong>{hasPrice ? money(estimateTotal([parsed])) : '—'}</strong></span>
              {items.length > 1 && <button type="button" className="text-link" aria-label={`Remover item ${index + 1}`}
                onClick={() => setItems(current => current.filter(entry => entry.key !== item.key))}>
                <Trash2 size={16} aria-hidden="true" />Remover
              </button>}
            </div>
          </fieldset>;
        })}
        <button type="button" className="button button--secondary" disabled={items.length >= 50}
          onClick={() => setItems(current => current.length < 50 ? [...current, newItem()] : current)}>
          <Plus size={16} aria-hidden="true" />Adicionar item
        </button>
        <details className="crm-operational-details" open={catalogOpen}
          onToggle={event => setCatalogOpen(event.currentTarget.open)}>
          <summary>Adicionar do catálogo</summary>
          {catalogOpen && <>
            <LoadState {...catalog} retry={catalog.refresh} />
            {catalog.data?.length ? <label>Serviço ou oferta<select value="" disabled={items.length >= 50}
              onChange={event => addCatalog(event.target.value)}>
              <option value="">Escolher referência</option>
              {catalog.data.map(item => <option key={`${item.source}:${item.id}`} value={`${item.source}:${item.id}`}>
                {item.name}{item.price_cents === null ? ' · sob orçamento' : ` · ${money(item.price_cents)}`}
              </option>)}
            </select></label> : catalog.data && <p className="field-help">Nenhum item ativo no catálogo.</p>}
          </>}
        </details>
      </fieldset>
      <output className="crm-total" aria-label="Total do orçamento">
        <span>Total do orçamento</span><strong>{validItems ? money(estimateTotal(numeric)) : '—'}</strong>
      </output>
      {(validation || action.error) && <p role="alert" className="form-error">{validation || action.error}</p>}
      <button className="button button--primary" disabled={action.pending}>{action.pending ? 'Salvando…' : 'Salvar orçamento'}</button>
    </form>
  </FormDialog>;
}
