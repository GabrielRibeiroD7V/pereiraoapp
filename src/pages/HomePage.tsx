import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { HomeBannerCarousel } from "../components/HomeBannerCarousel";
import { HomeCategories } from "../categories/HomeCategories";
import { HomeProviders } from "../marketplace/HomeProviders";
import { SocialFeed } from "../social/SocialFeed";

export function HomePage() {
  const { state } = useLocation();
  return (
    <div className="home-page">
      <div className="home-content">
        {state?.accountDeleted === true && <p role="status" className="form-notice">Sua conta foi excluída.</p>}
        {state?.emailConfirmed === true && (
          <div className="form-notice">
            <p role="status">E-mail confirmado. Você já pode usar o Pereirão.</p>
            <Link className="button button--secondary" to="/conta">Abrir minha conta</Link>
          </div>
        )}
        <div className="home-discovery-strip">
          <HomeBannerCarousel />
          <section className="home-professional-entry" aria-label="É profissional ou tem uma empresa?">
            <Link to="/conta/profissional" aria-label="É profissional ou tem uma empresa? Cadastre-se">
              <BriefcaseBusiness size={17} aria-hidden="true"/>
              <span>É profissional ou tem uma empresa? <strong>Cadastre-se</strong></span>
              <ArrowRight size={17} aria-hidden="true"/>
            </Link>
          </section>
        </div>
        <HomeCategories />
        <section className="home-section" aria-labelledby="featured-title">
          <h2 id="featured-title">Profissionais cadastrados</h2>
          <HomeProviders />
        </section>
        <SocialFeed />
      </div>
    </div>
  );
}
