import type { ReactNode } from 'react';
import type { ServiceInput } from './types';

type Values = Omit<ServiceInput, 'categoryId'>;

export function ServiceFields({ values, onChange, category, categories, onCategoryChange, afterCategory, product = false }: {
  values: Values;
  onChange: (patch: Partial<Values>) => void;
  category: string;
  categories: readonly { id: string; name: string }[];
  onCategoryChange: (id: string) => void;
  afterCategory?: ReactNode;
  product?: boolean;
}) {
  return <>
    <label className="form-field">
      {product ? 'Nome do produto' : 'Nome do serviço'}
      <input required minLength={2} maxLength={120} value={values.name}
        onChange={event => onChange({ name: event.target.value })} />
    </label>
    <label className="form-field">
      {product ? 'Área' : 'Categoria'}
      <select required value={category} onChange={event => onCategoryChange(event.target.value)}>
        <option value="">Selecione</option>
        {category && !categories.some(item => item.id === category) &&
          <option value={category} disabled>Categoria indisponível</option>}
        {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {afterCategory}
    <label className="form-field">
      Descrição
      <textarea rows={3} maxLength={2000} value={values.description}
        onChange={event => onChange({ description: event.target.value })} />
    </label>
    <label className="form-field">
      Tipo de preço
      <select value={values.pricingType} onChange={event => onChange({ pricingType: event.target.value as Values['pricingType'] })}>
        <option value="quote">Sob orçamento</option>
        <option value="fixed">Preço fixo</option>
        <option value="starting-at">A partir de</option>
      </select>
    </label>
    {values.pricingType !== 'quote' && <label className="form-field">
      Preço (R$)
      <input required inputMode="decimal" placeholder="150,00" maxLength={16} value={values.price}
        onChange={event => onChange({ price: event.target.value })} />
    </label>}
    <label className="work-checkbox">
      <input type="checkbox" checked={values.active} onChange={event => onChange({ active: event.target.checked })} />
      {product ? 'Produto ativo' : 'Serviço ativo'}
    </label>
  </>;
}
