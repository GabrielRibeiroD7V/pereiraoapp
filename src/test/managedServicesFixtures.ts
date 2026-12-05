import type { Offer, OffersRepository } from '../offers/model';
import { priceInCents } from '../work/validation';
import { createWorkFixtures, fixtureBusinessId, fixtureImage } from './workFixtures';

export function managedServicesFixture({ legacy = true, current = true, visitor = false } = {}) {
  const fixture = createWorkFixtures(!legacy, visitor);
  const linkedPhoto = fixture.snapshot().photos[0]?.service_id;
  const service: Offer = {
    id: linkedPhoto ?? '00000000-0000-4000-8000-000000000011', source: 'offer', business_id: fixtureBusinessId,
    kind: 'service', name: 'Manutenção preventiva', description: 'Limpeza e revisão dos equipamentos.',
    area_id: 'climatizacao', activity_ids: ['ar-condicionado'], pricing_type: 'fixed',
    price_amount_cents: 14550, active: true, featured: false, image_id: 'imagem-local',
    image_path: 'imagem-local.webp', created_at: '', updated_at: '2026-12-05T00:00:00Z',
    author: 'Demonstração local', slug: 'local-only',
  };
  const product: Offer = { ...service, id: 'produto-local', kind: 'product', name: 'Filtro de reposição' };
  let rows = current ? [service, product] : [];
  const repository: OffersRepository = {
    catalog: async () => ({ areas: [{ id: 'climatizacao', name: 'Climatização' }],
      activities: [{ id: 'ar-condicionado', name: 'Ar-condicionado', kind: 'service' }],
      links: [{ area_id: 'climatizacao', activity_id: 'ar-condicionado' }] }),
    listManaged: async (business, kind) => rows.filter(row => row.kind === kind && row.business_id === business),
    list: async (business, includePrivate) => {
      const old = fixture.snapshot().services.map(row => ({
        ...service, ...row, kind: 'service' as const, source: 'legacy' as const, area_id: row.category_id,
        description: row.description ?? '', image_path: null, activity_ids: [],
      }));
      return [...rows, ...old].filter(row => row.business_id === business && (includePrivate || row.active));
    },
    save: async (business, id, input) => {
      const previous = rows.find(row => row.id === id && row.business_id === business && row.kind === input.kind);
      if (previous && previous.updated_at !== input.expectedUpdatedAt) throw { code: '40001' };
      const updated = {
        ...(previous ?? { ...service, image_id: null, image_path: null }),
        id, business_id: business, kind: input.kind, name: input.name,
        description: input.description, area_id: input.areaId, activity_ids: input.activityIds,
        pricing_type: input.pricingType, price_amount_cents: input.pricingType === 'quote' ? null : priceInCents(input.price),
        active: input.active, featured: input.featured, updated_at: (previous?.updated_at ?? '') + 'v',
      };
      rows = [...rows.filter(row => row !== previous), updated];
      return updated;
    },
    remove: async (business, id) => { rows = rows.filter(row => row.business_id !== business || row.id !== id); },
    get: async (id, source) => rows.find(row => row.id === id && row.source === source && row.active) ?? null,
    image: async () => fixtureImage,
    search: async () => [],
    postOffer: async () => null,
    linkPost: async () => {},
    upload: async () => {},
  };
  return { ...fixture, repository, service, currentRows: () => rows };
}
