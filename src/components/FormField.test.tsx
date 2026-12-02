import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormField } from './FormField';

describe('FormField password visibility', () => {
  it('shows and hides a password without changing the input value', () => {
    render(<FormField id="password-test" name="password" label="Senha" type="password" autoComplete="current-password" required />);
    const input = screen.getByLabelText('Senha') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'segredo-de-teste' } });
    expect(input.type).toBe('password');
    const show = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(show);
    expect(input.type).toBe('text');
    expect(input.value).toBe('segredo-de-teste');
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(input.type).toBe('password');
    expect(input.value).toBe('segredo-de-teste');
  });

  it('keeps other fields unchanged', () => {
    render(<FormField id="email-test" label="E-mail" name="email" type="email" />);
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).type).toBe('email');
    expect(screen.queryByRole('button', { name: /mostrar/i })).not.toBeInTheDocument();
  });
});
