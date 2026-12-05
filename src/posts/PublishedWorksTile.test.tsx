import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { WorkCard } from './PublishedWorks';
import { publicProviderFixture } from '../test/marketplaceFixtures';
import type { PublicProvider } from '../marketplace/types';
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

function show(work: PublishedWork, provider?: PublicProvider, coversOnly = true) {
  return render(<MemoryRouter><WorkCard post={work} coversOnly={coversOnly} provider={provider}/></MemoryRouter>);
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
  expect(tile.querySelector('.work-caption')).toBeNull();
  expect(screen.queryByText('Esta publicação não tem legenda.')).not.toBeInTheDocument();
});

it('keeps the media, caption and contact in reading order and preserves valid destinations', () => {
  const provider = { ...publicProviderFixture, id: post.businessId };
  const { container } = show(post, provider);
  const tile = container.querySelector('.published-work-tile') as HTMLElement;
  const content = within(tile);
  const media = content.getByRole('img');
  const title = content.getByRole('heading');
  const caption = content.getByText(/Degradê executado/);
  const whatsapp = content.getByRole('link', { name: /WhatsApp/ });
  const instagram = content.getByRole('link', { name: /Instagram/ });
  expect(media.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(title.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(caption.compareDocumentPosition(whatsapp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(whatsapp).toHaveAttribute('href', expect.stringContaining('https://wa.me/5567999991234'));
  expect(instagram).toHaveAttribute('href', 'https://www.instagram.com/perfil.simulado/');
  expect(instagram).toHaveAttribute('rel', 'noopener noreferrer');
});

it('does not expose an external contact for another business, an invalid contact, or a non-public profile', () => {
  const { rerender } = show(post, publicProviderFixture);
  expect(screen.queryByRole('link', { name: /WhatsApp|Instagram/ })).not.toBeInTheDocument();
  rerender(<MemoryRouter><WorkCard post={post} provider={{ ...publicProviderFixture, id: post.businessId,
    whatsapp: 'invalid', instagram: 'https://example.invalid/conta' }}/></MemoryRouter>);
  expect(screen.queryByRole('link', { name: /WhatsApp|Instagram/ })).not.toBeInTheDocument();
  rerender(<MemoryRouter><WorkCard post={{ ...post, business: { ...post.business, profilePublic: false } }}
    provider={{ ...publicProviderFixture, id: post.businessId }}/></MemoryRouter>);
  expect(screen.queryByRole('link', { name: /WhatsApp|Instagram|Ver perfil|Conferir serviços/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Conversar' })).toHaveAttribute('href', `/mensagens/projeto/${post.id}`);
});

it('expands a visually clipped multiline caption without changing the original text or creating new links', () => {
  const height = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(180);
  const available = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(60);
  try {
    const text = 'Primeira linha.\n' + 'palavramuitolonga'.repeat(25) + '\nhttps://example.invalid';
    show({ ...post, description: text }, undefined, false);
    const control = screen.getByRole('button', { name: 'Expandir legenda de Corte Degradê' });
    const caption = document.getElementById(control.getAttribute('aria-controls')!);
    expect(control).toHaveAttribute('aria-expanded', 'false');
    expect(caption).toHaveClass('work-caption__excerpt');
    fireEvent.click(control);
    expect(control).toHaveAttribute('aria-expanded', 'true');
    expect(caption).not.toHaveClass('work-caption__excerpt');
    expect(caption?.textContent).toBe(text);
    expect(caption?.querySelector('a')).toBeNull();
    fireEvent.click(control);
    expect(caption).toHaveClass('work-caption__excerpt');
  } finally {
    height.mockRestore();
    available.mockRestore();
  }
});

it('keeps a work without media accessible without inventing title or caption', () => {
  show({ ...post, images: [], title: '', description: '' });
  expect(screen.getByRole('link', { name: 'Abrir trabalho' })).toHaveAttribute('href', `/trabalhos/${post.id}`);
  expect(screen.getByText('Sem foto')).toBeVisible();
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /legenda/ })).not.toBeInTheDocument();
});
