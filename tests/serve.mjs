// Tiny static file server for the tests (no Python or extra packages needed).
// Behaves like the host for what the tests rely on: /dir/ serves index.html, /dir redirects
// to /dir/, unknown paths return 404 with the 404.html page, .ht* files are never served,
// every response carries the "Header always set" headers from .htaccess (incl. the CSP), and
// text files are brotli-compressed like on the host, so Lighthouse measures realistic sizes.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const port = Number(process.env.PORT || 8080);
// Security headers from .htaccess. Before scripts/build.mjs has run, the CSS is still a separate
// file, so the placeholder hash is dropped instead of being sent as an invalid CSP source.
const headers = {};
try {
  const ht = fs.readFileSync(path.join(root, '.htaccess'), 'utf8');
  for (const m of ht.matchAll(/^\s*Header always set (\S+) "([^"]*)"/gm)) headers[m[1]] = m[2].replace(" 'sha256-STYLE_HASH'", '');
} catch { /* no .htaccess: serve without extra headers */ }

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

const COMPRESS = new Set(['.html', '.css', '.js', '.json', '.txt', '.xml', '.svg']);

function send(req, res, status, file) {
  const ext = path.extname(file);
  const head = { 'Content-Type': types[ext] || 'application/octet-stream' };
  const stream = fs.createReadStream(file);
  stream.on('error', () => res.end());
  if (COMPRESS.has(ext) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) {
    res.writeHead(status, { ...head, 'Content-Encoding': 'br', Vary: 'Accept-Encoding' });
    stream.pipe(zlib.createBrotliCompress()).pipe(res);
  } else {
    res.writeHead(status, head);
    stream.pipe(res);
  }
}

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, path.normalize(p));
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (!file.startsWith(root) || path.basename(file).startsWith('.ht')) { res.writeHead(403); res.end(); return; }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { res.writeHead(301, { Location: `${p}/` }); res.end(); return; }
    if (err) { send(req, res, 404, path.join(root, '404.html')); return; }
    send(req, res, 200, file);
  });
}).listen(port, '127.0.0.1', () => console.log(`Serving ${root} on http://127.0.0.1:${port}`));
