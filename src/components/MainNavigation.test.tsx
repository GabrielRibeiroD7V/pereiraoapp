import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MainNavigation } from './MainNavigation';

vi.mock('../messages/MessagesProvider', () => ({ useMessageStatus: () => ({ unreadCount: 0 }) }));

const scrollTo = vi.fn();
function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}
function setup(path: string) {
  render(<MemoryRouter initialEntries={[path]}><MainNavigation /><LocationProbe /></MemoryRouter>);
}
beforeEach(() => {
  vi.stubGlobal('scrollTo', scrollTo);
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  scrollTo.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('main navigation reselection', () => {
  it.each([
    ['/', 'Início'], ['/buscar?q=eletrica', 'Buscar'], ['/mensagens', 'Conversas'],
    ['/conta/gestao', 'Gestão'], ['/conta', 'Conta'],
  ])('scrolls to top without changing location at %s', (path, label) => {
    setup(path);
    fireEvent.click(screen.getByRole('link', { name: label }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(screen.getByTestId('location').textContent).toBe(path);
  });
  it('respects reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    setup('/');
    fireEvent.click(screen.getByRole('link', { name: 'Início' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });
  it('navigates normally to another tab', () => {
    setup('/');
    fireEvent.click(screen.getByRole('link', { name: 'Buscar' }));
    expect(screen.getByTestId('location').textContent).toBe('/buscar');
    expect(scrollTo).not.toHaveBeenCalled();
  });
  it('returns from a nested conversation to the inbox', () => {
    setup('/mensagens/example');
    fireEvent.click(screen.getByRole('link', { name: 'Conversas' }));
    expect(screen.getByTestId('location').textContent).toBe('/mensagens');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
