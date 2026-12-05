import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { managedServicesFixture } from '../test/managedServicesFixtures';
import { marketplaceFixture } from '../test/marketplaceFixtures';
import { fixtureBusinessId } from '../test/workFixtures';
import type { AuthSession } from '../auth/types';

const business = fixtureBusinessId;
const base = `/conta/profissional/${business}`;
const legacyName = 'Instalação de ar-condicionado';
const currentName = 'Manutenção preventiva';
type Fixture = ReturnType<typeof managedServicesFixture>;

function open(fixture: Fixture, route = base + '/servicos', second?: string) {
  render(<MemoryRouter initialEntries={[route]}>
    <Link to="/prestadores/prestador-simulado">Abrir perfil público</Link>
    {second && <Link to={`/conta/profissional/${second}/servicos`}>Outro negócio</Link>}
    <App authGateway={fixture.gateway} professionalRepository={fixture.professional}
      workRepository={fixture.work} offersRepository={fixture.repository} marketplaceRepository={marketplaceFixture()} />
  </MemoryRouter>);
}

describe('Meus serviços', () => {
  it.each([
    { legacy: true, current: false, names: [legacyName] },
    { legacy: false, current: true, names: [currentName] },
    { legacy: true, current: true, names: [legacyName, currentName] },
    { legacy: false, current: false, names: [] },
  ])('lista apenas serviços do negócio ($legacy, $current)', async ({ names, ...fixture }) => {
    open(managedServicesFixture(fixture));
    const list = await screen.findByRole('list', { name: 'Serviços cadastrados' });
    if (!names.length) expect(await screen.findByRole('button', { name: 'Cadastrar primeiro serviço' })).toBeVisible();
    await waitFor(() => expect(within(list).queryAllByRole('heading').map(item => item.textContent)).toEqual(names));
    expect(within(list).queryByText('Filtro de reposição')).not.toBeInTheDocument();
  });

  it('edita e persiste em centavos sem modificar o registro de outra origem com o mesmo ID', async () => {
    const fixture = managedServicesFixture();
    const save = vi.spyOn(fixture.repository, 'save');
    const legacySave = vi.spyOn(fixture.work, 'saveService');
    open(fixture);
    fireEvent.click(await screen.findByRole('button', { name: `Editar serviço ${currentName}` }));
    const editor = screen.getByRole('dialog', { name: 'Editar serviço' });
    expect(await within(editor).findByAltText('Foto atual')).toBeVisible();
    expect(within(editor).getByLabelText('Preço (R$)')).toHaveValue('145,50');
    expect(within(editor).getByLabelText('Ar-condicionado')).toBeChecked();
    fireEvent.change(within(editor).getByLabelText('Preço (R$)'), { target: { value: '187,93' } });
    fireEvent.click(within(editor).getByRole('button', { name: 'Salvar serviço' }));
    await waitFor(() => expect(fixture.currentRows()[1]?.price_amount_cents).toBe(18793));
    expect(save).toHaveBeenCalledWith(business, fixture.service.id, expect.objectContaining({
      activityIds: ['ar-condicionado'], expectedUpdatedAt: fixture.service.updated_at,
    }));
    expect(legacySave).not.toHaveBeenCalled();
    expect(fixture.snapshot().services[0]?.price_amount_cents).toBe(18000);
    expect(fixture.currentRows()[1]?.image_id).toBe('imagem-local');
    expect(await screen.findByAltText('Fotografia vinculada do portfólio')).toBeVisible();
    await waitFor(() => expect(editor).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: `Editar serviço ${legacyName}` }));
    const oldEditor = screen.getByRole('dialog', { name: 'Editar serviço' });
    expect(within(oldEditor).queryByText(/Subcategorias/)).not.toBeInTheDocument();
    expect(within(oldEditor).queryByRole('button', { name: /foto/ })).not.toBeInTheDocument();
    fireEvent.change(within(oldEditor).getByLabelText('Tipo de preço'), { target: { value: 'quote' } });
    fireEvent.click(within(oldEditor).getByRole('button', { name: 'Salvar serviço' }));
    await waitFor(() => expect(fixture.snapshot().services[0]?.price_amount_cents).toBeNull());
    expect(fixture.snapshot().photos[0]?.service_id).toBe(fixture.service.id);
  });

  it('abre um cadastro atual pelo atalho antigo, salva sob orçamento e atualiza a lista', async () => {
    const fixture = managedServicesFixture({ legacy: false, current: false });
    const legacySave = vi.spyOn(fixture.work, 'saveService');
    open(fixture, base + '/ofertas?acao=servico');
    const dialog = await screen.findByRole('dialog', { name: 'Adicionar serviço' });
    fireEvent.change(within(dialog).getByLabelText('Nome do serviço'), { target: { value: 'Visita técnica' } });
    fireEvent.change(within(dialog).getByLabelText('Categoria'), { target: { value: 'climatizacao' } });
    expect(within(dialog).queryByLabelText('Preço (R$)')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publicar serviço' }));
    expect(await screen.findByRole('heading', { name: 'Visita técnica' })).toBeVisible();
    expect(fixture.currentRows()[0]).toMatchObject({ business_id: business, pricing_type: 'quote', price_amount_cents: null, active: true });
    expect(legacySave).not.toHaveBeenCalled();
  });

  it('ativa, desativa e confirma exclusão no repositório correto, mantendo os produtos', async () => {
    const fixture = managedServicesFixture();
    const remove = vi.spyOn(fixture.repository, 'remove');
    open(fixture);
    const toggle = await screen.findByRole('button', { name: `Desativar serviço ${currentName}` });
    fireEvent.click(toggle);
    const activate = await screen.findByRole('button', { name: `Ativar serviço ${currentName}` });
    await waitFor(() => expect(activate).toBeEnabled());
    fireEvent.click(activate);
    await waitFor(() => expect(fixture.currentRows().find(row => row.kind === 'service')?.active).toBe(true));
    const deleteCurrent = screen.getByRole('button', { name: `Excluir serviço ${currentName}` });
    await waitFor(() => expect(deleteCurrent).toBeEnabled());
    fireEvent.click(deleteCurrent);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(deleteCurrent);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar exclusão' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument());
    expect(remove).toHaveBeenCalledWith(business, fixture.service.id);
    expect(fixture.currentRows().map(row => row.kind)).toEqual(['product']);
    expect(fixture.snapshot().services).toHaveLength(1);
  });

  it('reflete desativação na aba pública sem reabrir o aplicativo', async () => {
    const fixture = managedServicesFixture();
    open(fixture);
    fireEvent.click(await screen.findByRole('button', { name: `Desativar serviço ${currentName}` }));
    await screen.findByRole('button', { name: `Ativar serviço ${currentName}` });
    fireEvent.click(screen.getByRole('link', { name: 'Abrir perfil público' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Serviços' }));
    expect(await screen.findByRole('heading', { name: legacyName })).toBeVisible();
    expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Indicadores do perfil')).toHaveTextContent('Serviços1');
  });

  it('limpa o editor e as informações ao navegar para outro negócio autorizado', async () => {
    const fixture = managedServicesFixture();
    const second = '00000000-0000-4000-8000-000000000029';
    const editable = await fixture.professional.getEditable(business);
    const work = fixture.work.list;
    fixture.professional.getEditable = async id => id === second
      ? { ...editable, business: { ...editable.business, id, name: 'Segundo negócio' } } : editable;
    fixture.work.list = async id => id === second ? { services: [], photos: [] } : work(id);
    open(fixture, base + '/servicos', second);
    await screen.findByRole('heading', { name: currentName });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar serviço' }), { target: { value: 'manutencao' } });
    expect(screen.queryByRole('heading', { name: legacyName })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Outro negócio' }));
    expect(await screen.findByText('Segundo negócio')).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Nenhum serviço cadastrado' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument();
  });

  it('bloqueia URL direta de terceiro e não consulta ofertas privadas', async () => {
    const fixture = managedServicesFixture();
    const load = vi.spyOn(fixture.repository, 'listManaged');
    open(fixture, '/conta/profissional/00000000-0000-4000-8000-000000000029/servicos');
    expect(await screen.findByRole('alert')).toHaveTextContent('não tem acesso');
    expect(load).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument();
  });

  it('remove os dados privados da tela ao encerrar a sessão', async () => {
    const fixture = managedServicesFixture();
    let notify: (session: AuthSession | null) => void = () => {};
    fixture.gateway.subscribe = listener => { notify = listener; return () => {}; };
    open(fixture);
    await screen.findByRole('heading', { name: currentName });
    act(() => notify(null));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument();
  });
});

it('abre o cadastro unificado pela aba Serviços do proprietário e mantém produtos na área própria', async () => {
  const fixture = managedServicesFixture();
  open(fixture, base + '/perfil');
  fireEvent.click(await screen.findByRole('tab', { name: 'Serviços' }));
  fireEvent.click(within(screen.getByRole('region', { name: 'Serviços' })).getByRole('link', { name: 'Adicionar serviço' }));
  const editor = await screen.findByRole('dialog', { name: 'Adicionar serviço' });
  fireEvent.click(within(editor).getByRole('button', { name: 'Cancelar' }));
  fireEvent.click(screen.getByRole('link', { name: 'Gerenciar produtos' }));
  expect(await screen.findByRole('heading', { name: 'Meus produtos' })).toBeVisible();
  expect(await screen.findByRole('heading', { name: 'Filtro de reposição' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: currentName })).not.toBeInTheDocument();
});
