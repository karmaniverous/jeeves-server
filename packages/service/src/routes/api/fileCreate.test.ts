import fs from 'node:fs';
import path from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/index.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { getConfig: () => harnessMocks.config };
});
vi.mock('../../services/eventQueue.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { appendEvent: (e: unknown) => harnessMocks.events.push(e) };
});
vi.mock('../../services/listingDetails.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return {
    invalidateListing: (p: string) => harnessMocks.invalidated.push(p),
  };
});

const h = await import('./pathOperations.testHelpers.js');

let app: FastifyInstance;

beforeEach(async () => {
  h.freshContent();
  h.writeFiles({ 'docs/old.md': 'old' });
  app = await h.operationsApp();
});

afterEach(async () => {
  await app.close();
  h.removeContent();
});

const read = (rel: string) => fs.readFileSync(path.join(h.content, rel));

describe('fileCreate', () => {
  it(
    'never overwrites (409) and leaves the file as it was',
    {
      meta: {
        harm: 'data-loss',
        catches: '"New file" overwrites a file of the same name.',
      },
    },
    async () => {
      const res = await h.post(app, 'create-file', 'docs/old.md', {
        content: 'new',
      });
      expect([res.status, res.body.code]).toEqual([409, 'SERVER_CONFLICT']);
      expect(read('docs/old.md').toString()).toBe('old');
      expect(h.harnessMocks.events).toEqual([]);
    },
  );
});
