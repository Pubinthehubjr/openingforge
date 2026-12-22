// Serves an app book to phones on the same Wi-Fi during development, so the app's download can be
// tried before the book is published. Start the dev server with EXPO_PUBLIC_BOOK_FROM_DEV_SERVER=1 and
// the app downloads from the computer running it, at port 8090 (src/book/source.ts), instead of from
// the published release. Only book.json and the file it names are served; nothing else can be reached.
//
//   node scripts/book/serve.mjs --dir <folder with book.json and book.ofb> [--port 8090]
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const DIR = arg('dir', '.');
const PORT = Number(arg('port', 8090));
const manifest = JSON.parse(readFileSync(join(DIR, 'book.json'), 'utf8'));
const files = { '/book.json': 'application/json', [`/${manifest.file}`]: 'application/octet-stream' };

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  const kind = files[path];
  console.log(`${new Date().toISOString().slice(11, 19)} ${req.socket.remoteAddress} ${req.method} ${path}${req.headers.range ? ` ${req.headers.range}` : ''}`);
  if (!kind || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404).end(); return; }
  const file = join(DIR, path.slice(1)), size = statSync(file).size;
  let start = 0, end = size - 1;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m) {
    start = m[1] ? Number(m[1]) : size - Number(m[2]);
    end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (!(start >= 0 && start <= end)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
  }
  res.writeHead(m ? 206 : 200, {
    'Content-Type': kind, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
    ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file, { start, end }).pipe(res);
}).listen(PORT, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
  console.log(`Serving ${manifest.file} (${(manifest.bytes / 1e6).toFixed(0)} MB) on port ${PORT}: ${ips.map((ip) => `http://${ip}:${PORT}/`).join(', ') || `http://localhost:${PORT}/`}`);
});
