import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { regionalCityFixture } from '../test/regionalCities';
import { marketplaceFixture } from '../test/marketplaceFixtures';
import { categoryCatalog16 as catalog, categoryCatalog23 } from '../test/categoryCatalog';
import type { OffersRepository } from '../offers/model';

function History() {
  const nav=useNavigate(),location=useLocation();
  return <><button onClick={()=>nav(-1)}>Histórico anterior</button><button onClick={()=>nav(1)}>Histórico seguinte</button><output aria-label="URL de teste">{location.search}</output></>;
}
function open(path:string, unified=false, delayed=false, categories=catalog) {
  const market=marketplaceFixture();
  market.getCities = async () => regionalCityFixture.map(({ id, name, stateCode }) => ({ id, name, state: stateCode }));
  let resolve!: (value:typeof catalog)=>void;
  market.getCategories=vi.fn(()=>delayed?new Promise<typeof catalog>(done=>{resolve=done;}):Promise.resolve(categories));
  market.search=vi.fn(async(_filters,page)=>({items:[],page,hasNext:page===1}));
  const offers={search:vi.fn(async()=>Array.from({length:21},(_,i)=>({id:String(i),kind:'provider',url:'/prestadores/local-'+i,title:'Resultado local '+i,description:'',author:'Fixture local',pricing_type:null}))) } as unknown as OffersRepository;
  render(<MemoryRouter initialEntries={[path]}><App marketplaceRepository={market} offersRepository={unified?offers:undefined} /><History /></MemoryRouter>);
  return {market,offers,resolve:(value:typeof catalog)=>resolve(value)};
}

it('mantém doze populares e revela as 16 em lista compacta ao abrir',async()=>{
  open('/');
  const region=screen.getByRole('region',{name:'Categorias em destaque'});
  await waitFor(()=>expect(region.querySelectorAll('.category-tile')).toHaveLength(12));
  const details=region.querySelector('details')!;
  expect(details).not.toHaveAttribute('open');
  fireEvent.click(within(region).getByText('Ver todas as categorias'));
  details.open=true;
  await waitFor(()=>expect(within(screen.getByRole('list',{name:'Todas as categorias'})).getAllByRole('link')).toHaveLength(16));
  for(const category of catalog)expect(within(screen.getByRole('list',{name:'Todas as categorias'})).getByRole('link',{name:category.name})).toHaveAttribute('href',`/buscar?categoria=${category.id}`);
});

it.each([false,true])('as 16 opções e URLs não dependem das seis ilustrações (unificada=%s)',async unified=>{
  const f=open('/buscar?categoria=beleza-estetica&cidade=guaira-pr',unified,true);
  const select=await screen.findByRole('combobox',{name:unified?'Área':'Categoria'});
  expect(select).toHaveValue('beleza-estetica');
  f.resolve(catalog);
  await screen.findByRole('option',{name:'Beleza e Estética'});
  expect(select).toHaveValue('beleza-estetica');
  for(const category of catalog){
    expect(Array.from((select as HTMLSelectElement).options).some(option => option.value === category.id)).toBe(true);
  }
  fireEvent.change(select,{target:{value:'mecanica-automotivo'}});
  if (!unified) fireEvent.submit(screen.getByRole('search'));
  await waitFor(()=>expect(screen.getByLabelText('URL de teste')).toHaveTextContent('categoria=mecanica-automotivo'));
  expect(screen.getByLabelText('URL de teste')).toHaveTextContent('cidade=guaira-pr');
  if(unified)await waitFor(()=>expect(f.offers.search).toHaveBeenLastCalledWith(expect.objectContaining({area:'mecanica-automotivo',city:'guaira-pr'}),expect.any(AbortSignal)));
  else await waitFor(()=>expect(f.market.search).toHaveBeenLastCalledWith(expect.objectContaining({categoryId:'mecanica-automotivo',cityId:'guaira-pr'}),1,expect.any(AbortSignal)));
  fireEvent.click(screen.getByRole('button',{name:/Próxima/}));
  expect(screen.getByLabelText('URL de teste')).toHaveTextContent('pagina=2');
  expect(screen.getByLabelText('URL de teste')).toHaveTextContent('categoria=mecanica-automotivo');
  fireEvent.click(screen.getByRole('button',{name:'Histórico anterior'}));
  await waitFor(()=>expect(screen.getByLabelText('URL de teste')).not.toHaveTextContent('pagina=2'));
  fireEvent.click(screen.getByRole('button',{name:'Histórico anterior'}));
  await waitFor(()=>expect(screen.getByRole('combobox',{name:unified?'Área':'Categoria'})).toHaveValue('beleza-estetica'));
  fireEvent.click(screen.getByRole('button',{name:'Histórico seguinte'}));
  await waitFor(()=>expect(screen.getByRole('combobox',{name:unified?'Área':'Categoria'})).toHaveValue('mecanica-automotivo'));
});

