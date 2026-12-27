// Local web server for Spellbound Dash. No dependencies: `node server.js [--open]`.
//
// It listens on this computer only (127.0.0.1), and its Content-Security-Policy
// lets the page talk to nothing except itself and api.elevenlabs.io. That also
// stops MediaPipe's built-in usage logging from leaving the laptop.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 4280;
const URL_ = `http://localhost:${PORT}/`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
};

const indexHtml = await readFile(join(ROOT, 'index.html'), 'utf8');
const importMap = /<script type="importmap">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1] ?? '';
const importMapHash = createHash('sha256').update(importMap).digest('base64');

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' 'sha256-${importMapHash}'`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' https://api.elevenlabs.io",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join('; ');

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    let path = decodeURIComponent(new URL(req.url, URL_).pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    const hidden = path.split('/').some((part) => part.startsWith('.'));
    if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) || hidden) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Content-Length': body.length,
      'Content-Security-Policy': CSP,
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': path.startsWith('/vendor/') ? 'max-age=86400' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    // Optional: only a family that recorded lines with a name has this file.
    if (req.url === '/assets/audio/nama/names.json') {
      res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-cache' }).end('{}');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

function openChrome() {
  const chromeArgs = [`--app=${URL_}`, '--start-fullscreen'];
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', ['-na', 'Google Chrome', '--args', ...chromeArgs]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', 'chrome', ...chromeArgs]]
    : ['google-chrome', chromeArgs];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`Could not start Chrome. Open ${URL_} in it yourself.`));
  child.unref();
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use, so Spellbound Dash may already be running at ${URL_}`);
    console.log(`If that is another program, start with a different port: PORT=4281 npm start`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Spellbound Dash is ready at ${URL_}`);
  console.log('  Leave this window open while you play. Press Control+C to stop.\n');
  if (process.argv.includes('--open')) openChrome();
});
