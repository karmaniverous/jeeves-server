/**
 * The Connect page's install command for jeeves-tools (spec 3.22 Design 5): asks the server for a fresh link to the package file when the reader presses the button, never before, since anyone holding the link can fetch the file. Calls the server.
 */
import { useCallback, useState } from 'react';

import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** An install command. */
export interface InstallCommand {
  /** `npm install -g "<link>"`. */
  command: string;
  /** When its link expires (Unix ms). */
  exp: number;
}

/**
 * The install command, made on request.
 *
 * @param file - The package file's name.
 * @returns The command once made, what went wrong last, whether one is being
 *   made, and the function that makes one.
 */
export function useInstallLink(file: string) {
  const [install, setInstall] = useState<InstallCommand | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const make = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const { url, exp } = await client.downloadLink({
        '*': `jeeves-tools/${file}`,
      });
      setInstall({ command: `npm install -g "${url}"`, exp: Number(exp) });
    } catch (err) {
      // An older command may be why the reader asks again.
      setInstall(null);
      setError(errorMessage(err, 'Could not make the install command.'));
    } finally {
      setBusy(false);
    }
  }, [file]);

  return { install, error, busy, make };
}
