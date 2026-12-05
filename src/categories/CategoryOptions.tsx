import { categorySegments } from './segments';
import type { useCategoryCatalog } from './catalog';

export function CategoryOptions({ catalog, selected, emptyLabel = 'Todas as categorias' }: {
  catalog: ReturnType<typeof useCategoryCatalog>;
  selected: string;
  emptyLabel?: string;
}) {
  return <>
    <option value="">{emptyLabel}</option>
    {selected && !catalog.data?.some(item => item.id === selected) &&
      <option value={selected}>{catalog.loading ? 'Carregando categoria…' : 'Categoria indisponível'}</option>}
    {categorySegments(catalog.data).map(group => <optgroup key={group.name} label={group.name}>
      {group.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </optgroup>)}
  </>;
}
