/**
 * What a DOCX export holds, made in a real Chrome (see `testing/chromium.ts`) and read back from the file: the pictures the page shows and no others, and table cells whose text stays on one line.
 *
 * @packageDocumentation
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { strFromU8, unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { noBrowser } from '../testing/chromium.js';
import { withExif } from '../testing/exif.js';
import { BMP, drawPictures, padded } from '../testing/pictures.js';
import { imageTypeOf } from '../util/imageType.js';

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
  it.each([
    ['a PNG', '/api/raw/r/a.png', '/api/raw/r/a.png', [40, 20]],
    ['a JPEG', '/api/raw/r/a.jpg', '/api/raw/r/a.jpg', [40, 20]],
    ['a moved PNG', '/api/raw/r/moved.png#x', '/api/raw/r/a.png', [40, 20]],
  ])(
    'holds %s as it is, at its size',
    async (_name, src, file, size) => {
      const { pictures, sizes } = await exported(`<p><img src="${src}"></p>`);
      expect(pictures).toEqual([files.get(file)?.bytes]);
      expect(sizes).toEqual([size]);
    },
    TIMEOUT_MS,
  );

  it(
    'holds a picture of another site, and large ones written into the document',
    async () => {
      const other = origin.replace('127.0.0.1', 'localhost');
      const large = padded(
        files.get('/api/raw/r/a.png')?.bytes ?? Buffer.alloc(0),
        3_000_000,
      );
      const { pictures } = await exported(
        `<p><img src="${other}/api/raw/r/a.jpg"></p><p><img src="data:image/png;base64,${large.toString('base64')}"></p>`,
      );
      expect(pictures.map((p) => p.length).sort((a, b) => a - b)).toEqual([
        files.get('/api/raw/r/a.jpg')?.bytes.length,
        large.length,
      ]);
    },
    TIMEOUT_MS,
  );

  it(
    'holds more pictures than Chrome takes in one message',
    async () => {
      const { pictures } = await exported(
        Array.from(
          { length: 10 },
          (_, i) => `<p><img src="/api/raw/r/large${String(i)}.png"></p>`,
        ).join(''),
      );
      expect(pictures).toHaveLength(10);
    },
    TIMEOUT_MS,
  );

  it(
    'holds a picture the document shows several times each time',
    async () => {
      const { sizes } = await exported(
        '<p><img src="/api/raw/r/a.png"><img src="/api/raw/r/a.png#x"><img src="/api/raw/r/a.png"><img src="/api/raw/r/a.png#y"></p>',
      );
      expect(sizes).toHaveLength(4);
    },
    TIMEOUT_MS,
  );

  it.each([
    ['a WebP as a PNG', 'a.webp', 'image/png', [40, 20], [40, 20]],
    ['a BMP as a PNG', 'a.bmp', 'image/png', [2, 1], [2, 1]],
    ['an SVG as a PNG twice as fine', 'a.svg', 'image/png', [30, 20], [60, 40]],
    ['an SVG without a size', 'bare.svg', 'image/png', [300, 150], [600, 300]],
    ['a huge SVG', 'huge.svg', 'image/png', [576, 384], [4096, 2731]],
    ['a turned JPEG upright', 'turned.jpg', 'image/jpeg', [20, 40], null],
  ])(
    'redraws %s, which Word would not show right',
    async (_name, file, type, size, pixels) => {
      const { pictures, sizes } = await exported(
        `<p><img src="/api/raw/r/${file}"></p>`,
      );
      expect(pictures.map(imageTypeOf)).toEqual([type]);
      expect(sizes).toEqual([size]);
      // A PNG's own size is at byte 16.
      const [picture] = pictures;
      expect(
        type === 'image/png'
          ? [picture.readUInt32BE(16), picture.readUInt32BE(20)]
          : null,
      ).toEqual(pixels);
    },
    TIMEOUT_MS,
  );

  it(
    'takes no HTML from the type another site sends a picture with',
    async () => {
      files.set('/api/raw/r/hostile', {
        type: `image/x,"><img src="${origin}/planted.png" width="9" height="9"><i title="`,
        bytes: BMP,
      });
      const { sizes } = await exported('<p><img src="/api/raw/r/hostile"></p>');
      expect(requests).not.toContain('/planted.png');
      expect(sizes).toEqual([[2, 1]]);
    },
    TIMEOUT_MS,
  );

  it(
    'leaves out what the caller may not read and what is no picture, and never holds the key',
    async () => {
      const { pictures, paragraphs, all } = await exported(
        '<p>a <img src="/api/raw/no/a.png" alt="secret plan"> b</p><p><img src="/api/raw/r/broken.png" alt="broken"></p><p><img src="/api/raw/r/gone.png"></p><p><img src="/api/raw/r/a.png"></p>',
      );
      expect(pictures).toEqual([files.get('/api/raw/r/a.png')?.bytes]);
      expect(paragraphs).toEqual(['a secret plan b', 'broken']);
      expect(all.join('')).not.toMatch(/secret-key|api\/raw/);
    },
    TIMEOUT_MS,
  );
});

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)('The table cells of a DOCX, in Chrome', () => {
  it(
    'keep a sentence with code, bold text, a link or a picture on one line',
    async () => {
      const { paragraphs, xml } = await exported(`<table>
        <tr><th>The <code>key</code> column</th><th>Plain</th></tr>
        <tr><td>Run <code>npm ci</code>, <strong>then</strong> see <a href="https://example.com/">this</a>.</td>
        <td>Look <img src="/api/raw/r/a.png"> here</td></tr></table>`);
      expect(paragraphs).toEqual([
        'The key column',
        'Plain',
        'Run npm ci, then see this.',
        'Look  here',
      ]);
      // Code keeps its shade.
      expect(xml.match(/w:fill="f4f4f4"/g)).toHaveLength(2);
    },
    TIMEOUT_MS,
  );

  it(
    'keep their lists and paragraphs apart',
    async () => {
      const { paragraphs } = await exported(
        '<table><tr><td>Both <em>of</em> these:<ul><li>one <code>1</code></li><li>two</li></ul>and <em>more</em></td><td><p>first</p><p>second</p></td></tr></table>',
      );
      expect(paragraphs).toEqual([
        'Both of these:',
        'one 1',
        'two',
        'and more',
        'first',
        'second',
      ]);
    },
    TIMEOUT_MS,
  );
});
