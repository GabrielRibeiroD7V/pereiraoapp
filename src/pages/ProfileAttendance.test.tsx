import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import { marketplaceFixture } from '../test/marketplaceFixtures';
import { postsFixtures } from '../test/postsFixtures';
import { createWorkFixtures, fixtureBusinessId } from '../test/workFixtures';

const cities = Array.from({ length: 12 }, (_, index) => ({
  id: `city-${index + 1}`, name: `Cidade ${index + 1}`, state: 'MS',
}));

it('mostra todas as cidades distintas do proprietário no topo e atualiza a lista e o contador juntos', async () => {
  const fixture = createWorkFixtures(true);
  const data = await fixture.professional.getEditable(fixtureBusinessId);
  const catalog = await fixture.professional.getCatalog();
  const publish = vi.fn(async () => {});
  fixture.professional.publication = publish;
  let areaCityIds = [...cities.map(city => city.id), cities[0]!.id];

  fixture.professional.getEditable = async () => ({ ...data, input: { ...data.input, cityId: cities[0]!.id, areaCityIds } });
  fixture.professional.getCatalog = async () => ({
    ...catalog, cities: cities.map(city => ({ id: city.id, name: city.name, state_code: city.state })),
  });
  render(<MemoryRouter initialEntries={[`/conta/profissional/${fixtureBusinessId}/perfil`]}>
    <App authGateway={fixture.gateway} professionalRepository={fixture.professional} workRepository={fixture.work} managedPosts={postsFixtures('draft', true).managed} />
  </MemoryRouter>);

  const list = await screen.findByRole('list', { name: 'Cidades atendidas' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(12);
  expect(within(list).getByText('Cidade 12/MS')).toBeVisible();
  const header = list.closest('header')!;
  const indicators = within(header).getByLabelText('Indicadores do perfil');
  await waitFor(() => expect(indicators).toHaveTextContent('Publicações0Serviços0Cidades12'));
  expect(within(header).queryByRole('group', { name: /Paginação/ })).not.toBeInTheDocument();
  expect(within(header).queryByRole('link', { name: /WhatsApp|Instagram/ })).not.toBeInTheDocument();
  expect(within(header).getByText('Rascunho', { exact: true })).toBeVisible();
  const publishButton = within(header).getByRole('button', { name: 'Publicar meu perfil' });
  expect(publishButton).toBeVisible();
  expect(publishButton.closest('details')).toBeNull();
  fireEvent.click(publishButton);
  const dialog = await screen.findByRole('dialog', { name: 'Publicar seu perfil?' });
  expect(within(dialog).getByText(/Seus posts em rascunho continuam privados/)).toBeVisible();
  expect(publish).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

  areaCityIds = [cities[0]!.id];
  act(() => invalidatePublicQueries());
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
  expect(indicators).toHaveTextContent('Cidades1');
});

it('permite consultar todas as cidades no cabeçalho público sem trocar de aba', async () => {
  const fixture = createWorkFixtures(true, true);
  const market = marketplaceFixture();
  const allCities = [...cities, { id: 'city-13', name: 'Cidade 13', state: 'MS' }, { id: 'city-14', name: 'Cidade 14', state: 'PR' }];
  market.getProfileStats = async () => ({ publications: 0, cities: allCities.length });
  const readAreas = vi.spyOn(market, 'getAreas').mockImplementation(async (_id, page) => ({
    page, hasNext: page === 1, items: page === 1 ? allCities.slice(0, 12) : allCities.slice(12),
  }));
  render(<MemoryRouter initialEntries={['/prestadores/prestador-simulado']}>
    <App authGateway={fixture.gateway} marketplaceRepository={market} publicPosts={postsFixtures('published', true).publicPosts} />
  </MemoryRouter>);

  const region = await screen.findByRole('region', { name: 'Área de atendimento' });
  const header = region.closest('header')!;
  const firstPage = await within(region).findAllByRole('listitem');
  expect(firstPage).toHaveLength(12);
  expect(readAreas).toHaveBeenCalledOnce();
  expect(within(header).getByLabelText('Indicadores do perfil')).toHaveTextContent('Publicações0');
  expect(within(header).getByLabelText('Indicadores do perfil')).toHaveTextContent('Cidades14');
  expect(within(header).getByRole('link', { name: 'Conversar' })).toHaveClass('button--primary');

  fireEvent.click(within(region).getByRole('button', { name: 'Mais cidades' }));
  expect(await within(region).findByText('Cidade 14/PR')).toBeVisible();
  const lastPage = await within(region).findAllByRole('listitem');
  expect([...firstPage, ...lastPage].map(item => item.textContent)).toEqual(allCities.map(city => `${city.name}/${city.state}`));
  expect(within(region).getByRole('button', { name: 'Mais cidades' })).toBeDisabled();
  expect(screen.getByRole('tab', { name: 'Trabalhos' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(within(region).getByRole('button', { name: 'Cidades anteriores' }));
  expect(await within(region).findByText('Cidade 1/MS')).toBeVisible();
});

it('distingue dados indisponíveis de zero e não inventa cidades a partir da cidade principal', async () => {
  const fixture = createWorkFixtures(true, true);
  const market = marketplaceFixture();
  market.getProfileStats = async () => { throw new Error('indisponível'); };
  market.getServices = async () => { throw new Error('indisponível'); };
  market.getAreas = async () => { throw new Error('indisponível'); };
  render(<MemoryRouter initialEntries={['/prestadores/prestador-simulado']}>
    <App authGateway={fixture.gateway} marketplaceRepository={market} />
  </MemoryRouter>);
  const region = await screen.findByRole('region', { name: 'Área de atendimento' });
  expect(await within(region).findByRole('alert')).toBeVisible();
  expect(within(region).queryByRole('list', { name: 'Cidades atendidas' })).not.toBeInTheDocument();
  expect(within(region.closest('header')!).getByLabelText('Indicadores do perfil')).toHaveTextContent('Publicações—Serviços—Cidades—');
});

it('troca de negócio na Conta sem combinar cidades nem status do perfil anterior', async () => {
  const fixture = createWorkFixtures(true);
  const data = await fixture.professional.getEditable(fixtureBusinessId);
  const catalog = await fixture.professional.getCatalog();
  const secondBusinessId = '00000000-0000-4000-8000-000000000002';
  const businesses = [
    { ...data.business, name: 'Primeiro negócio', status: 'published' as const },
    { ...data.business, id: secondBusinessId, name: 'Segundo negócio' },
  ];
  fixture.professional.listMine = async () => businesses;
  fixture.professional.getEditable = async id => {
    const index = id === secondBusinessId ? 1 : 0;
    const business = businesses[index]!, city = cities[index]!;
    return { business, input: { ...data.input, name: business.name, cityId: city.id, areaCityIds: [city.id] } };
  };
  fixture.professional.getCatalog = async () => ({
    ...catalog, cities: cities.slice(0, 2).map(city => ({ id: city.id, name: city.name, state_code: city.state })),
  });
  render(<MemoryRouter initialEntries={['/conta']}>
    <App authGateway={fixture.gateway} professionalRepository={fixture.professional} workRepository={null} />
  </MemoryRouter>);

  let list = await screen.findByRole('list', { name: 'Cidades atendidas' });
  expect(within(list).getByText('Cidade 1/MS')).toBeVisible();
  expect(within(list.closest('header')!).getByText('Publicado', { exact: true })).toBeVisible();
  fireEvent.change(screen.getByRole('combobox', { name: 'Perfil que você está vendo' }), { target: { value: secondBusinessId } });

  list = await screen.findByRole('list', { name: 'Cidades atendidas' });
  expect(within(list).getByText('Cidade 2/MS')).toBeVisible();
  expect(within(list).queryByText('Cidade 1/MS')).not.toBeInTheDocument();
  expect(within(list.closest('header')!).getByText('Rascunho', { exact: true })).toBeVisible();
});
