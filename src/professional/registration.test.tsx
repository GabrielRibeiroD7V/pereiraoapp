import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import type { AuthGateway } from '../auth/types';
import { clearAuthReturn, rememberAuthReturn } from '../auth/flowState';
import { emptyHours } from '../hours/model';
import { emptyPresentation } from '../presentation/model';
import type { BusinessRow } from '../lib/database.types';
import type { ProfessionalCatalog, ProfessionalRepository, RegistrationInput } from './types';
import { emptyRegistration, normalizeRegistration, validateRegistration, createRegistrationSlug } from './validation';
import { readCheckpoint, writeCheckpoint } from './checkpoint';
import type { RegistrationBackup } from './registrationBackup';
import { oesteParanaFixture, regionalCityFixture } from '../test/regionalCities';
import { categoryCatalog16 } from '../test/categoryCatalog';
import { createWorkFixtures } from '../test/workFixtures';
import type { WorkRepository } from '../work/types';
import { PresenceProvider } from '../businessPresence/PresenceProvider';
import { presenceFixture } from '../test/presenceFixtures';

vi.mock('../work/profileCrop', async original => ({
  ...await original<typeof import('../work/profileCrop')>(),
  cropProfileImage: vi.fn(async () => new Blob(['cropped'], { type: 'image/webp' })),
}));
vi.mock('../work/images', async original => ({
  ...await original<typeof import('../work/images')>(),
  optimizeImage: vi.fn(async () => new Blob(['optimized'], { type: 'image/webp' })),
}));

const bid = '00000000-0000-0000-0000-000000000004';
const catalog: ProfessionalCatalog = {
  categories: [{ id: 'eletrica', name: 'Elétrica' }, { id: 'pintura', name: 'Pintura' }],
  cities: [{ id: 'mundo-novo-ms', name: 'Mundo Novo', state_code: 'MS' }, { id: 'test-city', name: 'Cidade de teste', state_code: 'MS' }],
};
const input: RegistrationInput = { ...emptyRegistration, name: 'Nome de teste', categoryId: 'eletrica', cityId: 'mundo-novo-ms' };
const business: BusinessRow = { id: bid, name: input.name, type: 'autonomo', slug: 'teste', description: null, city_id: 'mundo-novo-ms', category_id: 'eletrica',
  whatsapp: null, instagram: null, avatar_path: null, status: 'draft', created_at: '', updated_at: '' };
function gateway(authenticated = true): AuthGateway {
  const session = { user: { id: 'registration-user', email: 'test@example.invalid', displayName: 'Teste' } };
  let listener: Parameters<AuthGateway['subscribe']>[0] | null = null;
  return { getSession: vi.fn(async () => authenticated ? session : null),
    subscribe: vi.fn((fn) => { listener = fn; return () => {}; }),
    signIn: vi.fn(async () => { listener?.(session); }), signUp: vi.fn(async () => ({ confirmationRequired: true })),
    requestReset: vi.fn(async () => {}), updatePassword: vi.fn(async () => {}), signOut: vi.fn(async () => { listener?.(null); }), completeCallback: vi.fn(async () => { listener?.(session); }) };
}
function repository(): ProfessionalRepository {
  let current: BusinessRow = { ...business, status: 'published' };
  return { getCatalog: vi.fn(async () => catalog), listMine: vi.fn(async () => [current]),
    getEditable: vi.fn(async () => ({ business: current, input })), createDraft: vi.fn(async () => { current = { ...business }; return bid; }),
    saveDraft: vi.fn(async () => {}), publication: vi.fn(async () => { current = { ...current, status: 'published' }; }) };
}
function open(repo: ProfessionalRepository, path = '/conta/profissional/cadastro', auth = gateway(), hoursRepository?: import('../hours/model').HoursRepository, workRepository?: WorkRepository) {
  return render(<MemoryRouter initialEntries={[path]}><App authGateway={auth} professionalRepository={repo} hoursRepository={hoursRepository} workRepository={workRepository} /></MemoryRouter>);
}
async function details(company = false, categoryName = 'Elétrica', city = 'mundo-novo-ms', uf = 'MS') {
  await screen.findByRole('radio', { name: 'Empresa' });
  if (company) fireEvent.click(screen.getByRole('radio', { name: 'Empresa' }));
  fireEvent.change(screen.getByLabelText(company ? 'Nome da empresa' : 'Nome profissional'), { target: { value: 'Nome de teste' } });
  expect(screen.getByLabelText('Cidade', { exact: true })).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Estado', { exact: true }), { target: { value: uf } });
  fireEvent.change(screen.getByLabelText('Cidade', { exact: true }), { target: { value: city } });
  selectCategory(categoryName);
  fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Bio profissional de teste.' } });
}
function selectCategory(name: string) {
  const option = screen.getByRole<HTMLOptionElement>('option', { name });
  fireEvent.change(screen.getByLabelText('Categoria principal'), { target: { value: option.value } });
}

