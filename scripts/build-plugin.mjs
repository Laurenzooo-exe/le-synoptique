// Construit le serveur MCP du plugin Claude (un seul fichier, sans dépendances)
// puis l'extension pour l'app Claude (.mcpb).
import { build } from 'esbuild';
import { readFileSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const targets = ['plugins/synoptique/server/synoptique-mcp.mjs', 'plugins/synoptique-desktop/server/index.mjs'];

await build({
  entryPoints: ['mcp/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: targets[0],
  define: { __PLUGIN_VERSION__: JSON.stringify(pkg.version) },
  banner: { js: '// Serveur MCP Synoptique — généré par scripts/build-plugin.mjs, ne pas modifier.\nimport { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  legalComments: 'none',
  logLevel: 'warning',
});
mkdirSync('plugins/synoptique-desktop/server', { recursive: true });
copyFileSync(targets[0], targets[1]);
execFileSync('sips', ['-z', '512', '512', 'build/icon.png', '--out', 'plugins/synoptique-desktop/icon.png'], { stdio: 'ignore' });

// versions alignées sur l'app
for (const f of ['plugins/synoptique/.claude-plugin/plugin.json', 'plugins/synoptique-desktop/manifest.json']) {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  j.version = pkg.version;
  writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}

mkdirSync('release', { recursive: true });
execFileSync('npx', ['mcpb', 'pack', 'plugins/synoptique-desktop', `release/Synoptique-Claude-${pkg.version}.mcpb`], { stdio: 'inherit' });
