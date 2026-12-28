import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// Serve only the assets used by the demo. Keep the checkout and .git private.
export const assets = new Map([
  ['/', 'text/html'],
  ['/app.mjs', 'text/javascript'],
  ['/navigation.mjs', 'text/javascript'],
  ['/assets.mjs', 'text/javascript'],
  ['/practice.mjs', 'text/javascript'],
  ['/pickup.mjs', 'text/javascript'],
  ['/room-game.mjs', 'text/javascript'],
  ['/room-link.mjs', 'text/javascript'],
  ['/room-ui.mjs', 'text/javascript'],
  ['/room.css', 'text/css'],
  ['/pickup-ai.mjs', 'text/javascript'],
  ['/pickup-ui.mjs', 'text/javascript'],
  ['/pickup.css', 'text/css'],
  ['/lineup.mjs', 'text/javascript'],
  ['/lineup.css', 'text/css'],
  ['/moves.mjs', 'text/javascript'],
  ['/move-guide.mjs', 'text/javascript'],
  ['/moves.css', 'text/css'],
  ['/map.mjs', 'text/javascript'],
  ['/sunset.jpg', 'image/jpeg'],
  ['/viewer.mjs', 'text/javascript'],
  ['/renderer.mjs', 'text/javascript'],
  ['/game.mjs', 'text/javascript'],
  ['/ball.mjs', 'text/javascript'],
  ['/dunk.mjs', 'text/javascript'],
  ['/contact.mjs', 'text/javascript'],
  ['/defense.mjs', 'text/javascript'],
  ['/offense.mjs', 'text/javascript'],
  ['/replay.mjs', 'text/javascript'],
  ['/roster.mjs', 'text/javascript'],
  ['/play.mjs', 'text/javascript'],
  ['/play.css', 'text/css'],
  ['/audio.mjs', 'text/javascript'],
  ['/animation.mjs', 'text/javascript'],
  ['/motion.mjs', 'text/javascript'],
  ['/camera.mjs', 'text/javascript'],
  ['/heads.jpg', 'image/jpeg'],
  ['/lettering.png', 'image/png'],
  ['/rig.json', 'application/json'],
  ['/viewer.css', 'text/css'],
  ['/sunset.bin.gz', 'application/octet-stream'],
  ['/solver.mjs', 'text/javascript'],
  ['/possession.mjs', 'text/javascript'],
  ['/style.css', 'text/css'],
  ['/court.svg', 'image/svg+xml'],
  ['/mark.svg', 'image/svg+xml'],
]);

export const serve = () => createServer(async (req, res) => {
  const request = req.url.split('?')[0];
  const path = request==='/index.html' ? '/' : request;
  if (!assets.has(path) || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const file = path === '/' ? '/index.html' : path;
    const body = await readFile(new URL('./public' + file, import.meta.url));
    const mesh = path === '/sunset.bin.gz';
    res.writeHead(200, {
      'Content-Type': assets.get(path) + (mesh || path.endsWith('.jpg') || path.endsWith('.png') ? '' : '; charset=utf-8'),
      ...(mesh && { 'Content-Encoding': 'gzip' }),
      'Cache-Control': 'no-store',
    }).end(body);
  } catch {
    res.writeHead(500).end('Could not load asset');
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = serve();
  server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
    console.log('Next Read is running at http://127.0.0.1:' + server.address().port);
  });
}
