import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { strFromU8, unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { noBrowser } from '../testing/chromium.js';
import { withExif } from '../testing/exif.js';
import { BMP, drawPictures, padded } from '../testing/pictures.js';

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ chromePath: chromium.executablePath() }),
}));

const { exportPage } = await import('./export.js');

const TIMEOUT_MS = 60_000;

/** EMU, the unit of a DOCX, in a CSS pixel. */
const EMU = 9525;

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><rect width="30" height="20" fill="red"/></svg>';

/** Files by address, with the type they are sent as. */
const files = new Map<string, { type: string; bytes: Buffer }>();
let body = '';
let origin = '';
let server: Server;
/** Every path asked for. */
let requests: string[] = [];

beforeAll(async () => {
  if (noBrowser) return;
  const { png, jpeg, webp } = await drawPictures();
  const add = (path: string, type: string, bytes: Buffer) =>
    files.set(path, { type, bytes });
  add('/api/raw/r/a.png', 'image/png', png);
  add('/api/raw/r/a.jpg', 'image/jpeg', jpeg);
  add('/api/raw/r/turned.jpg', 'image/jpeg', withExif(jpeg, 6));
  add('/api/raw/r/a.webp', 'image/webp', webp);
  add('/api/raw/r/a.svg', 'image/svg+xml; charset=utf-8', Buffer.from(SVG));
  add(
    '/api/raw/r/bare.svg',
    'image/svg+xml',
    Buffer.from(SVG.replace(' width="30" height="20"', '')),
  );
  add(
    '/api/raw/r/huge.svg',
    'image/svg+xml',
    Buffer.from(
      SVG.replace('width="30" height="20"', 'width="6000" height="4000"'),
    ),
  );
  // More than Chrome takes in one message, together.
  for (let i = 0; i < 10; i++)
    add(
      `/api/raw/r/large${String(i)}.png`,
      'image/png',
      padded(png, 11_000_000 + i),
    );
  add('/api/raw/r/a.bmp', 'application/octet-stream', BMP);
  add('/api/raw/r/broken.png', 'image/png', Buffer.from('no picture'));
  add('/api/raw/no/a.png', 'image/png', png);

  server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', origin);
    requests.push(pathname);
    if (pathname === '/api/raw/r/moved.png') {
      res.writeHead(302, { location: '/api/raw/r/a.png' }).end();
      return;
    }
    const file = files.get(pathname);
    if (file) {
      res.setHeader('content-type', file.type);
      res.end(file.bytes);
      return;
    }
    if (pathname !== '/browse/r/a.md') {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(
      `<!doctype html><html data-render-state="ready"><body><article class="prose">${body}</article></body></html>`,
    );
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}, TIMEOUT_MS);

afterAll(() => {
  if (!noBrowser) server.close();
});

/** Export a page and read the DOCX back. */
async function exported(html: string) {
  body = html;
  requests = [];
  const docx = unzipSync(
    await exportPage({
      url: `${origin}/browse/r/a.md`,
      fileName: 'a.md',
      format: 'docx',
      authKey: 'secret-key',
      mayRead: (urlPath) => !urlPath.startsWith('/no/'),
    }),
  );
  const parts = Object.entries(docx);
  const xml = strFromU8(docx['word/document.xml']);
  return {
    xml,
    /** The document's pictures. */
    pictures: parts
      .filter(([name]) => /^word\/media\/./.test(name))
      .map(([, bytes]) => Buffer.from(bytes)),
    /** Width and height of each picture, in pixels. */
    sizes: [...xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)].map((m) => [
      Number(m[1]) / EMU,
      Number(m[2]) / EMU,
    ]),
    /** The text of each paragraph that has any. */
    paragraphs: [...xml.matchAll(/<w:p>.*?<\/w:p>/gs)]
      .map(([p]) =>
        [...p.matchAll(/<w:t [^>/]*>([^<]*)/g)].map((m) => m[1]).join(''),
      )
      .filter((text) => text.trim() !== ''),
    /** Everything in the file, as text. */
    all: parts.map(([, bytes]) => Buffer.from(bytes).toString('latin1')),
  };
}

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)('The pictures of a DOCX, in Chrome', () => {
  it(
    'leaves out what the caller may not read and what is no picture, and never holds the key',
    {
      meta: {
        harm: 'access',
        catches:
          "A Word file holds pictures that the person may not see, or the server's key.",
      },
      timeout: TIMEOUT_MS,
    },
    async () => {
      const { pictures, paragraphs, all } = await exported(
        '<p>a <img src="/api/raw/no/a.png" alt="secret plan"> b</p><p><img src="/api/raw/r/broken.png" alt="broken"></p><p><img src="/api/raw/r/gone.png"></p><p><img src="/api/raw/r/a.png"></p>',
      );
      expect(pictures).toEqual([files.get('/api/raw/r/a.png')?.bytes]);
      expect(paragraphs).toEqual(['a secret plan b', 'broken']);
      expect(all.join('')).not.toMatch(/secret-key|api\/raw/);
    },
  );
});
