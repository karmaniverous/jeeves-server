import { beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ fileWrite: vi.fn() }));
vi.mock('./server', () => ({ server }));

const { saveFile } = await import('./saveFile');

beforeEach(() => {
  vi.resetAllMocks();
  server.fileWrite.mockResolvedValue({ ok: true, sha256: 'new' });
});

it(
  'writes over the version edited, and answers the new one',
  {
    meta: {
      harm: 'data-loss',
      catches:
        'A save does not name the version it was made from, so it overwrites what somebody else changed.',
    },
  },
  async () => {
    await expect(saveFile('j/a', 'B', 'old')).resolves.toEqual({
      version: 'new',
    });
    expect(server.fileWrite).toHaveBeenCalledExactlyOnceWith({
      '*': 'j/a',
      content: 'B',
      expectedSha256: 'old',
    });
  },
);

it(
  "warns of a config that was written and can't be loaded",
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'A config that was saved but cannot be loaded looks saved and working.',
    },
  },
  async () => {
    server.fileWrite.mockResolvedValue({
      ok: true,
      sha256: 'new',
      config: { loaded: false, error: 'Not a JSON object' },
    });
    await expect(saveFile('j/a', 'B', 'old')).resolves.toEqual({
      version: 'new',
      warning:
        "Saved, but the server can't load this config and keeps its earlier settings: Not a JSON object",
    });
  },
);
