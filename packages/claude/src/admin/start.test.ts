import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startNote, type TempAdmin, tempAdmin } from '../test/adminPlugin.js';
import { filled } from '../test/filled.js';
import { said, VERSION } from '../test/startNotes.js';
import type { AdminRun } from './run.js';
import { ADMIN_TEMPLATES as T } from './text.js';

let admin: TempAdmin;
beforeEach(async () => {
  admin = await tempAdmin();
});
afterEach(() => admin.remove());

/** What the start hook tells Claude, or `null` when it says nothing. */
const start = (
  overrides?: Partial<AdminRun>,
  input?: object,
): Promise<string | null> => startNote(admin, overrides, input);

// The copies are links, which Windows runners can't make; the Windows layout
// has its own tests in copies.test.ts.
describe.skipIf(process.platform === 'win32')('in a cloud session', () => {
  const cloud = (path: string): Partial<AdminRun> => ({
    env: { CLAUDE_CODE_REMOTE: 'true', PATH: path },
  });
  const installFailed = (reason: string, then = ''): string =>
    filled(T.installFailed, {
      version: VERSION,
      reason,
      command: `npm install -g "${admin.tgz}"${then}`,
    });

  it(
    "says why the install failed, with npm's last lines",
    {
      meta: {
        harm: 'silent-failure',
        catches: 'jeeves-tools could not be installed, and nothing says so.',
      },
    },
    async () => {
      const install = () => Promise.resolve('npm error code E403');
      expect(await start({ ...cloud('/none'), install })).toBe(
        said(installFailed('npm error code E403')),
      );
    },
  );
});
