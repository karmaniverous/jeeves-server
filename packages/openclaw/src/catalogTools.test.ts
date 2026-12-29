import { resetInit } from '@karmaniverous/jeeves';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeServer, pluginTools, runTool, textOf } from './test/fakeServer.js';

beforeEach(() => {
  vi.stubEnv('JEEVES_CONFIG_ROOT', '');
  vi.stubEnv('JEEVES_SERVER_PUBLIC_URL', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetInit();
});

describe('catalog tool calls', () => {
  it(
    'reports an error response with its status, message and code',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A call that the server refused is given to the agent as if it had worked.',
      },
    },
    async () => {
      fakeServer({
        'GET /api/link-info/j/a.md': {
          status: 403,
          body: {
            statusCode: 403,
            code: 'SERVER_OUT_OF_SCOPE',
            error: 'Forbidden',
            message: 'Out of scope',
          },
        },
      });
      const result = await runTool(pluginTools(), 'server_link_info', {
        path: 'j/a.md',
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toBe(
        'Error: HTTP 403: Out of scope (SERVER_OUT_OF_SCOPE)',
      );
    },
  );
});
