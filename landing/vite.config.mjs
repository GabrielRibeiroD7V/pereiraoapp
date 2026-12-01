import { defineConfig, loadEnv } from 'vite';

const appOrigins = {
  vercel: 'https://pereirao.vercel.app',
  custom: 'https://app.pereirao.app.br',
};

const landingOrigins = {
  vercel: 'https://pereirao-landing.vercel.app',
  custom: 'https://pereirao.app.br',
};

function resolveOrigin(env, key, origins) {
  const selection = env[key] ?? 'vercel';
  if (!Object.hasOwn(origins, selection)) {
    throw new Error(`${key} deve ser vercel ou custom.`);
  }
  return origins[selection];
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PEREIRAO_');
  const appOrigin = resolveOrigin(env, 'PEREIRAO_APP_DOMAIN', appOrigins);
  const landingOrigin = resolveOrigin(env, 'PEREIRAO_LANDING_DOMAIN', landingOrigins);

  return {
    plugins: [{
      name: 'pereirao-public-origins',
      transformIndexHtml(html) {
        return html
          .replaceAll('{{PEREIRAO_APP_ORIGIN}}', appOrigin)
          .replaceAll('{{PEREIRAO_LANDING_ORIGIN}}', landingOrigin);
      },
    }],
  };
});
