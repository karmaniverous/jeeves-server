/**
 * #418: running headers and footers in a real Chrome (the Chromium the web
 * client's browser tests install). A page shaped like the web client's is
 * exported with a print style of CSS margin boxes, and the PDF is read back:
 * header, page numbers, Title, page count, and no second print but for a
 * one-page document. Also what the exporter tells the server with each
 * request (Decision 231). Skipped, with a warning, where that Chromium isn't
 * installed, so a local release doesn't need it; never skipped in CI.
 *
 * @packageDocumentation
 */
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { PDFDocument } from '@cantoo/pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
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

vi.mock('../config/index.js', () => ({
  getConfig: () => ({ chromePath: chromium.executablePath() }),
}));

const { exportPage } = await import('./export.js');
const { pdfOptionsFor } = await import('./printStyles.js');
const { RESTRICTED_RENDER_HEADER } = await import('./renderPolicy.js');

const TIMEOUT_MS = 60_000;

/** No browser to print with. CI installs one, so there a missing one fails. */
const noBrowser = !process.env.CI && !existsSync(chromium.executablePath());
// Vitest drops the console output of a file whose tests are all skipped.
if (noBrowser)
  process.stderr.write(
    `PDF print style tests skipped: no Chromium at ${chromium.executablePath()}. Install it with: npx playwright install chromium\n`,
  );

const CSS = `
  @page {
    margin: 25mm 20mm;
    @top-left { content: "[" var(--jeeves-header-title) "]"; }
    @top-right { content: "<" var(--fm-client) ">"; }
    @bottom-left { content: "draft:" var(--draft, "no"); }
    @bottom-right { content: var(--jeeves-page-label, "Page " counter(page) " of " counter(pages)); }
  }
  @page :first { @top-left { content: none; } }
  html[data-fm-draft="true"] { --draft: "yes"; }
  html.jeeves-single-page article::after {
    counter-reset: single var(--jeeves-single-page);
    content: "single:" counter(single);
  }
`;

let body = '';
/** The path and restricted-render header of each request to the server. */
let requests: {
  path?: string;
  restricted: unknown;
  k: string | null;
  /** Whether the page asked, not the DOCX converter. */
  browser: boolean;
}[] = [];
let server: Server;

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    requests.push({
      path: url.pathname,
      restricted: req.headers[RESTRICTED_RENDER_HEADER],
      k: url.searchParams.get('k'),
      browser: 'sec-fetch-dest' in req.headers,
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

/** Export the page and read the PDF back. */
async function exported(
  html: string,
  frontMatter: Record<string, unknown> | null,
  named = true,
) {
  body = html;
  const { port } = server.address() as AddressInfo;
  const pdf = await exportPage({
    url: `http://127.0.0.1:${String(port)}/`,
    fileName: 'a.md',
    format: 'pdf',
    frontMatter,
    printStyle: named
      ? {
          css: CSS,
          pdf: pdfOptionsFor({ name: 's', fingerprint: '', css: CSS }),
        }
      : undefined,
  });
  const doc = await getDocument({ data: new Uint8Array(pdf) }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((i) => ('str' in i ? i.str : '')).join(''));
  }
  const { info } = await doc.getMetadata();
  return { pages, title: (info as { Title?: string }).Title };
}

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)("The exporter's requests, in Chrome", () => {
  it.each([
    ['pdf', 'restricted', '1'],
    ['docx', 'restricted', '1'],
    ['pdf', 'unrestricted', undefined],
  ] as const)(
    'a %s under the %s policy says so to the server, page and files alike',
    async (format, renderPolicy, restricted) => {
      body = '<h1>A</h1><img src="/api/raw/r/i.png">';
      requests = [];
      const { port } = server.address() as AddressInfo;
      await exportPage({
        url: `http://127.0.0.1:${String(port)}/browse/r/a.md`,
        fileName: 'a.md',
        format,
        authKey: 'abc',
        renderPolicy,
      });
      expect(requests).toContainEqual({
        path: '/browse/r/a.md',
        restricted,
        k: null,
        browser: true,
      });
      expect(requests).toContainEqual({
        path: '/api/raw/r/i.png',
        restricted,
        k: 'abc',
        browser: true,
      });
    },
    TIMEOUT_MS,
  );

  it(
    'tells another origin nothing: no key and no policy',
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
        browser: expect.any(Boolean) as boolean,
      });
    },
    TIMEOUT_MS,
  );

  it.each(['pdf', 'docx'] as const)(
    'a %s asks for no file its caller may not read',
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
      const keyed = requests.filter((r) => r.k === 'abc');
      expect(new Set(keyed.map((r) => r.path))).toEqual(
        new Set(['/api/raw/r/i.png']),
      );
      // The DOCX converter asks for every image again by itself, without a
      // key; the browser asks for none but the first.
      expect(
        requests
          .filter((r) => r.browser && r.path !== '/favicon.ico')
          .map((r) => r.path),
      ).not.toContainEqual(expect.stringMatching(/no|n%6F|%E0|image|file/));
    },
    TIMEOUT_MS,
  );
});

