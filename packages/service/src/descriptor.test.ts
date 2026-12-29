/**
 * The command a system service runs (`service install`): it names a file the build writes, so an installed service can start.
 */
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import build from '../rollup.config.js';
import { serverDescriptor } from './descriptor.js';

describe('the service start command', () => {
  it(
    'runs a script that the build writes, with the config file',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          "The host's service points at a file that the new version no longer has, so it does not start.",
      },
    },
    () => {
      const [command, script, ...args] =
        serverDescriptor.startCommand('/etc/server.json');
      expect(command).toBe('node');
      expect(args).toEqual(['--config', '/etc/server.json']);
      // The build keeps the source layout under dist/.
      const source = path
        .relative(path.join(import.meta.dirname, '..'), script)
        .replaceAll(path.sep, '/')
        .replace(/\.js$/, '.ts');
      expect(build.input).toContain(source);
      expect(build.output).toMatchObject({ preserveModules: true });
    },
  );
});
