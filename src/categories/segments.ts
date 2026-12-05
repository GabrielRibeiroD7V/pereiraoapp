const segments = [
  { name: 'Casa, obras e manutenção', ids: ['climatizacao', 'pintura', 'construcao', 'eletrica', 'marcenaria', 'limpeza', 'hidraulica', 'energia-solar', 'seguranca-eletronica', 'jardinagem-paisagismo', 'serralheria-metalurgica', 'conserto-eletrodomesticos', 'piscinas'] },
  { name: 'Automotivo e transporte', ids: ['mecanica-automotivo', 'funilaria-pintura-automotiva', 'fretes-mudancas'] },
  { name: 'Comércio e materiais', ids: ['materiais-ferramentas'] },
  { name: 'Tecnologia e comunicação', ids: ['tecnologia', 'comunicacao-visual', 'digitalizacao'] },
  { name: 'Beleza, saúde e esporte', ids: ['beleza-estetica', 'personal-trainer', 'treinador-beach-tennis'] },
  { name: 'Eventos e alimentação', ids: ['eventos-decoracao', 'comida-encomenda'] },
  { name: 'Outros serviços', ids: ['servicos-juridicos', 'pets', 'costura-ajustes'] },
];
const segmentById = new Map(segments.flatMap(({ name, ids }) => ids.map(id => [id, name] as const)));
const compareNames = new Intl.Collator('pt-BR', { sensitivity: 'base' });

export function categorySegments<T extends { id: string; name: string }>(catalog: readonly T[] = []) {
  const grouped = new Map(segments.map(({ name }) => [name, [] as T[]]));
  for (const category of catalog) {
    grouped.get(segmentById.get(category.id) ?? 'Outros serviços')!.push(category);
  }
  return [...grouped].flatMap(([name, items]) => items.length
    ? [{ name, items: items.sort((a, b) => compareNames.compare(a.name, b.name)) }]
    : []);
}

export function matchingCategories<T extends { id: string; name: string }>(items: readonly T[] = [], query: string) {
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const terms = normalize(query);
  if (terms.join('').length < 3) return [];
  return items.filter(item => {
    const words = normalize(item.name);
    return terms.every(term => words.some(word => word.startsWith(term)));
  });
}
