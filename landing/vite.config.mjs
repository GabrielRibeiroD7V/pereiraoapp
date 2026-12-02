import { defineConfig } from 'vite';

const appOrigin = 'https://app.pereirao.app.br';
const landingOrigin = 'https://pereirao.app.br';

export default defineConfig({
  plugins: [{
    name: 'pereirao-public-origins',
    transformIndexHtml(html) {
      return html
        .replaceAll('{{PEREIRAO_APP_ORIGIN}}', appOrigin)
        .replaceAll('{{PEREIRAO_LANDING_ORIGIN}}', landingOrigin);
    },
  }],
});