it('mostra os sete cards novos sem alterar os doze destaques', async () => {
  open('/', false, false, categoryCatalog23);
  const region = screen.getByRole('region', { name: 'Categorias em destaque' });
  await waitFor(() => expect(region.querySelectorAll('.category-tile')).toHaveLength(12));
  const details = region.querySelector('details')!;
  details.open = true;
  const list = screen.getByRole('list', { name: 'Todas as categorias' });
  expect(within(list).getAllByRole('link')).toHaveLength(23);
  for (const { id, name } of categoryCatalog23.slice(16)) {
    const link = within(list).getByRole('link', { name });
    expect(link).toHaveAttribute('href', '/buscar?categoria=' + id);
    expect(link.querySelector('img')).toHaveAttribute('src', '/images/categories/illustrations/' + id + '.svg');
  }
});

it('mantém funilaria e pintura residencial em segmentos distintos e preserva categorias novas', async () => {
  const names = [...catalog, { id: 'funilaria-pintura-automotiva', name: 'Funilaria e pintura automotiva' },
    { id: 'passadoria', name: 'Passadoria' }];
  open('/', false, false, names);
  const details = screen.getByText('Ver todas as categorias').closest('details')!;
  details.open = true;
  await screen.findByRole('link', { name: 'Funilaria e pintura automotiva' });
  const catalogList = screen.getByRole('list', { name: 'Todas as categorias' });
  const sectionOf = (name: string) => within(catalogList).getByRole('link', { name }).closest('section');
  expect(sectionOf('Funilaria e pintura automotiva')).toHaveTextContent('Automotivo e transporte');
  expect(sectionOf('Pintura')).toHaveTextContent('Casa, obras e manutenção');
  expect(sectionOf('Materiais e ferramentas')).toHaveTextContent('Comércio e materiais');
  expect(sectionOf('Passadoria')).toHaveTextContent('Outros serviços');
});

it('sugere categorias ativas mesmo quando não há perfis com aquele termo', async () => {
  const { offers } = open('/buscar?cidade=todas&regiao=PR&tipo=empresa', true);
  vi.mocked(offers.search).mockResolvedValue([]);
  await screen.findByRole('option', { name: 'Elétrica' });
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'eletri' } });
  const category = await within(screen.getByRole('list', { name: 'Sugestões de busca' })).findByRole('link', { name: 'Elétrica Categoria' });
  expect(category).toHaveAttribute('href', '/buscar?categoria=eletrica&cidade=todas&regiao=PR&tipo=empresa');
  fireEvent.click(category);
  await waitFor(() => expect(offers.search).toHaveBeenLastCalledWith(expect.objectContaining({
    query: '', city: 'todas', region: 'PR', area: 'eletrica', providerType: 'empresa', page: 1,
  }), expect.any(AbortSignal)));
});

it('busca por região inteira, refina por cidade e mantém o filtro ao paginar e voltar', async () => {
  const { offers } = open('/buscar', true);
  await screen.findByRole('option', { name: 'Guaíra/PR' });
  expect(offers.search).toHaveBeenCalledWith(expect.objectContaining({ city: 'todas', region: '' }), expect.any(AbortSignal));
  fireEvent.change(screen.getByLabelText('Região de atendimento'), { target: { value: 'PR' } });
  expect(screen.getByLabelText('Cidade atendida')).toHaveDisplayValue('Todas da região');
  expect(screen.queryByRole('option', { name: 'Mundo Novo/MS' })).not.toBeInTheDocument();
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(offers.search).toHaveBeenLastCalledWith(expect.objectContaining({
    city: 'todas', region: 'PR', page: 1,
  }), expect.any(AbortSignal)));
  await screen.findByRole('heading', { name: 'Resultado local 0' });
  fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
  await waitFor(() => expect(offers.search).toHaveBeenLastCalledWith(expect.objectContaining({
    city: 'todas', region: 'PR', page: 2,
  }), expect.any(AbortSignal)));
  fireEvent.change(screen.getByLabelText('Cidade atendida'), { target: { value: 'guaira-pr' } });
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(offers.search).toHaveBeenLastCalledWith(expect.objectContaining({
    city: 'guaira-pr', region: '', page: 1,
  }), expect.any(AbortSignal)));
  fireEvent.click(screen.getByRole('button', { name: 'Histórico anterior' }));
  await waitFor(() => expect(screen.getByLabelText('Cidade atendida')).toHaveDisplayValue('Todas da região'));
  expect(screen.getByLabelText('URL de teste')).toHaveTextContent('regiao=PR&pagina=2');
});

it('descarta a cidade ainda não aplicada ao voltar entre abas da mesma busca regional', async () => {
  open('/buscar?cidade=todas&regiao=PR', true);
  await screen.findByRole('option', { name: 'Guaíra/PR' });
  fireEvent.click(screen.getByRole('button', { name: 'Serviços' }));
  fireEvent.change(screen.getByLabelText('Cidade atendida'), { target: { value: 'guaira-pr' } });
  expect(screen.getByLabelText('Cidade atendida')).toHaveValue('guaira-pr');
  fireEvent.click(screen.getByRole('button', { name: 'Histórico anterior' }));
  await waitFor(() => expect(screen.getByLabelText('Cidade atendida')).toHaveDisplayValue('Todas da região'));
  expect(screen.getByLabelText('URL de teste')).toHaveTextContent('cidade=todas&regiao=PR');
});
