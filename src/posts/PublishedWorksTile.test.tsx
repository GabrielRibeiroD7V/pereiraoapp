import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { WorkCard } from './PublishedWorks';
import type { PublishedWork } from './types';

vi.mock('../marketplace/PublicImage', () => ({
  PublicImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

const post: PublishedWork = {
  id: '00000000-0000-4000-8000-00000000a101',
  businessId: '00000000-0000-4000-8000-00000000b101',
  title: 'Corte Degradê',
  description: 'Degradê executado com acabamento preciso.\nAtendimento agendado.',
  publishedAt: '2026-12-03T15:00:00Z',
  images: [{ id: 'photo-1', path: 'portfolio/sample.webp', caption: 'Resultado do corte' }],
  business: {
    id: '00000000-0000-4000-8000-00000000b101',
    slug: 'profissional-exemplo',
    name: 'Profissional exemplo',
    category: 'Barbeiro',
    city: 'Mundo Novo',
    avatarPath: null,
    profilePublic: true,
  },
};

function show(work: PublishedWork) {
  return render(<MemoryRouter><WorkCard post={work} coversOnly /></MemoryRouter>);
}

it('shows real title and multiline caption on the profile tile below the media', () => {
  const { container } = show(post);
  const tile = container.querySelector('.published-work-tile')!;
  expect(within(tile as HTMLElement).getByRole('heading', { name: 'Corte Degradê' })).toBeVisible();
  expect(within(tile as HTMLElement).getByText(/Degradê executado com acabamento preciso/)).toHaveTextContent('Atendimento agendado.');
  expect(within(tile as HTMLElement).getByRole('link', { name: 'Corte Degradê' }))
    .toHaveAttribute('href', `/trabalhos/${post.id}`);
  expect(within(tile as HTMLElement).getByRole('img', { name: 'Resultado do corte' })).toBeVisible();
  expect(within(tile as HTMLElement).getByRole('link', { name: 'Conversar' }))
    .toHaveAttribute('href', `/mensagens/iniciar/${post.businessId}`);
});

it('does not invent a caption or remove the original work title when description is empty', () => {
  const { container } = show({ ...post, title: 'Serviço finalizado', description: '  ' });
  const tile = container.querySelector('.published-work-tile')!;
  expect(within(tile as HTMLElement).getByRole('heading', { name: 'Serviço finalizado' })).toBeVisible();
  expect(tile.querySelector('.published-work-tile__caption')).toBeNull();
  expect(screen.queryByText('Esta publicação não tem legenda.')).not.toBeInTheDocument();
});
