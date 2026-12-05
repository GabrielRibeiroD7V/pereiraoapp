import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ServiceRow } from '../lib/database.types';
import type { ProfessionalCatalog } from '../professional/types';
import type { ServiceInput } from './types';
import { emptyService, validateService, workError } from './validation';
import { Modal } from '../components/Modal';
import { ServiceFields } from './ServiceFields';
export function ServiceEditor({ initial, catalog, onSave, onClose }: { initial?: ServiceRow; catalog: ProfessionalCatalog; onSave: (id: string, input: ServiceInput, create: boolean) => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [input, setInput] = useState<ServiceInput>(() => initial ? { name: initial.name, description: initial.description ?? '', categoryId: initial.category_id, pricingType: initial.pricing_type, price: initial.price_amount_cents === null ? '' : (initial.price_amount_cents / 100).toFixed(2).replace('.', ','), active: initial.active } : { ...emptyService });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  function change(patch: Partial<ServiceInput>) { setInput(current => ({ ...current, ...patch })); setError(null); }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy.current) return;
    const issue = validateService(input);
    if (issue || !catalog.categories.some((category) => category.id === input.categoryId)) { setError(issue || 'Selecione uma categoria disponível.'); return; }
    busy.current = true; setPending(true); setError(null);
    try { await onSave(id, input, !initial); onClose(); } catch (cause) { setError(workError(cause)); } finally { busy.current = false; setPending(false); }
  }
  return <Modal title={initial ? 'Editar serviço' : 'Adicionar serviço'} onClose={onClose} locked={pending}>
    {error && <p className="form-error" role="alert">{error}</p>}
    <form className="auth-form" onSubmit={submit} aria-busy={pending}><fieldset className="work-fields" disabled={pending}>
      <ServiceFields values={input} onChange={change} category={input.categoryId}
        categories={catalog.categories} onCategoryChange={categoryId => change({ categoryId })} />
    </fieldset><div className="work-actions"><button className="button button--secondary" type="button" disabled={pending} onClick={onClose}>Cancelar</button><button className="button button--primary" disabled={pending}>{pending ? 'Salvando…' : initial || !input.active ? 'Salvar serviço' : 'Publicar serviço'}</button></div></form>
  </Modal>;
}
