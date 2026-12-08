import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string; repository?: { url?: string } };

// Identifiant unique de build : sert à détecter qu'une nouvelle version web est en ligne.
const BUILD_ID = process.env.GITHUB_SHA?.slice(0, 7) ?? new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const BUILD_DATE = new Date().toISOString();
// Dépôt GitHub « propriétaire/nom » interrogé par l'app de bureau pour trouver les nouvelles versions.
const UPDATE_REPO = process.env.UPDATE_REPO ?? process.env.GITHUB_REPOSITORY ?? pkg.repository?.url?.match(/github\.com[/:]([^/]+\/[^/.]+)/)?.[1] ?? '';

function versionFile(): Plugin {
  return {
    name: 'synoptique-version',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID, version: pkg.version, date: BUILD_DATE }) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    // App de bureau : chemins relatifs (file://). Web : BASE_PATH fourni par le workflow GitHub Pages.
    base: desktop ? './' : (process.env.BASE_PATH ?? '/'),
    plugins: [react(), versionFile()],
    define: {
      __BUILD_ID__: JSON.stringify(BUILD_ID),
      __BUILD_DATE__: JSON.stringify(BUILD_DATE),
      __APP_VERSION__: JSON.stringify(pkg.version),
      __DESKTOP__: JSON.stringify(desktop),
      __UPDATE_REPO__: JSON.stringify(UPDATE_REPO),
    },
    build: { chunkSizeWarningLimit: 2000 },
  };
});
