/**
 * The app's error handling end to end (#315): a crash in a route is a masked 500 with no code, and nothing of the cause. Runs on the wire harness's app (`registerServerApp`).
 */

import fs from 'node:fs';

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { startWireApp, type WireApp } from './test/wire/wireApp.js';
import { credentialFor } from './test/wire/wireCredentials.js';
import { MASKED_500 } from './testing/testApp.js';

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('masked 500', () => {
  it(
    'masks a crash in a route, with no code and nothing of the cause',
    {
      meta: {
        harm: 'secrets',
        catches:
          'An internal error shows its cause, such as a path or a password, to anyone.',
      },
    },
    async () => {
      vi.spyOn(fs.promises, 'rename').mockRejectedValue(
        new Error('EACCES: permission denied, open C:\\secret\\path'),
      );
      const res = await wire.app.inject({
        method: 'PUT',
        url: `/api/file${wire.rootUrl}/doc.md`,
        headers: credentialFor({ session: 'admin' }, wire).headers,
        payload: { content: '# New\n' },
      });
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual(MASKED_500);
    },
  );
});
