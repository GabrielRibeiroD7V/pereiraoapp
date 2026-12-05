import { SearchField } from './SearchField';

export function HomeHero() {
  return (
    <section className="home-hero" aria-labelledby="page-title">
      <div className="home-hero__inner">
        <h1 id="page-title" tabIndex={-1}>
          Encontre serviços <span>perto de você</span>
        </h1>
        <SearchField />
      </div>
    </section>
  );
}
