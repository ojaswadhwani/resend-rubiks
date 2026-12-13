import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const threeRoot = resolve(root, 'node_modules/three') + sep;
const files = new Set(['index.html', 'main.js', 'cube.js', 'materials.js', 'style.css']);
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
};

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const name = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    const path = resolve(root, name);
    const type = types[path.split('.').at(-1)];

    if (!type || (!files.has(name) && !path.startsWith(threeRoot))) {
      response.writeHead(404).end();
      return;
    }

    const info = await stat(path);
    if (!info.isFile()) {
      response.writeHead(404).end();
      return;
    }

    response.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
    if (request.method === 'HEAD') {
      response.end();
    } else {
      createReadStream(path).on('error', () => response.destroy()).pipe(response);
    }
  } catch {
    response.writeHead(404).end();
  }
});

const port = Number(process.env.PORT ?? 5173);
server.listen(port, '127.0.0.1', () => {
  console.log(`Obsidian Cube is running at http://127.0.0.1:${server.address().port}`);
});
