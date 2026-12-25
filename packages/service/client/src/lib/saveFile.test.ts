import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ fileWrite: vi.fn() }));
vi.mock('./server', () => ({ server }));

const { saveFile } = await import('./saveFile');

beforeEach(() => {
  vi.resetAllMocks();
  server.fileWrite.mockResolvedValue({ ok: true, sha256: 'new' });
});

it('writes over the version edited, and answers the new one', async () => {
  await expect(saveFile('j/a', 'B', 'old')).resolves.toEqual({
    version: 'new',
  });
  expect(server.fileWrite).toHaveBeenCalledExactlyOnceWith({
    '*': 'j/a',
    content: 'B',
    expectedSha256: 'old',
  });
});

it('names no version it was not told', async () => {
  await saveFile('j/a', 'B', undefined);
  expect(server.fileWrite).toHaveBeenCalledExactlyOnceWith({
    '*': 'j/a',
    content: 'B',
  });
});

it("warns of a config that was written and can't be loaded", async () => {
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
});

it('says what to do after a conflict, and passes any other failure on', async () => {
  server.fileWrite.mockRejectedValueOnce(
    new ServerError({ code: 'SERVER_CONFLICT', status: 409, message: 'sha' }),
  );
  await expect(saveFile('j/a', 'B', 'old')).rejects.toThrow(
    /^the file changed since you opened it.*cancel, and edit the new version/,
  );
  server.fileWrite.mockRejectedValueOnce(new Error('down'));
  await expect(saveFile('j/a', 'B', 'old')).rejects.toThrow('down');
});