async function finalStep() {
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  fireEvent.change(await screen.findByLabelText('WhatsApp'), { target: { value: '5567999991234' } });
}
beforeEach(() => { sessionStorage.clear(); });

it('refaz a preparação da foto após conflito e publica no mesmo perfil', async () => {
  const repo = repository();
  vi.mocked(repo.createDraft).mockRejectedValueOnce({ code: '23505' });
  const { work } = createWorkFixtures();
  const upload = vi.spyOn(work, 'uploadProfilePhoto').mockResolvedValue(bid + '/profile/test.webp');
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:registration-photo'),
    revokeObjectURL: vi.fn(),
  }));
  try {
    open(repo, undefined, undefined, undefined, work);
    expect(await screen.findByRole('button', { name: 'Adicionar foto ou logo' })).toBeDisabled();
    await details();
    expect(screen.getByRole('heading', { name: 'Configure seu perfil profissional' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Adicionar foto ou logo' })).toBeEnabled();
    expect(repo.createDraft).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Selecionar foto principal'), {
      target: { files: [new File(['foto'], 'retrato.heic', { type: 'image/heic' })] },
    });
    const preview = await screen.findByAltText('Prévia da nova foto principal');
    Object.defineProperties(preview, { naturalWidth: { value: 900 }, naturalHeight: { value: 1200 } });
    fireEvent.load(preview);
    const confirm = screen.getByRole('button', { name: 'Confirmar e enviar foto' });
    expect(repo.createDraft).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível confirmar o envio'));
    expect(upload).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(upload).toHaveBeenCalledExactlyOnceWith(bid, expect.any(String), expect.any(Blob), null);
    expect(repo.publication).not.toHaveBeenCalled();
    const firstSlug = vi.mocked(repo.createDraft).mock.calls[0]?.[1];
    const secondSlug = vi.mocked(repo.createDraft).mock.calls[1]?.[1];
    expect(secondSlug).not.toEqual(firstSlug);
    expect(screen.getByRole('button', { name: 'Trocar foto ou logo' })).toBeEnabled();
    await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.publication).toHaveBeenCalledExactlyOnceWith(bid, 'publish', 'draft'));
    expect(repo.createDraft).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});


it.each([false,true])('oferece as 16 categorias no primeiro cadastro (empresa=%s)',async company=>{
  const repo=repository();
  repo.getCatalog=vi.fn(async()=>({...catalog,categories:categoryCatalog16}));
  open(repo);await details(company);
  for(const category of categoryCatalog16){
    selectCategory(category.name);
    expect(screen.getByLabelText('Categoria principal')).toHaveValue(category.id);
  }
  selectCategory('Climatização');
  fireEvent.click(screen.getByText(/^Categorias adicionais/));
  for(const category of categoryCatalog16.filter(c=>c.id!=='climatizacao'))expect(screen.getByRole('checkbox',{name:category.name})).toBeInTheDocument();
  expect(repo.createDraft).not.toHaveBeenCalled();
});

it('edita categoria nova e adicionais com dados salvos, sem recriar o negócio',async()=>{
  const repo=repository();
  repo.getCatalog=vi.fn(async()=>({...catalog,categories:categoryCatalog16}));
  repo.getEditable=vi.fn(async()=>({business:{...business,status:'published' as const,category_id:'serralheria-metalurgica'},input:{...input,categoryId:'serralheria-metalurgica',additionalCategoryIds:['jardinagem-paisagismo']}}));
  open(repo,`/conta/profissional/${bid}/editar`);
  const primary=await screen.findByLabelText('Categoria principal');
  expect(primary).toHaveValue('serralheria-metalurgica');
  fireEvent.click(screen.getByText(/^Categorias adicionais/));
  expect(screen.getByRole('checkbox',{name:'Jardinagem e Paisagismo'})).toBeChecked();
  expect(screen.getAllByRole('checkbox')[0]).toHaveAccessibleName('Jardinagem e Paisagismo');
  fireEvent.change(primary,{target:{value:'mecanica-automotivo'}});
  fireEvent.click(screen.getByRole('checkbox',{name:'Beleza e Estética'}));
  fireEvent.click(screen.getByRole('button',{name:'Salvar alterações'}));
  await waitFor(()=>expect(repo.saveDraft).toHaveBeenCalledWith(bid,expect.objectContaining({categoryId:'mecanica-automotivo',additionalCategoryIds:expect.arrayContaining(['jardinagem-paisagismo','beleza-estetica'])})));
  expect(repo.createDraft).not.toHaveBeenCalled();
});

