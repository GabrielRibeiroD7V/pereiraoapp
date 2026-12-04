import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import type { Offer, OffersRepository } from '../offers/model';
import { marketplaceFixture } from '../test/marketplaceFixtures';
import { createWorkFixtures, fixtureBusinessId } from '../test/workFixtures';

const current: Offer = {
  id: 'same-id', source: 'offer', business_id: fixtureBusinessId,
  kind: 'service', name: 'Serviço novo', active: true, featured: false,
  description: '', area_id: '', activity_ids: [], pricing_type: 'quote',
  price_amount_cents: null, image_id: null, image_path: null, created_at: '',
  author: '', slug: '',
};
const legacy: Offer = { ...current, source: 'legacy', name: 'Serviço legado' };
const excluded: Offer[] = [
  { ...current, id: 'inactive', name: 'Serviço inativo', active: false },
  { ...current, id: 'product', kind: 'product', name: 'Produto', featured: true },
];
const cases = [
  { name: 'apenas novos', rows: [current], expected: [current.name] },
  { name: 'apenas legados', rows: [legacy], expected: [legacy.name] },
  { name: 'novos e legados', rows: [current, legacy, current, legacy], expected: [current.name, legacy.name] },
  { name: 'nenhum', rows: [], expected: [] },
];

describe.each(['público', 'proprietário'] as const)('perfil %s', view => {
  it.each(cases)('alinha contador, destaques e aba com serviços $name', async ({ rows, expected }) => {
    const owner = view === 'proprietário';
    const fixture = createWorkFixtures(false, !owner);
    const marketplace = marketplaceFixture();
    const getServices = vi.spyOn(marketplace, 'getServices');
    const list = vi.fn<OffersRepository['list']>(async (_businessId, includePrivate) => [
      ...rows,
      ...excluded,
      ...(includePrivate ? [{ ...current, id: 'private', name: 'Serviço indisponível publicamente' }] : []),
    ]);
    const offersRepository: OffersRepository = {
      list, get: async () => null, postOffer: async () => null,
      catalog: async () => ({ areas: [], activities: [], links: [] }),
      search: async () => [], save: async () => current, image: async () => '',
      linkPost: async () => {}, remove: async () => {}, upload: async () => {},
    };
    const getEditable = fixture.professional.getEditable;
    fixture.professional.getEditable = async id => {
      const editable = await getEditable(id);
      return { ...editable, business: { ...editable.business, status: 'published' } };
    };
    const route = owner ? `/conta/profissional/${fixtureBusinessId}/perfil` : '/prestadores/prestador-simulado';
    render(<MemoryRouter initialEntries={[route]}><App
      authGateway={fixture.gateway} professionalRepository={fixture.professional}
      workRepository={fixture.work} marketplaceRepository={marketplace} offersRepository={offersRepository}
    /></MemoryRouter>);

    const indicators = await screen.findByLabelText('Indicadores do perfil');
    await waitFor(() => expect(indicators).toHaveTextContent(`Serviços${expected.length}`));
    if (!owner) fireEvent.click(screen.getByRole('tab', { name: 'Sobre' }));
    if (expected.length) {
      const featured = screen.getByLabelText('Principais serviços');
      expect(within(featured).getAllByRole('listitem').map(item => item.textContent)).toEqual(expected);
    } else {
      expect(screen.queryByLabelText('Principais serviços')).toBeNull();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Serviços' }));
    const section = screen.getByRole('region', { name: 'Serviços' });
    expect(within(section).queryAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(expected);
    expect(list.mock.calls.filter(([, includePrivate]) => !includePrivate)).toEqual([[fixtureBusinessId, false]]);
    expect(getServices).not.toHaveBeenCalled();
  });
});

it('atualiza o contador ao excluir um serviço pela gestão de ofertas', async () => {
  const fixture = createWorkFixtures();
  let rows = [current];
  const remove = vi.fn(async () => { rows = []; });
  const offersRepository: OffersRepository = {
    list: async () => rows, get: async () => null, postOffer: async () => null,
    catalog: async () => ({ areas: [], activities: [], links: [] }),
    search: async () => [], save: async () => current, image: async () => '',
    linkPost: async () => {}, remove, upload: async () => {},
  };
  render(<MemoryRouter initialEntries={[`/conta/profissional/${fixtureBusinessId}/perfil`]}><App
    authGateway={fixture.gateway} professionalRepository={fixture.professional}
    workRepository={fixture.work} offersRepository={offersRepository}
  /></MemoryRouter>);
  await waitFor(() => expect(screen.getByLabelText('Indicadores do perfil')).toHaveTextContent('Serviços1'));
  fireEvent.click(screen.getByRole('tab', { name: 'Serviços' }));
  fireEvent.click(screen.getByRole('link', { name: 'Gerenciar ofertas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Excluir serviço' }));
  const refresh = vi.fn();
  window.addEventListener('pereirao:refresh', refresh, { once: true });
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar exclusão' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  } finally {
    window.removeEventListener('pereirao:refresh', refresh);
  }
  expect(remove).toHaveBeenCalledWith(fixtureBusinessId, current.id);
  fireEvent.click(screen.getByRole('link', { name: 'Voltar ao perfil' }));
  await waitFor(() => expect(screen.getByLabelText('Indicadores do perfil')).toHaveTextContent('Serviços0'));
  expect(screen.queryByLabelText('Principais serviços')).not.toBeInTheDocument();
});
