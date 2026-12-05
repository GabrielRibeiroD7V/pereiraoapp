import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Database } from '../lib/database.types';
import { createOffersRepository } from './repository';

const filters = {
  query: 'elétrica', city: 'todas', area: 'eletrica', kind: 'provider', page: 2, providerType: 'empresa',
} as const;

function connection(discoveryStatus = 200) {
  const requests: { path: string; params: URLSearchParams; method?: string }[] = [];
  const client = createClient<Database>('https://unit.supabase.co', 'sb_publishable_local', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        requests.push({ path: url.pathname, params: url.searchParams, method: init?.method });
        const status = url.pathname.endsWith('/search_discovery') ? discoveryStatus : 200;
        const response = status === 404 ? { code: 'PGRST202' } : [];
        return new Response(JSON.stringify(response), { status, headers: { 'Content-Type': 'application/json' } });
      },
    },
  });
  return { repository: createOffersRepository(client), requests };
}

describe('consulta pública de descoberta', () => {
  it('envia região, categoria, tipo e página juntas em uma leitura', async () => {
    const { repository, requests } = connection();
    await expect(repository.search({ ...filters, region: 'PR' })).resolves.toEqual([]);
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request).toMatchObject({ path: '/rest/v1/rpc/search_discovery', method: 'GET' });
    expect(Object.fromEntries(request!.params)).toEqual({
      p_query: 'elétrica', p_city: 'todas', p_region: 'PR', p_area: 'eletrica', p_kind: 'provider',
      p_page: '2', p_provider_type: 'empresa',
    });
  });

  it('usa a consulta anterior durante a transição somente sem região', async () => {
    const { repository, requests } = connection(404);
    await expect(repository.search({ ...filters, city: 'guaira-pr' })).resolves.toEqual([]);
    await expect(repository.search({ ...filters, region: 'PR' })).rejects.toMatchObject({ code: 'PGRST202' });
    expect(requests.map(request => request.path.split('/').at(-1))).toEqual(['search_discovery', 'search_unified', 'search_discovery']);
    expect(requests[1]?.params.get('p_city')).toBe('guaira-pr');
  });
});

it('lê somente o tipo e negócio escolhidos com a foto pronta e sem o limite da vitrine mista', async () => {
  const requests: URL[] = [];
  const image = { storage_path: 'local.webp', media_state: 'ready' };
  const rows = [
    { id: 'ready', business_id: 'negocio', kind: 'service', photo: image, business: { name: 'Local', slug: 'local' } },
    { id: 'pending', business_id: 'negocio', kind: 'service', photo: { ...image, media_state: 'pending' }, business: null },
  ];
  const client = createClient<Database>('https://unit.supabase.co', 'sb_publishable_local', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      requests.push(new URL(String(input)));
      return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } });
    } },
  });
  const repository = createOffersRepository(client);
  const items = await repository.listManaged!('negocio', 'service');
  expect(items.map(item => [item.source, item.image_path])).toEqual([['offer', 'local.webp'], ['offer', null]]);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.pathname).toBe('/rest/v1/business_offers');
  expect(Object.fromEntries(requests[0]!.searchParams)).toMatchObject({
    business_id: 'eq.negocio', kind: 'eq.service', deleted_at: 'is.null', limit: '100',
  });
});
