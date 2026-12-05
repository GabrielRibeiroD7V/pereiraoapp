import { ChevronDown, LayoutGrid } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCategoryCatalog } from './catalog';
import { categoryImage } from '../config/categories';
import { categorySegments } from './segments';
import './categories.scss';

export function AllCategories() {
  return <AllCategoriesContent catalog={useCategoryCatalog()}/>;
}
export function AllCategoriesContent({catalog}:{catalog:ReturnType<typeof useCategoryCatalog>}) {
  return <details className="all-categories">
    <summary><LayoutGrid size={18} aria-hidden="true" />Ver todas as categorias<ChevronDown size={18} aria-hidden="true" /></summary>
    {catalog.loading && <p role="status">Carregando categorias…</p>}
    {catalog.error && <p role="status">Não foi possível carregar as categorias. <button type="button" className="text-link" onClick={catalog.retry}>Tentar novamente</button></p>}
    {!catalog.loading && !catalog.error && !catalog.data?.length && <p role="status">Catálogo indisponível neste momento.</p>}
    <div role="list" aria-label="Todas as categorias" className="category-segments">{categorySegments(catalog.data).map(group =>
      <section key={group.name} role="listitem">
        <h3>{group.name}</h3>
        <ul>{group.items.map(item => {
          const image = categoryImage(item.id);
          return <li key={item.id}><Link to={`/buscar?${new URLSearchParams({ categoria: item.id })}`}>
            {image ? <img src={image.src} width="48" height="34" alt="" loading="lazy" decoding="async" /> : <LayoutGrid size={20} aria-hidden="true" />}
            <span>{item.name}</span>
          </Link></li>;
        })}</ul>
      </section>
    )}</div>
  </details>;
}
