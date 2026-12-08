// Passerelle locale Claude ⇄ Synoptique.
// Écoute uniquement sur 127.0.0.1, exige le jeton écrit dans bridge.json (lisible par l'utilisateur seul)
// et refuse toute requête venant d'une page web (en-tête Origin) : seul le plugin Claude local peut s'en servir.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PREFERRED_PORT = 47321;
const MAX_BODY = 4 * 1024 * 1024;

function startBridge({ app, getWindow, ipcMain }) {
  const token = crypto.randomBytes(24).toString('hex');
  const file = path.join(app.getPath('userData'), 'bridge.json');
  const pending = new Map();
  let seq = 0;

  ipcMain.on('bridge:res', (_e, msg) => {
    const p = pending.get(msg?.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
  });

  const call = (method, params) =>
    new Promise((resolve, reject) => {
      const win = getWindow();
      if (!win || win.isDestroyed()) return reject(new Error('Fenêtre Synoptique indisponible'));
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Synoptique ne répond pas (délai dépassé)'));
      }, 20000);
      pending.set(id, { resolve, reject, timer });
      win.webContents.send('bridge:req', { id, method, params });
    });

  const send = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    const port = server.address().port;
    const hostOk = req.headers.host === `127.0.0.1:${port}` || req.headers.host === `localhost:${port}`;
    const auth = req.headers.authorization || '';
    const given = Buffer.from(auth.replace(/^Bearer /, ''));
    const tokenOk = given.length === token.length && crypto.timingSafeEqual(given, Buffer.from(token));
    if (req.headers.origin || !hostOk) return send(res, 403, { error: 'Accès refusé' });
    if (!tokenOk) return send(res, 401, { error: 'Jeton invalide' });
    if (req.method !== 'POST' || req.url !== '/rpc') return send(res, 404, { error: 'Introuvable' });
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) req.destroy();
      else chunks.push(c);
    });
    req.on('end', async () => {
      try {
        const { method, params } = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (typeof method !== 'string') return send(res, 400, { error: 'Méthode manquante' });
        const win = getWindow();
        if (method === 'focus' && win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
        send(res, 200, { result: await call(method, params ?? {}) });
      } catch (e) {
        send(res, 500, { error: String(e && e.message ? e.message : e) });
      }
    });
  });

  const writeFile = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ port: server.address().port, token, pid: process.pid, version: app.getVersion() }), { mode: 0o600 });
  };
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') server.listen(0, '127.0.0.1', writeFile);
    else console.error('[bridge]', e);
  });
  server.listen(PREFERRED_PORT, '127.0.0.1', writeFile);

  app.on('will-quit', () => {
    try {
      const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (cur.token === token) fs.unlinkSync(file);
    } catch {
      /* déjà supprimé */
    }
    server.close();
  });
}

module.exports = { startBridge };
