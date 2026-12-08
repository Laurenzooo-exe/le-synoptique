// Mise à jour automatique de l'app Mac : télécharge la nouvelle version depuis les Releases GitHub,
// vérifie l'archive, remplace l'app installée puis redémarre. Les projets (stockage local) sont conservés.
const { app, net, shell } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const pkg = require('../package.json');
const REPO = process.env.SYNOPTIQUE_UPDATE_REPO || (pkg.repository && String(pkg.repository.url || pkg.repository).match(/github\.com[/:]([^/]+\/[^/.]+)/)?.[1]) || '';
const API = process.env.SYNOPTIQUE_UPDATE_API || 'https://api.github.com';

/** Architecture à installer : Apple Silicon même si l'app actuelle tourne en Intel sous Rosetta. */
function targetArch() {
  if (process.arch === 'arm64' || app.runningUnderARM64Translation) return 'arm64';
  return 'x64';
}

/** Chemin du bundle .app en cours d'exécution (null en développement). */
function currentBundle() {
  const m = process.execPath.match(/^(.*?\.app)\/Contents\/MacOS\//);
  return m ? m[1] : null;
}

function cmpVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

async function latestRelease() {
  if (!REPO) throw new Error('Dépôt de mise à jour non configuré');
  const r = await net.fetch(`${API}/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Synoptique-Updater' } });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
  return r.json();
}

/** Où en est la possibilité de s'installer tout seul (sinon : téléchargement manuel). */
function canSelfInstall() {
  const bundle = currentBundle();
  if (process.platform !== 'darwin' || !bundle) return { ok: false, reason: 'dev' };
  if (bundle.startsWith('/Volumes/')) return { ok: false, reason: "L'app est lancée depuis l'image disque : copiez-la d'abord dans Applications." };
  if (bundle.includes('/AppTranslocation/')) return { ok: false, reason: "macOS a isolé l'app (quarantaine) : déplacez-la dans Applications puis relancez-la." };
  try {
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK);
  } catch {
    return { ok: false, reason: `Pas les droits d'écriture sur ${path.dirname(bundle)}.` };
  }
  return { ok: true, bundle };
}

async function check() {
  const rel = await latestRelease();
  const version = String(rel.tag_name || '').replace(/^v/i, '');
  const arch = targetArch();
  const asset = (rel.assets || []).find((a) => a.name === `Synoptique-${version}-${arch}-mac.zip`);
  return {
    current: app.getVersion(),
    version,
    newer: cmpVersions(version, app.getVersion()) > 0,
    url: rel.html_url,
    arch,
    archChange: arch !== process.arch,
    asset: asset ? { name: asset.name, size: asset.size, url: asset.browser_download_url } : null,
    selfInstall: canSelfInstall(),
  };
}

async function download(url, dest, onProgress) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'Synoptique-Updater' } });
  if (!r.ok || !r.body) throw new Error(`Téléchargement impossible (${r.status})`);
  const total = Number(r.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(dest);
  const reader = r.body.getReader();
  let done = 0;
  let last = -1;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    done += value.length;
    if (!out.write(Buffer.from(value))) await new Promise((res) => out.once('drain', res));
    const pct = total ? Math.floor((done / total) * 100) : -1;
    if (pct !== last) {
      last = pct;
      onProgress({ phase: 'download', percent: pct, received: done, total });
    }
  }
  await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
}

/** Télécharge, vérifie et installe ; l'app redémarre à la fin. */
async function install(onProgress) {
  const info = await check();
  if (!info.newer) throw new Error('Vous avez déjà la dernière version.');
  if (!info.selfInstall.ok) throw new Error(info.selfInstall.reason === 'dev' ? 'Mise à jour automatique indisponible en développement.' : info.selfInstall.reason);
  if (!info.asset) throw new Error(`Archive ${info.arch} introuvable dans la version ${info.version}.`);
  const bundle = info.selfInstall.bundle;

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'synoptique-update-'));
  const zip = path.join(work, info.asset.name);
  await download(info.asset.url, zip, onProgress);

  onProgress({ phase: 'verify' });
  const extract = path.join(work, 'app');
  fs.mkdirSync(extract);
  execFileSync('/usr/bin/ditto', ['-x', '-k', zip, extract]);
  const newApp = path.join(extract, 'Synoptique.app');
  if (!fs.existsSync(newApp)) throw new Error("L'archive ne contient pas Synoptique.app");
  const ver = execFileSync('/usr/bin/defaults', ['read', path.join(newApp, 'Contents', 'Info'), 'CFBundleShortVersionString']).toString().trim();
  if (ver !== info.version) throw new Error(`Version inattendue dans l'archive (${ver})`);
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', newApp]);
  try {
    execFileSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', newApp]);
  } catch {
    /* pas d'attribut de quarantaine */
  }

  // Remplacement une fois l'app fermée, puis relance. L'ancienne version est gardée jusqu'au succès.
  onProgress({ phase: 'install' });
  const script = path.join(work, 'install.sh');
  fs.writeFileSync(
    script,
    `#!/bin/bash
PID=${process.pid}
OLD=${JSON.stringify(bundle)}
NEW=${JSON.stringify(newApp)}
for i in $(seq 1 100); do kill -0 $PID 2>/dev/null || break; sleep 0.2; done
mv "$OLD" "$OLD.old-update" && mv "$NEW" "$OLD" && rm -rf "$OLD.old-update" || { [ -d "$OLD.old-update" ] && [ ! -d "$OLD" ] && mv "$OLD.old-update" "$OLD"; }
open "$OLD"
rm -rf ${JSON.stringify(work)}
`,
    { mode: 0o755 },
  );
  spawn('/bin/bash', [script], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}

function registerUpdater(ipcMain) {
  ipcMain.handle('update:check', async () => {
    try {
      return await check();
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });
  ipcMain.handle('update:install', async (event) => {
    try {
      return await install((p) => event.sender.send('update:progress', p));
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });
  ipcMain.handle('update:open-page', (_e, url) => {
    if (typeof url === 'string' && /^https:\/\/github\.com\//.test(url)) shell.openExternal(url);
  });
}

module.exports = { registerUpdater };
