import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

// Serve only the assets used by the demo. Keep the checkout and .git private.
const assets = new Map([
  ['/', 'text/html'],
  ['/app.mjs', 'text/javascript'],
  ['/solver.mjs', 'text/javascript'],
  ['/possession.mjs', 'text/javascript'],
  ['/style.css', 'text/css'],
  ['/court.svg', 'image/svg+xml'],
  ['/mark.svg', 'image/svg+xml'],
]);

const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (!assets.has(path) || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const file = path === '/' ? '/index.html' : path;
    const body = await readFile(new URL('./public' + file, import.meta.url));
    res.writeHead(200, {
      'Content-Type': assets.get(path) + '; charset=utf-8',
      'Cache-Control': 'no-store',
    }).end(body);
  } catch {
    res.writeHead(500).end('Could not load asset');
  }
});

server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
  console.log('Next Read is running at http://127.0.0.1:' + server.address().port);
});
