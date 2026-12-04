import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callbackUrl } from './supabaseAuthGateway';

const app = 'https://app.pereirao.app.br';
const officialLogo = '/images/brand/pereirao-384.png';
const cases = [
  { file: 'confirmation.html', title: 'Confirme sua conta | PEREIRÃO', action: 'Confirmar minha conta', type: 'signup', callback: '/auth/retorno' },
  { file: 'recovery.html', title: 'Redefina sua senha | PEREIRÃO', action: 'Redefinir minha senha', type: 'recovery', callback: '/auth/retorno?flow=recovery' },
] as const;

describe('e-mails de autenticação do PEREIRÃO', () => {
  it.each(cases)('preserva a marca e o link de autenticação em $file', ({ file, title, action, type, callback }) => {
    const html = readFileSync(`supabase/templates/${file}`, 'utf8');
    const email = new DOMParser().parseFromString(html, 'text/html');
    const image = email.querySelector('img');
    const anchor = email.querySelector('a');

    expect(email.documentElement.lang).toBe('pt-BR');
    expect(email.title).toBe(title);
    expect(email.querySelector('meta[name=viewport]')).not.toBeNull();
    expect(email.querySelector('table[role=presentation]')).not.toBeNull();
    expect(email.querySelector('td[bgcolor="#0053B3"] a')).toBe(anchor);
    expect(image?.getAttribute('src')).toBe(`${app}${officialLogo}`);
    expect(image?.getAttribute('alt')).toBe('PEREIRÃO');
    expect(existsSync(`public${officialLogo}`)).toBe(true);
    expect(email.querySelectorAll('a')).toHaveLength(1);
    const signup = type === 'signup';
    expect(anchor?.getAttribute('href')).toBe(signup
      ? '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email'
      : '{{ .ConfirmationURL }}');
    expect(anchor?.textContent).toBe(action);
    expect(html.match(/{{[^{}]+}}/g)).toEqual(signup ? ['{{ .RedirectTo }}', '{{ .TokenHash }}'] : ['{{ .ConfirmationURL }}']);
    expect(email.body.textContent).not.toMatch(/Supabase|ConfirmationURL/i);
    expect(email.querySelector('script, form, iframe, link[rel=stylesheet]')).toBeNull();

    // Só renderiza um exemplo sintético, sem fazer a chamada de verificação.
    const redirect = callbackUrl(app, type === 'recovery');
    expect(redirect).toBe(`${app}${callback}`);
    const url = new URL('https://example.supabase.co/auth/v1/verify');
    url.searchParams.set('type', type);
    url.searchParams.set('redirect_to', redirect);
    const example = signup
      ? html.replace('{{ .RedirectTo }}', redirect).replace('{{ .TokenHash }}', 'test-hash')
      : html.replace('{{ .ConfirmationURL }}', url.href.replaceAll('&', '&amp;'));
    const rendered = new DOMParser().parseFromString(
      example,
      'text/html',
    );
    expect(rendered.querySelector('a')?.getAttribute('href')).toBe(signup ? redirect + '?token_hash=test-hash&type=email' : url.href);
  });
});
