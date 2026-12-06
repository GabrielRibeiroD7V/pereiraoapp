import { useId } from 'react';
import { priceInCents } from './validation';

export interface PublicationService {
  name: string;
  pricingType: 'quote' | 'fixed';
  price: string;
}
export const emptyPublicationService: PublicationService = { name: '', pricingType: 'quote', price: '' };

export function publicationServiceError({ name, pricingType, price }: PublicationService) {
  if (name.trim().length < 2 || name.trim().length > 120) return 'Informe um nome de serviço entre 2 e 120 caracteres.';
  if (pricingType === 'fixed' && priceInCents(price) === null) return 'Informe um preço válido, como 150,00.';
  return null;
}

export function PublicationServiceFields({ value, onChange, disabled }: {
  value: PublicationService;
  onChange: (value: PublicationService) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return <>
    <div className="form-field">
      <label htmlFor={id + '-name'}>Nome do serviço</label>
      <input id={id + '-name'} maxLength={120} value={value.name} disabled={disabled}
        onChange={event => onChange({ ...value, name: event.target.value })} />
    </div>
    <div className="form-field">
      <label htmlFor={id + '-pricing'}>Tipo de preço</label>
      <select id={id + '-pricing'} value={value.pricingType} disabled={disabled}
        onChange={event => onChange({ ...value, pricingType: event.target.value === 'fixed' ? 'fixed' : 'quote' })}>
        <option value="quote">Sob orçamento</option>
        <option value="fixed">Preço fixo</option>
      </select>
    </div>
    {value.pricingType === 'fixed' && <div className="form-field">
      <label htmlFor={id + '-price'}>Preço (R$)</label>
      <input id={id + '-price'} type="text" inputMode="decimal" placeholder="150,00" maxLength={10}
        value={value.price} disabled={disabled} onChange={event => onChange({ ...value, price: event.target.value })} />
    </div>}
  </>;
}