describe('cadastro progressivo e espaço profissional', () => {
  it('abre edição existente sem voltar ao cadastro em etapas', async () => {
    const repo = repository(); open(repo, `/conta/profissional/${bid}/editar?secao=bio`);
    expect(await screen.findByLabelText('Bio')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
    expect(repo.createDraft).not.toHaveBeenCalled();
  });
  it('confirmação PKCE usa o destino salvo e recupera o cadastro sem criar outro perfil', async () => {
    const repo = repository();
    const auth = gateway(false);
    repo.registrationBackup = {
      read: vi.fn(async () => ({
        input: { ...input, whatsapp: '5567999991234' },
        step: 3,
        hours: emptyHours(),
        attendance: null,
        presentation: emptyPresentation,
        presentationDirty: false,
        checkpoint: null,
      })),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    };
    rememberAuthReturn('/conta/profissional/cadastro');
    try {
      open(repo, '/auth/retorno?code=local-test', auth);
      expect(await screen.findByText('Seu progresso foi recuperado.')).toBeVisible();
      expect(screen.getByLabelText('WhatsApp')).toHaveValue('5567999991234');
      expect(auth.completeCallback).toHaveBeenCalledWith('local-test');
      expect(repo.createDraft).not.toHaveBeenCalled();
    } finally {
      clearAuthReturn();
    }
  });
  it('visitante é autenticado e retorna ao cadastro', async () => {
    const repo = repository();
    const auth = gateway(false);
    repo.listMine=vi.fn(async()=>[]);
    open(repo, '/', auth);
    fireEvent.click(screen.getByRole('button',{name:/Mostrar banner 2/}));
    fireEvent.click(screen.getByRole('link', { name: /Profissional, divulgue seu trabalho/ }));
    await screen.findByRole('heading', { level: 1, name: 'Entrar' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled());
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'test@example.invalid' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'somente-teste-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('radio', { name: 'Profissional autônomo' })).toBeInTheDocument();
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it.each([false, true])('publica em duas etapas e preserva os campos (empresa=%s)', async (company) => {
    const repo = repository(); open(repo); await details(company);
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Minha bio profissional de teste.' } });
    expect(screen.queryByLabelText('CNPJ')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Mundo Novo/MS' })).not.toBeInTheDocument();
    expect(screen.getByText('Mundo Novo/MS já está incluída')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Estado atendido'),{target:{value:'MS'}});
    fireEvent.change(screen.getByLabelText('Adicionar cidade atendida'),{target:{value:'test-city'}});
    await finalStep();
    expect(screen.getByText('Minha bio profissional de teste.')).toBeInTheDocument();
    if (company) {
      fireEvent.click(screen.getByText('Dados empresariais privados', { exact: true, selector: 'summary' }));
      fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Empresa de teste' } });
      fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '12.345.678/0001-99' } });
    } else expect(screen.queryByLabelText('CPF')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '+55 (67) 99999-1234' } });
    fireEvent.change(screen.getByLabelText('Instagram (opcional)'), { target: { value: '@teste' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await screen.findByRole('heading', { level: 1, name: input.name });
    expect(repo.createDraft).toHaveBeenCalledOnce();
    expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ type: company ? 'empresa' : 'autonomo', description: 'Minha bio profissional de teste.', whatsapp: '5567999991234', instagram: 'teste', areaCityIds: ['mundo-novo-ms', 'test-city'] }));
    const saved = vi.mocked(repo.saveDraft).mock.calls[0]?.[1];
    if (company) expect(saved).toMatchObject({ legalName: 'Empresa de teste', taxId: '12345678000199' });
    expect(saved).not.toHaveProperty('status'); expect(saved).not.toHaveProperty('ownerId');
    expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft');
    expect(await screen.findByText('Seu perfil foi publicado.')).toBeInTheDocument();
    expect(readCheckpoint('registration-user')).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Navegação principal' })).getAllByRole('link')).toHaveLength(5);
  });

  it.each(['autonomo', 'empresa'] as const)('preserva origem e várias áreas de MS/PR entre etapas (%s)', async type => {
    const repo = repository();
    repo.getCatalog = vi.fn(async () => ({ ...catalog, cities: regionalCityFixture.map(city => ({ id: city.id, name: city.name, state_code: city.stateCode })) }));
    open(repo); await details(type === 'empresa');
    fireEvent.change(screen.getByLabelText('Estado',{exact:true}),{target:{value:'PR'}});
    fireEvent.change(screen.getByLabelText('Cidade', { exact: true }), { target: { value: 'terra-roxa-pr' } });
    fireEvent.change(screen.getByLabelText('Estado atendido'),{target:{value:'MS'}});
    fireEvent.change(screen.getByLabelText('Adicionar cidade atendida'),{target:{value:'mundo-novo-ms'}});
    fireEvent.change(screen.getByLabelText('Estado atendido'),{target:{value:'PR'}});
    fireEvent.change(screen.getByLabelText('Adicionar cidade atendida'),{target:{value:'guaira-pr'}});
    fireEvent.change(screen.getByLabelText('Estado atendido'),{target:{value:'MS'}});
    fireEvent.change(screen.getByLabelText('Adicionar cidade atendida'),{target:{value:'eldorado-ms'}});
    await finalStep();
    expect(screen.getByRole('region', { name: 'Revisão do cadastro' })).toHaveTextContent('Terra Roxa/PR');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByLabelText('Cidade', { exact: true })).toHaveValue('terra-roxa-pr');
    expect(screen.getByRole('list',{name:'Cidades adicionais selecionadas'})).toHaveTextContent('Guaíra/PR');
    expect(screen.getByRole('list',{name:'Cidades adicionais selecionadas'})).toHaveTextContent('Eldorado/MS');
    await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ type, cityId: 'terra-roxa-pr', areaCityIds: ['terra-roxa-pr', 'mundo-novo-ms', 'guaira-pr', 'eldorado-ms'] })));
    expect(repo.createDraft).toHaveBeenCalledOnce();
  });

  it('publica com Lovat como origem e as outras novas localidades como áreas de atendimento', async () => {
    const repo = repository();
    repo.getCatalog = vi.fn(async () => ({
      ...catalog, cities: [...regionalCityFixture, ...oesteParanaFixture]
        .map(city => ({ id: city.id, name: city.name, state_code: city.stateCode })),
    }));
    open(repo); await details(false);
    fireEvent.change(screen.getByLabelText('Estado', { exact: true }), { target: { value: 'PR' } });
    fireEvent.change(screen.getByLabelText('Cidade', { exact: true }), { target: { value: 'lovat-pr' } });
    for (const city of oesteParanaFixture.filter(city => city.id !== 'lovat-pr')) {
      fireEvent.change(screen.getByLabelText('Estado atendido'), { target: { value: 'PR' } });
      fireEvent.change(screen.getByLabelText('Adicionar cidade atendida'), { target: { value: city.id } });
    }
    await finalStep();
    const review = screen.getByRole('region', { name: 'Revisão do cadastro' });
    for (const city of oesteParanaFixture) expect(review).toHaveTextContent(city.name + '/PR');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({
      cityId: 'lovat-pr', areaCityIds: expect.arrayContaining(oesteParanaFixture.map(city => city.id)),
    })));
    expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft');
  });

  it('edição preserva a origem e as áreas existentes sem voltar automaticamente a Mundo Novo', async () => {
    const repo = repository();
    repo.getCatalog = vi.fn(async () => ({ ...catalog, cities: regionalCityFixture.map(city => ({ id: city.id, name: city.name, state_code: city.stateCode })) }));
    repo.getEditable = vi.fn(async () => ({ business: { ...business, status: 'published' as const, city_id: 'guaira-pr' }, input: { ...input, cityId: 'guaira-pr', areaCityIds: ['guaira-pr', 'eldorado-ms'] } }));
    open(repo, `/conta/profissional/${bid}/editar`);
    fireEvent.click(await screen.findByRole('tab', { name: 'Atendimento' }));
    expect(screen.getByLabelText('Cidade de origem', { exact: true })).toHaveValue('guaira-pr');
    expect(screen.getByRole('list',{name:'Cidades adicionais selecionadas'})).toHaveTextContent('Eldorado/MS');
    expect(screen.getByRole('list',{name:'Cidades adicionais selecionadas'})).not.toHaveTextContent('Mundo Novo/MS');
    expect(repo.saveDraft).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '5567999991234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ cityId: 'guaira-pr', areaCityIds: ['guaira-pr', 'eldorado-ms'] })));
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it.each([false, true])('preserva várias especialidades, promove principal e salva sem duplicar negócio (empresa=%s)', async company => {
    const repo = repository(); open(repo); await details(company);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pintura' }));
    await finalStep();
    expect(screen.getByRole('region', { name: 'Revisão do cadastro' })).toHaveTextContent('Pintura');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('checkbox', { name: 'Pintura' })).toBeChecked();
    selectCategory('Pintura');
    expect(screen.getByRole('checkbox', { name: 'Elétrica' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Pintura' })).not.toBeInTheDocument();
    await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ categoryId: 'pintura', additionalCategoryIds: ['eletrica'] })));
    expect(repo.createDraft).toHaveBeenCalledOnce();
  });
  it('edição carrega as adicionais e permite removê-las sem excluir serviços', async () => {
    const repo = repository();
    repo.getEditable = vi.fn(async () => ({ business: { ...business, status: 'published' as const }, input: { ...input, additionalCategoryIds: ['pintura'], expectedSpecialties: { primaryId: 'eletrica', additionalIds: ['pintura'] } } }));
    open(repo, `/conta/profissional/${bid}/editar`);
    expect(await screen.findByRole('checkbox', { name: 'Pintura' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Remover especialidade Pintura' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ additionalCategoryIds: [], expectedSpecialties: { primaryId: 'eletrica', additionalIds: ['pintura'] } })));
    expect(repo.createDraft).not.toHaveBeenCalled();
  });
  it('migração pendente mantém a categoria principal e o cadastro anterior funcionando', async () => {
    const repo = repository(); repo.getCatalog = vi.fn(async () => ({ ...catalog, specialtiesAvailable: false }));
    open(repo); await details();
    expect(screen.queryByRole('checkbox', { name: 'Pintura' })).not.toBeInTheDocument();
    expect(screen.getByText(/especialidades adicionais aguardam/)).toBeVisible();
    await finalStep(); fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ categoryId: 'eletrica', additionalCategoryIds: [] })));
  });
  it('conflito preserva as escolhas e não cria outro perfil na repetição', async () => {
    const repo = repository(); repo.saveDraft = vi.fn().mockRejectedValue({ code: '40001' });
    open(repo); await details(); fireEvent.click(screen.getByRole('checkbox', { name: 'Pintura' })); await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Outro responsável');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('checkbox', { name: 'Pintura' })).toBeChecked();
    expect(repo.createDraft).toHaveBeenCalledOnce();
  });
  it('valida campos e preserva dados ao voltar etapas', async () => {
    const repo = repository(); open(repo);
    await screen.findByRole('radio', { name: 'Profissional autônomo' });
    fireEvent.change(screen.getByLabelText('Nome profissional'), { target: { value: 'Nome de teste' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Continuar' }).closest('form')!);
    expect(screen.getByRole('alert')).toHaveTextContent('Selecione uma categoria');
    selectCategory('Elétrica');
    fireEvent.change(screen.getByLabelText('Estado', { exact: true }), { target: { value: 'MS' } });
    fireEvent.change(screen.getByLabelText('Cidade', { exact: true }), { target: { value: 'mundo-novo-ms' } });
    await finalStep();
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: 'errado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    expect(screen.getByRole('alert')).toHaveTextContent('WhatsApp');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByLabelText('Nome profissional')).toHaveValue('Nome de teste');
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it('preserva dados empresariais ao voltar da revisão para informações e avançar', async () => {
    open(repository()); await details(true); await finalStep();
    fireEvent.click(screen.getByText('Dados empresariais privados', { exact: true, selector: 'summary' }));
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Nome privado existente' } });
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '12345678000199' } });
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByLabelText('Categoria principal')).toHaveValue('eletrica');
    expect(screen.getByLabelText('Nome da empresa')).toHaveValue('Nome de teste');
    await finalStep();
    expect(screen.getByLabelText('Razão social')).toHaveValue('Nome privado existente');
    expect(screen.getByLabelText('CNPJ')).toHaveValue('12345678000199');
  });

  it('publica sem descrição e mantém somente Guaíra como área de atendimento', async () => {
    const repo = repository();
    repo.getCatalog = vi.fn(async () => ({ ...catalog, cities: [...catalog.cities, { id: 'guaira-pr', name: 'Guaíra', state_code: 'PR' }] }));
    open(repo); await details(false, 'Elétrica', 'guaira-pr', 'PR');
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: '' } });
    await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({
      cityId: 'guaira-pr', areaCityIds: ['guaira-pr'], description: '',
    })));
    await waitFor(() => expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft'));
  });


  it('recupera etapa, campos e horários ao reabrir e limpa o backup ao publicar', async () => {
    const repo = repository();
    let saved: RegistrationBackup | null = null;
    const backup = {
      read: vi.fn(async () => saved),
      save: vi.fn(async (_uid: string, value: RegistrationBackup) => { saved = value; }),
      clear: vi.fn(async () => { saved = null; }),
    };
    repo.registrationBackup = backup;
    const hours = { available: vi.fn(async () => true), get: vi.fn(async () => ({ available: true, data: null })), save: vi.fn(async () => {}) };
    const first = open(repo, undefined, undefined, hours);
    await details();
    await finalStep();
    fireEvent.click(screen.getByText('Horários de atendimento (opcional)', { selector: 'summary' }));
    fireEvent.click(screen.getByLabelText('Informar dias e horários'));
    fireEvent.click(screen.getByLabelText('Segunda-feira'));
    fireEvent.change(screen.getByLabelText('Início de Segunda-feira, intervalo 1'), { target: { value: '09:30' } });
    await waitFor(() => expect(backup.save).toHaveBeenLastCalledWith('registration-user',
      expect.objectContaining({ step: 3, hours: expect.objectContaining({ enabled: true }) })), { timeout: 1800 });
    first.unmount();
    open(repo, undefined, undefined, hours);
    expect(await screen.findByText('Seu progresso foi recuperado.')).toBeInTheDocument();
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('5567999991234');
    fireEvent.click(screen.getByText('Horários de atendimento (opcional)', { selector: 'summary' }));
    expect(screen.getByLabelText('Início de Segunda-feira, intervalo 1')).toHaveValue('09:30');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await waitFor(() => expect(backup.clear).toHaveBeenCalledWith('registration-user'));
    expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft');
    expect(saved).toBeNull();
  });

  it.each([1, 2])('recupera o identificador antigo %s na etapa de perfil, sem perder campos', async step => {
    const repo = repository();
    repo.registrationBackup = {
      read: vi.fn(async () => ({ input, step, hours: emptyHours(), attendance: null,
        presentation: emptyPresentation, presentationDirty: false, checkpoint: null })),
      save: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
    };
    open(repo);
    expect(await screen.findByLabelText('Nome profissional')).toHaveValue(input.name);
    const progress = screen.getByRole('list', { name: 'Etapas do cadastro' });
    expect(within(progress).getAllByRole('listitem')).toHaveLength(2);
    expect(within(progress).getByText('Perfil e cidades').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByLabelText('Cidade', { exact: true })).toHaveValue(input.cityId);
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it('recupera o backup da conta depois de reconectar sem iniciar outro perfil', async () => {
    const repo = repository();
    const read = vi.fn(async () => ({
      input: { ...input, whatsapp: '5567999991234' }, step: 3, hours: emptyHours(),
      attendance: null, presentation: emptyPresentation, presentationDirty: false, checkpoint: null,
    })).mockRejectedValueOnce(new TypeError('falha simulada'));
    repo.registrationBackup = { read, save: vi.fn(async () => {}), clear: vi.fn(async () => {}) };
    open(repo);
    expect(await screen.findByRole('alert')).toHaveTextContent('Confira sua conexão');
    act(() => window.dispatchEvent(new Event('online')));
    expect(await screen.findByLabelText('WhatsApp')).toHaveValue('5567999991234');
    expect(screen.getByRole('button', { name: 'Publicar meu perfil' })).toBeEnabled();
    expect(read).toHaveBeenCalledTimes(2);
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it('reenvia o progresso atual na reconexão e preserva o contato sem publicar', async () => {
    const repo = repository();
    let saved: RegistrationBackup | null = null;
    let online = false;
    const save = vi.fn(async (_uid: string, value: RegistrationBackup) => {
      if (!online) throw new TypeError('offline');
      saved = value;
    });
    repo.registrationBackup = { read: vi.fn(async () => saved), save, clear: vi.fn(async () => {}) };
    const first = open(repo);
    await details();
    await finalStep();
    const whatsapp = screen.getByLabelText('WhatsApp');
    fireEvent.change(whatsapp, { target: { value: '+55 (67) 99999-0000' } });
    expect(await screen.findByText(/Progresso ainda não salvo/)).toBeVisible();
    expect(whatsapp).toHaveValue('+55 (67) 99999-0000');

    online = true;
    act(() => window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith('registration-user',
      expect.objectContaining({ step: 3, input: expect.objectContaining({ whatsapp: '+55 (67) 99999-0000' }) })));
    await screen.findByText('Progresso salvo na sua conta.');
    first.unmount();
    open(repo);
    expect(await screen.findByLabelText('WhatsApp')).toHaveValue('+55 (67) 99999-0000');
    expect(repo.createDraft).not.toHaveBeenCalled();
    expect(repo.publication).not.toHaveBeenCalled();
  });

  it('bloqueia publicação sem WhatsApp sem criar um perfil incompleto', async () => {
    const repo = repository(); open(repo); await details(); await finalStep();
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('WhatsApp');
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it('publica um rascunho sem descrição e sem editar nenhum campo', async () => {
    const repo = repository();
    repo.getEditable = vi.fn(async () => ({ business, input: {
      ...input, description: '', whatsapp: '5567999991234',
    } }));
    open(repo, `/conta/profissional/${bid}/editar`);
    const button = await screen.findByRole('button', { name: 'Publicar meu perfil' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft'));
    expect(repo.saveDraft).not.toHaveBeenCalled();
  });

  it('retoma o mesmo rascunho após falha parcial', async () => {
    const repo = repository(); vi.mocked(repo.saveDraft).mockRejectedValueOnce(new Error('test-only'));
    open(repo); await details(); await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await screen.findByRole('alert');
    expect(readCheckpoint('registration-user')?.businessId).toBe(bid);
    expect(JSON.stringify(readCheckpoint('registration-user'))).not.toContain('whatsapp');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await screen.findByRole('heading', { level: 1, name: input.name });
    expect(repo.createDraft).toHaveBeenCalledOnce();
    expect(repo.saveDraft).toHaveBeenCalledTimes(2);
  });

  it('impede submissão duplicada enquanto aguarda persistência', async () => {
    const repo = repository();
    let resolve!: (id: string) => void;
    repo.createDraft = vi.fn(() => new Promise<string>((done) => { resolve = done; }));
    open(repo); await details(); await finalStep();
    const form = screen.getByRole('button', { name: 'Publicar meu perfil' }).closest('form')!;
    fireEvent.submit(form); fireEvent.submit(form);
    expect(repo.createDraft).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled();
    await act(async () => resolve(bid));
    await screen.findByRole('heading', { level: 1, name: input.name });
  });

  it('edita um perfil existente sem executar criação', async () => {
    writeCheckpoint('registration-user', { slug: 'draft-teste', businessId: bid });
    const repo = repository(); open(repo, `/conta/profissional/${bid}/editar`);
    fireEvent.change(await screen.findByLabelText('Bio'), { target: { value: 'Bio alterada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledOnce());
    expect(repo.createDraft).not.toHaveBeenCalled();
    expect(repo.getEditable).toHaveBeenCalledWith(bid);
    // An unrelated first-registration checkpoint is not touched by the editor.
    expect(readCheckpoint('registration-user')?.businessId).toBe(bid);
  });

  it('bloqueia cadastro com aviso honesto antes da nova migração', async () => {
    const repo = repository(); vi.mocked(repo.getCatalog).mockRejectedValue({ code: 'SETUP_REQUIRED' });
    open(repo);
    expect(await screen.findByRole('alert')).toHaveTextContent('aguarda uma atualização do banco');
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('não mostra formulário de edição quando a conta não é membro autorizado', async () => {
    const repo = repository(); vi.mocked(repo.getEditable).mockRejectedValue({ code: 'NOT_MANAGER' });
    open(repo, `/conta/profissional/${bid}/editar`);
    expect(await screen.findByRole('alert')).toHaveTextContent('não tem permissão');
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  });

  it('reconhece colisão de slug e permite nova tentativa', async () => {
    const repo = repository(); vi.mocked(repo.createDraft).mockRejectedValueOnce({ code: '23505' });
    open(repo); await details(); await finalStep();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('identificador já está em uso');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
    await screen.findByRole('heading', { level: 1, name: input.name });
    expect(repo.createDraft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(repo.createDraft).mock.calls[0]?.[1]).not.toBe(vi.mocked(repo.createDraft).mock.calls[1]?.[1]);
  });
});

describe('normalização e validação', () => {
  it('inclui cidade principal e deduplica áreas', () => {
    expect(normalizeRegistration({ ...input, areaCityIds: ['mundo-novo-ms', 'mundo-novo-ms'] }).areaCityIds).toEqual(['mundo-novo-ms']);
  });
  it('rejeita cidade e categoria fora do catálogo', () => {
    expect(validateRegistration({ ...input, cityId: 'unknown' }, catalog, 3)).toContain('cidade');
    expect(validateRegistration({ ...input, categoryId: '' }, catalog, 3)).toContain('categoria');
  });
  it('gera slug estável a partir do sufixo da tentativa', () => {
    expect(createRegistrationSlug('João & Cia', 'abc')).toBe('joao-cia-abc');
  });
});

it.each([false,true])('horários opcionais preservam ida/volta e gravam somente no negócio criado (empresa=%s)',async company=>{
 const repo=repository(),hours:import('../hours/model').HoursRepository={available:vi.fn(async()=>true),get:vi.fn(async()=>({available:true,data:null})),save:vi.fn(async()=>{})};
 open(repo,undefined,undefined,hours);await details(company);await finalStep();fireEvent.click(screen.getByText('Horários de atendimento (opcional)',{selector:'summary'}));
 fireEvent.click(screen.getByLabelText('Informar dias e horários'));fireEvent.click(screen.getByLabelText('Segunda-feira'));fireEvent.change(screen.getByLabelText('Início de Segunda-feira, intervalo 1'),{target:{value:'09:30'}});
 fireEvent.click(screen.getByRole('button',{name:'Voltar'}));await finalStep();fireEvent.click(screen.getByText('Horários de atendimento (opcional)',{selector:'summary'}));expect(screen.getByLabelText('Início de Segunda-feira, intervalo 1')).toHaveValue('09:30');expect(hours.save).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Publicar meu perfil'}));await screen.findByRole('heading',{name:input.name,level:1});expect(hours.save).toHaveBeenCalledWith(bid,expect.objectContaining({enabled:true,schedule:[[],[{start:'09:30',end:'18:00'}],[],[],[],[],[]]}));expect(repo.createDraft).toHaveBeenCalledOnce();expect(repo.saveDraft).toHaveBeenCalledOnce();
});

it('indisponibilidade opcional dos horários não impede cadastro nem grava valores vazios sobre dados existentes',async()=>{
 const repo=repository(),hours:import('../hours/model').HoursRepository={available:vi.fn(async()=>{throw Error('offline');}),get:vi.fn(),save:vi.fn()};open(repo,undefined,undefined,hours);await details();await finalStep();fireEvent.click(screen.getByRole('button',{name:'Publicar meu perfil'}));await screen.findByRole('heading',{name:input.name,level:1});expect(repo.saveDraft).toHaveBeenCalledOnce();expect(hours.save).not.toHaveBeenCalled();
});

// Matriz de interface local; persistência real/RLS são cobertas no PostgreSQL descartável.
it.each(categoryCatalog16.flatMap(category=>[false,true].map(company=>({category,company}))))('cadastro completo: $category.id / empresa=$company',async({category,company})=>{
  const repo=repository();repo.getCatalog=vi.fn(async()=>({...catalog,categories:categoryCatalog16}));
  open(repo);await details(company,category.name);
  fireEvent.change(screen.getByLabelText('Descrição'),{target:{value:'Descrição local para validação da matriz.'}});
  const extra=categoryCatalog16.find(c=>c.id!==category.id)!;
  fireEvent.click(screen.getByRole('checkbox',{name:extra.name}));
  await finalStep();
  fireEvent.change(screen.getByLabelText('WhatsApp'),{target:{value:'+55 (67) 99999-1234'}});
  fireEvent.click(screen.getByRole('button',{name:'Publicar meu perfil'}));
  await waitFor(()=>expect(repo.saveDraft).toHaveBeenCalledWith(bid,expect.objectContaining({categoryId:category.id,type:company?'empresa':'autonomo',additionalCategoryIds:[extra.id]})));
  expect(repo.createDraft).toHaveBeenCalledOnce();
});

it('salva as duas modalidades no Paraguai e respeita a revogação antes de repetir uma publicação', async () => {
  const repo = repository();
  vi.mocked(repo.publication!).mockRejectedValueOnce(new Error('Falha ao publicar'));
  const presence = presenceFixture();
  repo.getCatalog = vi.fn(async () => ({ ...catalog, cities: [...catalog.cities,
    { id: 'salto-del-guaira-py', name: 'Salto del Guairá', state_code: 'PY' }] }));
  render(<PresenceProvider value={presence.repository}><MemoryRouter initialEntries={['/conta/profissional/cadastro']}>
    <App authGateway={gateway()} professionalRepository={repo} />
  </MemoryRouter></PresenceProvider>);
  await screen.findByRole('radio', { name: 'Empresa' });
  fireEvent.change(screen.getByLabelText('Nome profissional'), { target: { value: 'Nome de teste' } });
  fireEvent.change(screen.getByLabelText('Estado ou região'), { target: { value: 'MS' } });
  fireEvent.change(screen.getByLabelText('Cidade', { exact: true }), { target: { value: 'mundo-novo-ms' } });
  selectCategory('Elétrica');
  await finalStep();
  const section = within(screen.getByRole('region', { name: 'Local de atendimento no cadastro' }));
  fireEvent.click(section.getByLabelText('Atendo em um local fixo'));
  expect(section.getByLabelText('Atendo no endereço do cliente')).toBeChecked();
  fireEvent.change(section.getByLabelText('Estado ou região'), { target: { value: 'PY' } });
  fireEvent.change(section.getByLabelText('Cidade do local de atendimento'), { target: { value: 'salto-del-guaira-py' } });
  fireEvent.change(section.getByLabelText('Código postal'), { target: { value: '140101' } });
  fireEvent.change(section.getByLabelText('Rua ou avenida'), { target: { value: 'Av. de teste' } });
  fireEvent.change(section.getByLabelText('Número'), { target: { value: '10' } });
  fireEvent.change(section.getByLabelText('Bairro'), { target: { value: 'Centro' } });
  const consent = section.getByLabelText('Exibir meu endereço de atendimento no perfil público');
  expect(consent).not.toBeChecked();
  fireEvent.click(consent);
  fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
  await screen.findByRole('alert');
  expect(repo.publication).toHaveBeenCalledWith(bid, 'publish', 'draft');
  expect(presence.repository.command).toHaveBeenCalledExactlyOnceWith(bid, 'location',
    expect.objectContaining({ mode: 'both', public_address: true, city_id: 'salto-del-guaira-py', postal_code: '140101' }));
  expect(repo.saveDraft).toHaveBeenCalledWith(bid, expect.objectContaining({ cityId: 'mundo-novo-ms' }));
  fireEvent.click(section.getByLabelText('Atendo em um local fixo'));
  fireEvent.click(screen.getByRole('button', { name: 'Publicar meu perfil' }));
  await waitFor(() => expect(repo.publication).toHaveBeenCalledTimes(2));
  expect(presence.repository.command).toHaveBeenLastCalledWith(bid, 'location',
    expect.objectContaining({ mode: 'home', public_address: false, version: 1 }));
});
