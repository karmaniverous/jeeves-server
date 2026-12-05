/**
 * The file and folder operation routes when the event log can't be written: the operation is done, so each answers as it does with a working log, and the failure goes to the server's console.
 */

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/index.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return { getConfig: () => harnessMocks.config };
});
vi.mock('../../services/eventQueue.js', () => ({
  appendEvent: () => {
    throw new Error('disk full');
  },
}));
vi.mock('../../services/listingDetails.js', async () => {
  const { harnessMocks } = await import('./pathOperations.mockState.js');
  return {
    invalidateListing: (p: string) => harnessMocks.invalidated.push(p),
  };
});

const h = await import('./pathOperations.testHelpers.js');

let app: FastifyInstance;
let said: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  h.freshContent();
  h.writeFiles({ 'r/a.md': 'aaa', 'dest/keep.md': 'k' });
  app = await h.operationsApp();
  said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  h.removeContent();
});

const url = (rel: string) => `/${h.browse(rel)}`;

describe('an event log that cannot be written', () => {
  it.each([
    {
      kind: 'path_created',
      route: 'create-file',
      rel: 'r/new.md',
      body: () => ({}),
      gone: [],
      there: ['r/new.md'],
    },
    {
      kind: 'path_created',
      route: 'create-directory',
      rel: 'r/sub',
      body: () => ({}),
      gone: [],
      there: ['r/sub'],
    },
    {
      kind: 'path_copied',
      route: 'copy',
      rel: 'r/a.md',
      body: () => ({ destination: url('dest') }),
      gone: [],
      there: ['r/a.md', 'dest/a.md'],
    },
    {
      kind: 'path_moved',
      route: 'move',
      rel: 'r/a.md',
      body: () => ({ destination: url('dest'), userConfirmed: true }),
      gone: ['r/a.md'],
      there: ['dest/a.md'],
    },
    {
      kind: 'path_renamed',
      route: 'rename',
      rel: 'r/a.md',
      body: () => ({ name: 'b.md', userConfirmed: true }),
      gone: ['r/a.md'],
      there: ['r/b.md'],
    },
    {
      kind: 'path_deleted',
      route: 'delete',
      rel: 'r',
      body: () => ({ userConfirmed: true }),
      gone: ['r'],
      there: ['dest/keep.md'],
    },
  ])(
    '$route still answers and reports $kind on the console',
    async ({ kind, route, rel, body, gone, there }) => {
      const res = await h.post(app, route, rel, body());
      expect(res.status).toBeLessThan(300);
      expect(gone.map(h.exists)).toEqual(gone.map(() => false));
      expect(there.map(h.exists)).toEqual(there.map(() => true));
      expect(said).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`^.events. ${kind} of .* was not logged:$`),
        ),
        'disk full',
      );
    },
  );
});
