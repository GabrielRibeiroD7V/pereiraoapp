import { CategoryTile } from '../components/CategoryTile';
import { categoryImage, homeCategoryOrder } from '../config/categories';
import { useCategoryCatalog } from './catalog';
import { AllCategoriesContent } from './AllCategories';

export function HomeCategories() {
  const catalog=useCategoryCatalog();
  const available = catalog.data ?? [];
  const byId = new Map(available.map(item => [item.id, item]));
  const popular = homeCategoryOrder.flatMap(id => {
    const item = byId.get(id);
    return item ? [{ ...item, officialImage: categoryImage(id) }] : [];
  });
  return <section className="home-section" aria-labelledby="categories-title">
    <h2 id="categories-title">Categorias em destaque</h2>

    {catalog.error&&<p role="status">Não foi possível carregar o catálogo. <button className="text-link" onClick={catalog.retry}>Tentar novamente</button></p>}
    {catalog.loading && <p role="status" className="field-help">Carregando categorias…</p>}
    {!catalog.loading&&!catalog.error&&!available.length&&<p role="status">Catálogo indisponível neste momento.</p>}
    <ul className="category-grid category-grid--twelve">{popular.map(category=><li key={category.id}><CategoryTile category={category}/></li>)}</ul>
    <AllCategoriesContent catalog={catalog}/>
  </section>;
}
