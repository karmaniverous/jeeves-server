import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { chromium } from 'playwright';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { noBrowser } from '../testing/chromium.js';

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ chromePath: chromium.executablePath() }),
}));

const { exportPage } = await import('./export.js');
const { RESTRICTED_RENDER_HEADER } = await import('./renderPolicy.js');

const TIMEOUT_MS = 60_000;

let body = '';
/** The path and restricted-render header of each request to the server. */
let requests: {
  path?: string;
  restricted: unknown;
  k: string | null;
}[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    requests.push({
      path: url.pathname,
      restricted: req.headers[RESTRICTED_RENDER_HEADER],
      k: url.searchParams.get('k'),
    });
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html data-render-state="ready">
      <head><title>a.md - Jeeves Server</title></head>
      <body style="margin:0"><div id="root"><div style="min-height:100vh">
      <main style="padding-bottom:128px"><article class="prose">${body}</article></main>
      </div></div></body></html>`);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  server.close();
});

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)("The exporter's requests, in Chrome", () => {
  it(
    'tells another origin nothing: no key and no policy',
    {
      meta: {
        harm: 'secrets',
        catches:
          "A document's picture from another website gets the key that opens the instance.",
      },
      timeout: TIMEOUT_MS,
    },
    async () => {
      const { port } = server.address() as AddressInfo;
      // The same server under another name.
      body = `<img src="http://localhost:${String(port)}/api/raw/r/o.png">`;
      requests = [];
      await exportPage({
        url: `http://127.0.0.1:${String(port)}/browse/r/a.md`,
        fileName: 'a.md',
        format: 'pdf',
        authKey: 'abc',
        renderPolicy: 'restricted',
      });
      expect(requests).toContainEqual({
        path: '/api/raw/r/o.png',
        restricted: undefined,
        k: null,
      });
    },
  );

  it.each(['pdf', 'docx'] as const)(
    'a %s asks for no file its caller may not read',
    {
      meta: {
        harm: 'access',
        catches:
          'A PDF holds pictures that the person who asked for it may not see.',
      },
      timeout: TIMEOUT_MS,
    },
    async (format) => {
      body = [
        '/api/raw/r/i.png',
        '/api/raw/r//no/i.png',
        '/api/raw/r/no/i.png',
        '/api/raw/r/n%6F/i.png',
        '/api/raw/r/%E0%A4%A/i.png',
        '/api/image/r/no/i.png',
        '/api/file/r/no/i.svg',
      ]
        .map((src) => `<img src="${src}">`)
        .join('');
      requests = [];
      const { port } = server.address() as AddressInfo;
      await exportPage({
        url: `http://127.0.0.1:${String(port)}/browse/r/a.md`,
        fileName: 'a.md',
        format,
        authKey: 'abc',
        mayRead: (urlPath) => !urlPath.startsWith('/r/no/'),
      });
      // Each once: the DOCX converter fetches nothing by itself.
      expect(
        requests
          .filter((r) => r.path !== '/favicon.ico')
          .map((r) => [r.path, r.k]),
      ).toEqual([
        ['/browse/r/a.md', null],
        ['/api/raw/r/i.png', 'abc'],
      ]);
    },
  );
});
