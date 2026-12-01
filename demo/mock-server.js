import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0] ?? '/';

  if (req.method === 'POST' && urlPath === '/v1/chat') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      console.log(`\n[Mock AI Server] POST /v1/chat received:\n${raw}`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, received: raw }));
    });
    return;
  }

  const rel = urlPath === '/' ? 'kyc.html' : urlPath.replace(/^\/+/, '');
  const full = resolve(__dirname, rel);
  if (!full.startsWith(__dirname) || !existsSync(full)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const mime = MIME[extname(full)] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  res.end(readFileSync(full));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`PrivacyShield Demo KYC Server running at http://localhost:${PORT}`);
});
