import { fireEvent, render as renderComponent, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { AuthProvider } from "../auth/AuthProvider";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, it, expect, vi } from "vitest";
import { OfferEditor } from "./OfferEditor";
import { MarketplaceProvider } from "../marketplace/MarketplaceProvider";
import { marketplaceFixture } from "../test/marketplaceFixtures";
import { UnifiedSearch } from "./UnifiedSearch";
import { OffersProvider } from "./OffersProvider";
import type { Offer, OfferCatalog, OffersRepository } from "./model";
function render(element: ReactElement) {
  return renderComponent(<AuthProvider gateway={null}>{element}</AuthProvider>);
}
const catalog: OfferCatalog = {
  areas: [
    { id: "limpeza", name: "Limpeza e conservação" },
    { id: "pintura", name: "Pintura" },
  ],
  activities: [
    { id: "telhados", name: "Limpeza de telhados", kind: "service" },
    { id: "tintas", name: "Tintas", kind: "product" },
  ],
  links: [
    { area_id: "limpeza", activity_id: "telhados" },
    { area_id: "pintura", activity_id: "tintas" },
  ],
};
const offer: Offer = {
  id: "local",
  source: "offer",
  business_id: "business",
  kind: "service",
  name: "Limpeza de telhados",
  description: "Descrição local",
  area_id: "limpeza",
  activity_ids: ["telhados"],
  pricing_type: "quote",
  price_amount_cents: null,
  active: false,
  featured: false,
  image_id: null,
  image_path: null,
  created_at: "2026-11-25T00:00:00Z",
  updated_at: "2026-11-25T00:00:00Z",
  author: "Responsável local",
  slug: "responsavel-local",
};
export function fixtureOffers(): OffersRepository {
  return {
    catalog: vi.fn(async () => catalog),
    list: vi.fn(async () => [offer]),
    get: vi.fn(async () => offer),
    save: vi.fn(async () => offer),
    remove: vi.fn(async () => {}),
    search: vi.fn(async () => [
      {
        id: "local",
        kind: "service" as const,
        title: "Limpeza de telhados",
        description: "Descrição local",
        author: "Responsável local",
        url: "/ofertas/offer/local",
        business_id: "business",
        pricing_type: "quote" as const,
        price_amount_cents: null,
        score: 100,
      },
    ]),
    image: vi.fn(async () => "/test.webp"),
    upload: vi.fn(async () => {}),
    postOffer: vi.fn(async () => null),
    linkPost: vi.fn(async () => {}),
  };
}
function openEditor(
  repo = fixtureOffers(),
  kind: "service" | "product" = "service",
) {
  const onClose = vi.fn();
  render(
    <OfferEditor
      kind={kind}
      catalog={catalog}
      business="business"
      repository={repo}
      onSaved={vi.fn()}
      onClose={onClose}
    />,
  );
  return { repo, onClose };
}
describe("ofertas reais, sem inferir tipo pela categoria", () => {
  it("nome específico livre e sob orçamento sem campo de valor", async () => {
    const { repo } = openEditor();
    fireEvent.change(screen.getByLabelText("Nome do serviço"), {
      target: { value: "Limpeza de telhados especiais" },
    });
    fireEvent.change(screen.getByLabelText("Categoria"), {
      target: { value: "limpeza" },
    });
    expect(screen.queryByLabelText("Preço (R$)")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Publicar serviço"));
    await waitFor(() =>
      expect(repo.save).toHaveBeenCalledWith(
        "business",
        expect.any(String),
        expect.objectContaining({
          name: "Limpeza de telhados especiais",
          pricingType: "quote",
          price: "",
          active: true,
        }),
      ),
    );
    expect(repo.upload).not.toHaveBeenCalled();
  });
  it("cancelar sem confirmar não escreve nem envia", () => {
    const { repo, onClose } = openEditor();
    fireEvent.change(screen.getByLabelText("Nome do serviço"), {
      target: { value: "Não salvar" },
    });
    fireEvent.click(screen.getByText("Cancelar"));
    expect(onClose).toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.upload).not.toHaveBeenCalled();
  });
  it("fixo sem valor ou zero é rejeitado", async () => {
    const { repo } = openEditor();
    fireEvent.change(screen.getByLabelText("Nome do serviço"), {
      target: { value: "Oferta local" },
    });
    fireEvent.change(screen.getByLabelText("Categoria"), {
      target: { value: "limpeza" },
    });
    fireEvent.change(screen.getByLabelText("Tipo de preço"), {
      target: { value: "fixed" },
    });
    fireEvent.change(screen.getByLabelText("Preço (R$)"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByText("Publicar serviço"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "maior que zero",
    );
    expect(repo.save).not.toHaveBeenCalled();
  });
  it("produto não recebe sugestão de serviço nem carrinho", () => {
    openEditor(undefined, "product");
    fireEvent.change(screen.getByLabelText("Área"), {
      target: { value: "pintura" },
    });
    expect(screen.getByText("Tintas")).toBeInTheDocument();
    expect(screen.queryByText("Limpeza de telhados")).not.toBeInTheDocument();
    expect(screen.getByText(/Sem carrinho/)).toBeVisible();
  });
  it("sugere um profissional antes do envio e mostra sua logo na sugestão e no resultado", async () => {
    const repo = fixtureOffers();
    const businessId = "00000000-0000-4000-8000-000000009801";
    const path = businessId + "/profile/00000000-0000-4000-8000-000000009802.webp";
    const market = marketplaceFixture();
    const getImageUrl = vi.spyOn(market, "getImageUrl");
    vi.mocked(repo.search).mockImplementation(async filters => filters.query.startsWith("came") ? [{
      id: businessId, kind: "provider", title: "Forno Instalações", description: "Instalação de câmeras",
      author: "Forno Instalações", url: "/prestadores/forno", business_id: businessId,
      avatar_path: path, price_amount_cents: null, pricing_type: null, score: 75,
    }] : []);
    render(<MemoryRouter initialEntries={["/buscar?cidade=guaira-pr"]}>
      <MarketplaceProvider repository={market}>
        <OffersProvider repository={repo}><UnifiedSearch /></OffersProvider>
      </MarketplaceProvider>
    </MemoryRouter>);
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "ca" } });
    expect(screen.queryByRole("list", { name: "Sugestões de busca" })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "came" } });
    const suggestions = await screen.findByRole("list", { name: "Sugestões de busca" });
    const result = within(suggestions).getByRole("link", { name: /Forno Instalações/ });
    expect(result).toHaveAttribute("href", "/prestadores/forno");
    expect(repo.search).toHaveBeenLastCalledWith(expect.objectContaining({ query: "came", city: "guaira-pr" }), expect.any(AbortSignal));
    await waitFor(() => expect(result.querySelector("img")).toBeInTheDocument());
    expect(getImageUrl).toHaveBeenCalledWith(businessId, path);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(suggestions).not.toBeInTheDocument();
    fireEvent.submit(input.closest("form")!);
    const fullResult = await screen.findByRole("heading", { name: "Forno Instalações" });
    await waitFor(() => expect(fullResult.closest("li")?.querySelector("img")).toBeInTheDocument());
  });
  it("substitui resultados antigos ao digitar e mantém o link disponível após desfocar", async () => {
    const repo = fixtureOffers();
    const [previous] = await repo.search({ query: "", city: "", area: "", kind: "", page: 1, providerType: "" });
    if (!previous) throw new Error("A busca de teste precisa de um resultado inicial.");
    vi.mocked(repo.search).mockImplementation(async ({ query }) => query === "eletri"
      ? [{ ...previous, kind: "provider", title: "Fernando instalações", url: "/prestadores/fernando" }]
      : [{ ...previous, title: "Barba" }]);
    render(<MemoryRouter initialEntries={["/buscar"]}>
      <OffersProvider repository={repo}>
        <Routes>
          <Route path="/buscar" element={<UnifiedSearch />} />
          <Route path="/prestadores/fernando" element={<h1>Perfil do Fernando</h1>} />
        </Routes>
      </OffersProvider>
    </MemoryRouter>);
    await screen.findByRole("heading", { name: "Barba" });
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "eletri" } });
    expect(screen.queryByRole("heading", { name: "Barba" })).not.toBeInTheDocument();
    const suggestions = await screen.findByRole("list", { name: "Sugestões de busca" });
    expect(screen.getByRole("heading", { name: "Fernando instalações" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Barba" })).not.toBeInTheDocument();
    fireEvent.blur(input, { relatedTarget: null });
    fireEvent.click(within(suggestions).getByRole("link", { name: /Fernando instalações/i }));
    expect(await screen.findByRole("heading", { name: "Perfil do Fernando" })).toBeInTheDocument();
  });
  it("mostra subcategorias da área escolhida e preserva a cidade ao tocar", async () => {
    const repo = fixtureOffers();
    render(
      <MemoryRouter initialEntries={["/buscar?categoria=limpeza&cidade=guaira-pr&pagina=2"]}>
        <OffersProvider repository={repo}><UnifiedSearch /></OffersProvider>
      </MemoryRouter>,
    );
    const section = await screen.findByRole("region", { name: "Subcategorias" });
    const link = section.querySelector("a")!;
    expect(link).toHaveTextContent("Limpeza de telhados");
    fireEvent.click(link);
    await waitFor(() => expect(repo.search).toHaveBeenLastCalledWith(expect.objectContaining({
      area: "limpeza", city: "guaira-pr", kind: "service", page: 1, query: "Limpeza de telhados",
    }), expect.any(AbortSignal)));
  });

  it("aplica a área ao selecionar e mostra as ações no serviço correto", async () => {
    const repo = fixtureOffers();
    const market = marketplaceFixture();
    market.getCategories = async () => [
      { id: "comunicacao-visual", name: "Comunicação Visual" },
      { id: "beleza-estetica", name: "Beleza e Estética" },
    ];
    const [item] = await repo.search({ query: "", city: "", area: "", kind: "", page: 1, providerType: "" });
    if (!item) throw new Error("Serviço de teste ausente");
    vi.mocked(repo.search).mockImplementation(async ({ area }) => area === "comunicacao-visual"
      ? [{ ...item, title: "Placas", service_card: {
        profile_url: "/prestadores/global", whatsapp: "5567984191287",
        instagram: "globaladesivos", portfolio_path: null,
      } }]
      : [{ ...item, title: "Barba" }]);
    render(<MemoryRouter initialEntries={["/buscar?cidade=guaira-pr&pagina=2"]}>
      <MarketplaceProvider repository={market}>
        <OffersProvider repository={repo}><UnifiedSearch /></OffersProvider>
      </MarketplaceProvider>
    </MemoryRouter>);
    await screen.findByRole("heading", { name: "Barba" });
    await screen.findByRole("option", { name: "Comunicação Visual" });
    fireEvent.change(screen.getByRole("combobox", { name: "Área" }), { target: { value: "comunicacao-visual" } });
    expect(screen.queryByRole("heading", { name: "Barba" })).not.toBeInTheDocument();
    const row = (await screen.findByRole("heading", { name: "Placas" })).closest("li")!;
    expect(within(row).getByText("Sob orçamento")).toBeVisible();
    expect(within(row).getByRole("link", { name: /WhatsApp/ })).toBeVisible();
    expect(within(row).getByRole("link", { name: /Instagram/ })).toBeVisible();
    expect(within(row).getByRole("link", { name: "Conversar" })).toHaveAttribute("href", "/mensagens/iniciar/business");
    expect(within(row).getByRole("link", { name: "Ver perfil" })).toHaveAttribute("href", "/prestadores/global");
    expect(repo.search).toHaveBeenLastCalledWith(expect.objectContaining({
      area: "comunicacao-visual", city: "guaira-pr", page: 1,
    }), expect.any(AbortSignal));
  });

  it("mostra orçamento e contatos no trabalho profissional sem preço e preserva preços reais", async () => {
    const repo = fixtureOffers();
    const [base] = await repo.search({ query: "", city: "todas", area: "", kind: "", page: 1, providerType: "" });
    const card = { profile_url: "/prestadores/responsavel-local", whatsapp: "5567999990000",
      instagram: "responsavel.local", portfolio_path: null };
    vi.mocked(repo.search).mockResolvedValue([
      { ...base!, id: "project", url: "/trabalhos/projeto", kind: "project", title: "Projeto sem preço",
        pricing_type: null, price_amount_cents: null, service_card: card },
      { ...base!, id: "priced", url: "/trabalhos/com-preco", kind: "project", title: "Projeto com preço",
        pricing_type: "fixed", price_amount_cents: 3300, service_card: card },
      { ...base!, id: "personal", url: "/publicacoes/pessoal", kind: "project", title: "Publicação pessoal",
        pricing_type: null, price_amount_cents: null, business_id: null, service_card: null },
    ]);
    render(<MemoryRouter initialEntries={["/buscar?q=projeto"]}>
      <OffersProvider repository={repo}><UnifiedSearch /></OffersProvider>
    </MemoryRouter>);
    const project = within((await screen.findByRole("heading", { name: "Projeto sem preço" })).closest("li")!);
    expect(project.getByText("Sob orçamento")).toBeVisible();
    expect(project.getByRole("link", { name: /WhatsApp/ })).toBeVisible();
    expect(project.getByRole("link", { name: /Instagram/ })).toBeVisible();
    expect(project.getByRole("link", { name: "Conversar" })).toBeVisible();
    const priced = within(screen.getByRole("heading", { name: "Projeto com preço" }).closest("li")!);
    expect(priced.getByText(/33,00/)).toBeVisible();
    expect(priced.queryByText("Sob orçamento")).not.toBeInTheDocument();
    const personal = within(screen.getByRole("heading", { name: "Publicação pessoal" }).closest("li")!);
    expect(personal.queryByText("Sob orçamento")).not.toBeInTheDocument();
    expect(personal.queryByRole("link", { name: "Conversar" })).not.toBeInTheDocument();
  });

  it("busca Tudo distingue tipo e preserva cidade ao trocar filtro", async () => {
    const repo = fixtureOffers();
    render(
      <MemoryRouter initialEntries={["/buscar?q=telhados&cidade=guaira-pr"]}>
        <OffersProvider repository={repo}>
          <UnifiedSearch />
        </OffersProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Limpeza de telhados" });
    expect(repo.search).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "telhados",
        city: "guaira-pr",
        kind: "",
      }),
      expect.any(AbortSignal),
    );
    fireEvent.click(screen.getByRole("button", { name: "Produtos" }));
    await waitFor(() =>
      expect(repo.search).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "product", city: "guaira-pr" }),
        expect.any(AbortSignal),
      ),
    );
  });
});
