import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callbackUrl } from './supabaseAuthGateway';

const app = 'https://app.pereirao.app.br';
const cases = [
  { file: 'confirmation.html', title: 'Ative sua conta no Pereirão', logo: '/images/pwa/pereirao-v2-192.png', action: 'Confirmar minha conta', type: 'signup', callback: '/auth/retorno' },
  { file: 'recovery.html', title: 'Redefina sua senha | PEREIRÃO', logo: '/images/brand/pereirao-384.png', action: 'Redefinir minha senha', type: 'recovery', callback: '/auth/retorno?flow=recovery' },
] as const;

describe('e-mails de autenticação do PEREIRÃO', () => {
  it.each(cases)('preserva a marca e o link de autenticação em $file', ({ file, title, logo, action, type, callback }) => {
    const html = readFileSync(`supabase/templates/${file}`, 'utf8');
    const email = new DOMParser().parseFromString(html, 'text/html');
    const image = email.querySelector('img');
    const anchor = email.querySelector('a');

    expect(email.documentElement.lang).toBe('pt-BR');
    expect(email.title).toBe(title);
    expect(email.querySelector('meta[name=viewport]')).not.toBeNull();
    expect(email.querySelector('table[role=presentation]')).not.toBeNull();
    expect(email.querySelector('td[bgcolor="#0053B3"] a')).toBe(anchor);
    expect(image?.getAttribute('src')).toBe(`${app}${logo}`);
    expect(image?.getAttribute('alt')).toBe('PEREIRÃO');
    expect(existsSync(`public${logo}`)).toBe(true);
    const signup = type === 'signup';
    const links = [...email.querySelectorAll('a')];
    expect(links).toHaveLength(signup ? 2 : 1);
    if (signup) {
      expect(links[1]?.textContent).toBe('Abrir link de confirmação');
      expect(links[1]?.getAttribute('href')).toBe(anchor?.getAttribute('href'));
      expect(email.body.textContent).not.toMatch(/mesmo navegador/i);
    }
    expect(anchor?.getAttribute('href')).toBe(signup
      ? '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email'
      : '{{ .ConfirmationURL }}');
    expect(anchor?.textContent).toBe(action);
    expect(html.match(/{{[^{}]+}}/g)).toEqual(signup ? ['{{ .RedirectTo }}', '{{ .TokenHash }}', '{{ .RedirectTo }}', '{{ .TokenHash }}'] : ['{{ .ConfirmationURL }}']);
    expect(email.body.textContent).not.toMatch(/Supabase|ConfirmationURL/i);
    expect(email.querySelector('script, form, iframe, link[rel=stylesheet]')).toBeNull();

    // Só renderiza um exemplo sintético, sem fazer a chamada de verificação.
    const redirect = callbackUrl(app, type === 'recovery');
    expect(redirect).toBe(`${app}${callback}`);
    const url = new URL('https://example.supabase.co/auth/v1/verify');
    url.searchParams.set('type', type);
    url.searchParams.set('redirect_to', redirect);
    const example = signup
      ? html.replaceAll('{{ .RedirectTo }}', redirect).replaceAll('{{ .TokenHash }}', 'test-hash')
      : html.replace('{{ .ConfirmationURL }}', url.href.replaceAll('&', '&amp;'));
    const rendered = new DOMParser().parseFromString(
      example,
      'text/html',
    );
    for (const link of rendered.querySelectorAll('a')) {
      expect(link.getAttribute('href')).toBe(signup ? redirect + '?token_hash=test-hash&type=email' : url.href);
    }
  });
});
