import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fakeServer,
  PLUGIN_KEY,
  pluginTools,
  type RecordedRequest,
  type Reply,
  runTool,
  shareReply,
  textOf,
} from './test/fakeServer.js';

const NOW = 1_700_000_000_000;

beforeEach(() => {
  vi.stubEnv('JEEVES_CONFIG_ROOT', '');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/**
 * A `linkInfo` reply offering `formats` on `route`, as the server lists
 * export links (`<route><path>?format=<format>`).
 */
const linkInfo =
  (isDirectory: boolean, route = '/api/export/', formats: string[] = []) =>
  (req: RecordedRequest): Reply => {
    const path = req.url.pathname.slice('/api/link-info/'.length);
    return {
      body: {
        exists: true,
        isDirectory,
        pageUrl: `/browse/${path}`,
        exportLinks: formats.map((format) => ({
          format,
          url: `${route}${path}?format=${format}`,
        })),
      },
    };
  };

/** Link-info of a Markdown document (native or watcher-rendered). */
const documentInfo = linkInfo(false, '/api/export/', ['pdf', 'docx']);

describe('server_export', () => {
  it(
    'never returns the plugin key, though it sends it',
    {
      meta: {
        harm: 'secrets',
        catches:
          "The plugin's key, which opens everything, is shown in a tool's result.",
      },
    },
    async () => {
      const requests = fakeServer({
        'GET /api/link-info/j/a.md': documentInfo,
        'POST /api/share': shareReply(false),
      });
      const tools = pluginTools();
      for (const params of [{}, { share: {} }]) {
        const result = await runTool(tools, 'server_export', {
          path: 'j/a.md',
          format: 'pdf',
          ...params,
        });
        expect(textOf(result)).not.toContain(PLUGIN_KEY);
      }
      expect(
        requests.every((r) => r.url.searchParams.get('k') === PLUGIN_KEY),
      ).toBe(true);
    },
  );
});
