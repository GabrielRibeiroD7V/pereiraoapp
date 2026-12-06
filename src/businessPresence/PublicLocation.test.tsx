import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import { marketplaceFixture, publicProviderFixture } from '../test/marketplaceFixtures';
import { presenceFixture } from '../test/presenceFixtures';
import { createWorkFixtures } from '../test/workFixtures';
import { emptyLocation } from './model';
import type { Location } from './model';
import { PresenceProvider } from './PresenceProvider';

const publicLocation: Location = {
  ...emptyLocation, mode: 'both', street: 'Avenida & Comércio', number: '7', neighborhood: 'Centro',
  city_id: 'salto-del-guaira-py', city: 'Salto del Guairá', state: 'PY', country: 'PY', postal_code: '140101',
  public_address: true,
};
afterEach(() => vi.unstubAllEnvs());

function showProfile(location: Location | null, visible = true) {
  invalidatePublicQueries();
  const presence = presenceFixture();
  presence.get().location = location;
  const marketplace = marketplaceFixture();
  if (!visible) marketplace.getProvider = async () => null;
  render(<PresenceProvider value={presence.repository}><MemoryRouter initialEntries={['/prestadores/prestador-simulado']}>
    <App authGateway={createWorkFixtures().gateway} marketplaceRepository={marketplace} />
  </MemoryRouter></PresenceProvider>);
  return presence.repository;
}
it.each([null, { ...publicLocation, public_address: false }, { ...publicLocation, mode: 'home' as const }])(
  'oculta o botão e o endereço sem autorização para atendimento presencial', async location => {
    const repository = showProfile(location);
    await waitFor(() => expect(repository.read).toHaveBeenCalledWith(publicProviderFixture.id, false));
    fireEvent.click(await screen.findByRole('tab', { name: 'Sobre' }));
    expect(screen.queryByRole('button', { name: 'Localização' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Avenida & Comércio/)).not.toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
  },
);
it('não consulta a localização de um perfil indisponível', async () => {
  const repository = showProfile(publicLocation, false);
  await screen.findByRole('heading', { name: 'Perfil não encontrado' });
  expect(repository.read).not.toHaveBeenCalled();
});
it('compartilha uma única leitura com Sobre e só carrega o mapa ao abrir o modal', async () => {
  vi.stubEnv('VITE_MAPS_API_KEY', 'test-only');
  const repository = showProfile(publicLocation);
  const button = await screen.findByRole('button', { name: 'Localização' });
  expect(within(button.parentElement!).getByRole('link', { name: /WhatsApp/ })).toBeVisible();
  expect(within(button.parentElement!).getByRole('link', { name: /Instagram/ })).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: 'Sobre' }));
  expect(screen.getByText(/Salto del Guairá \/ Canindeyú, 140101, Paraguai/)).toBeVisible();
  expect(repository.read).toHaveBeenCalledTimes(1);
  expect(document.querySelector('iframe')).toBeNull();
  button.focus();
  fireEvent.click(button);
  const dialog = screen.getByRole('dialog');
  const frame = within(dialog).getByTitle('Mapa de Prestador simulado');
  const url = new URL(frame.getAttribute('src')!);
  expect(url.pathname).toBe('/maps/embed/v1/place');
  expect(url.searchParams.get('q')).toContain('Avenida & Comércio');
  expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  expect(frame).toHaveAttribute('loading', 'lazy');
  const directions = new URL(within(dialog).getByRole('link', { name: 'Como chegar' }).getAttribute('href')!);
  expect(directions.origin + directions.pathname).toBe('https://www.google.com/maps/dir/');
  expect(directions.searchParams.get('api')).toBe('1');
  expect(directions.searchParams.get('destination')).toBe(url.searchParams.get('q'));
  fireEvent.error(frame);
  expect(within(dialog).getByText(/Mapa indisponível/)).toBeVisible();
  expect(within(dialog).getByRole('link', { name: 'Como chegar' })).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});
it('mantém o endereço brasileiro e a rota disponíveis sem chave', async () => {
  vi.stubEnv('VITE_MAPS_API_KEY', '');
  showProfile({ ...publicLocation, city_id: 'mundo-novo-ms', city: 'Mundo Novo', state: 'MS',
    country: 'BR', postal_code: '79980000' });
  fireEvent.click(await screen.findByRole('button', { name: 'Localização' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText(/Mundo Novo \/ MS, 79980000, Brasil/)).toBeVisible();
  expect(within(dialog).getByRole('link', { name: 'Como chegar' })).toBeVisible();
  expect(dialog.querySelector('iframe')).toBeNull();
});
