import { describe, expect, it, vi } from 'vitest';

import { filled } from '../test/filled.js';
import { INSTANCE } from '../test/hookPlugin.js';
import type { HookFetch } from './context.js';
import { fetchStatus, statusNotes } from './status.js';
import { TEMPLATES } from './text.js';

/** A `fetch` answering with this body and status. */
const answering = (body: unknown, status = 200): HookFetch =>
  vi.fn(() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
      }),
    ),
  );

const SERVED = {
  version: '3.20.0',
  claude: {
    publicHost: INSTANCE.publicHost,
    plugin: { name: INSTANCE.plugin, version: '0.1.0+00000000' },
  },
};

describe('fetchStatus', () => {
  it("reads the server's version and the plugin it serves", async () => {
    const fetch = answering({ ...SERVED, name: 'jeeves-server' });
    expect(await fetchStatus(INSTANCE.publicUrl, fetch)).toMatchObject({
      version: '3.20.0',
      claude: { plugin: { version: '0.1.0+00000000' } },
    });
    expect(fetch).toHaveBeenCalledWith(
      'https://jeeves.example.com/status',
      expect.objectContaining({ signal: expect.any(AbortSignal) as unknown }),
    );
  });

  it('reads a status without a usable claude object', async () => {
    expect(
      await fetchStatus(
        INSTANCE.publicUrl,
        answering({ version: '3.20.0', claude: { plugin: 7 } }),
      ),
    ).toEqual({ version: '3.20.0', claude: undefined });
  });

  it.each([
    ['an error status', answering(SERVED, 503)],
    ['a body that is not JSON', answering('<html>')],
    ['a body that is not an object', answering([1])],
    ['a failed request', vi.fn(() => Promise.reject(new Error('down')))],
  ])('gives nothing for %s', async (_, fetch) => {
    expect(await fetchStatus(INSTANCE.publicUrl, fetch)).toBeNull();
  });

  it('gives up after its timeout', async () => {
    const hang: HookFetch = (_, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });
    expect(await fetchStatus(INSTANCE.publicUrl, hang, 20)).toBeNull();
  });
});

describe('statusNotes', () => {
  const check = {
    instance: INSTANCE,
    version: '0.1.0+00000000',
    remote: false,
  };

  it('says nothing when all is well', () => {
    expect(statusNotes(SERVED, check)).toEqual([]);
    expect(statusNotes({}, check)).toEqual([]);
  });

  it("names a server version outside the plugin's range", () => {
    expect(statusNotes({ version: '3.19.2' }, check)).toEqual([
      filled(TEMPLATES.serverRange, {
        name: INSTANCE.displayName,
        server: '3.19.2',
        range: INSTANCE.serverRange,
      }),
    ]);
  });

  it("says nothing of a version it can't read", () => {
    expect(statusNotes({ version: 'dev' }, check)).toEqual([]);
  });

  /** What both update notices name. */
  const update = {
    plugin: INSTANCE.plugin,
    installed: '0.0.9+11111111',
    served: '0.1.0+00000000',
    name: INSTANCE.displayName,
  };
  const old = { ...check, version: update.installed };

  it('gives the local update notice when the instance serves another version', () => {
    expect(statusNotes(SERVED, old)).toEqual([
      filled(TEMPLATES.updateLocal, update),
    ]);
  });

  it('gives the claude.ai update notice in a cloud session', () => {
    expect(statusNotes(SERVED, { ...old, remote: true })).toEqual([
      filled(TEMPLATES.updateCloud, { ...update, url: INSTANCE.publicUrl }),
    ]);
  });

  it("says nothing of versions without this copy's own, or for another plugin", () => {
    expect(statusNotes(SERVED, { ...check, version: null })).toEqual([]);
    expect(
      statusNotes(
        { claude: { plugin: { name: 'jeeves-other', version: '9' } } },
        check,
      ),
    ).toEqual([]);
  });

  it('gives both notes together', () => {
    expect(
      statusNotes({ ...SERVED, version: '4.1.0' }, { ...check, version: 'x' }),
    ).toHaveLength(2);
  });
});