const LONG = `<h1>First<br><em>heading</em><a class="anchor">#</a></h1>${'<p>Text.</p>'.repeat(60)}`;

// No Chromium installed (see noBrowser).
describe.skipIf(noBrowser)(
  'PDF export with a margin-box print style, in Chrome',
  () => {
    it(
      'numbers the pages and prints the header from page 2 on',
      async () => {
        const { pages, title } = await exported(LONG, null);
        expect(title).toBe('First heading');
        expect(pages.length).toBeGreaterThan(1);
        pages.forEach((text, i) => {
          expect(text).toContain(
            `Page ${String(i + 1)} of ${String(pages.length)}`,
          );
          expect(text.includes('[First heading]')).toBe(i > 0);
          expect(text).not.toContain('single:');
        });
        // The last page holds the document's end, not a blank.
        expect(pages.at(-1)).toContain('Text.');
      },
      TIMEOUT_MS,
    );

    it(
      'prints values as written, and the short title in the header only',
      async () => {
        const { pages, title } = await exported(LONG, {
          title: 'Long "title" — 名',
          client: 'A "b" \\ é\nz',
          draft: true,
          jeeves: { printTitle: 'Short' },
        });
        expect(title).toBe('Long "title" — 名');
        expect(pages[1]).toContain('[Short]');
        expect(pages[1]).toMatch(/<A "b" \\ é\s*z>/);
        expect(pages[1]).toContain('draft:yes');
      },
      TIMEOUT_MS,
    );

    it.each([
      ['of one line', '<p>One line.</p>'],
      // Fits its page only without the space the web page leaves under it.
      ['that nearly fills it', '<div style="height: 880px">One line.</div>'],
    ])(
      'prints one page, without a number, for a document %s',
      async (_name, html) => {
        const { pages } = await exported(html, null);
        expect(pages).toHaveLength(1);
        expect(pages[0]).toContain('single:1');
        expect(pages[0]).not.toContain('Page 1');
      },
      TIMEOUT_MS,
    );

    it(
      'keeps the first print when its pages cannot be counted',
      async () => {
        vi.spyOn(PDFDocument, 'load').mockRejectedValue(new Error('odd PDF'));
        const log = vi.spyOn(console, 'error').mockReturnValue(undefined);
        const { pages } = await exported('<p>One line.</p>', null);
        expect(pages[0]).toContain('Page 1 of 1');
        expect(log).toHaveBeenCalledWith(
          'PDF pages not counted: Error: odd PDF',
        );
      },
      TIMEOUT_MS,
    );

    it(
      'leaves a PDF without a named style as it was',
      async () => {
        const { title } = await exported(LONG, { title: 'Mine' }, false);
        expect(title).toBe('a.md - Jeeves Server');
      },
      TIMEOUT_MS,
    );
  },
);
