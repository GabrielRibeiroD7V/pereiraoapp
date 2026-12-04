import type { CategoryId } from '../types/domain';
import { SpecialtyBadges } from './SpecialtyBadges';
export function SpecialtyPicker({ categories, primaryId, selected, onChange }: {
  categories: readonly { id: CategoryId; name: string }[]; primaryId: string;
  selected: readonly string[]; onChange: (ids: string[]) => void;
}) {
  const primary = categories.find(item => item.id === primaryId) ?? null;
  const extras = [...new Set(selected)].filter(id => id !== primaryId);
  function toggle(id: string, checked: boolean) { onChange(checked ? [...new Set([...extras, id])] : extras.filter(value => value !== id)); }
  if (!primaryId) return null;
  const selectedIds = new Set(extras);
  const available = categories.filter(item => item.id !== primaryId);
  const options = [
    ...available.filter(item => selectedIds.has(item.id)),
    ...available.filter(item => !selectedIds.has(item.id)),
  ];
  return <details className="specialty-picker">
    <summary>Categorias adicionais{extras.length > 0 ? ' (' + extras.length + ')' : ' (opcional)'}</summary>
    <p className="field-help">Selecione todas as outras categorias em que você atua.</p>
    <div className="specialty-picker__options">{options.map(item => <label key={item.id}><input type="checkbox" checked={selectedIds.has(item.id)} onChange={event => toggle(item.id, event.target.checked)} />{item.name}</label>)}</div>
    <SpecialtyBadges primary={primary} additional={extras.map(id => ({ id, name: categories.find(item => item.id === id)?.name ?? `Indisponível (${id})` }))} onRemove={id => toggle(id, false)} />
  </details>;
}
