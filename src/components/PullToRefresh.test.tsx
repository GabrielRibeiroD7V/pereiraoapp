import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PullToRefresh } from './PullToRefresh';

it('revalida a tela após soltar um gesto vertical; ignora gestos laterais', () => {
  const refresh = vi.fn();
  window.addEventListener('pereirao:refresh', refresh);
  try {
    render(<><PullToRefresh/><div data-testid="surface">Conteúdo</div></>);
    const surface = screen.getByTestId('surface');
    fireEvent.touchStart(surface, { touches: [{ clientX: 10, clientY: 10 }] });
    fireEvent.touchMove(surface, { touches: [{ clientX: 160, clientY: 30 }] });
    fireEvent.touchEnd(surface);
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.touchStart(surface, { touches: [{ clientX: 10, clientY: 10 }] });
    fireEvent.touchMove(surface, { touches: [{ clientX: 13, clientY: 138 }] });
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.touchEnd(surface);
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('Atualizando conteúdo');
  } finally {
    window.removeEventListener('pereirao:refresh', refresh);
  }
});
