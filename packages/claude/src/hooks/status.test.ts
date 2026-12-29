import { describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { INSTANCE } from '../test/hookPlugin.js';
import { statusNotes } from './status.js';
import { TEMPLATES } from './text.js';

const SERVED = {
  version: '3.20.0',
  claude: {
    publicHost: INSTANCE.publicHost,
    plugin: { name: INSTANCE.plugin, version: '0.1.0+00000000' },
  },
};

describe('statusNotes', () => {
  const check = {
    instance: INSTANCE,
    version: '0.1.0+00000000',
    remote: false,
  };

  it(
    "names a server version outside the plugin's range",
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A plugin that does not fit its server stops working and does not say why.',
      },
    },
    () => {
      expect(statusNotes({ version: '3.19.2' }, check)).toEqual([
        filled(TEMPLATES.serverRange, {
          name: INSTANCE.displayName,
          server: '3.19.2',
          range: INSTANCE.serverRange,
        }),
      ]);
    },
  );

  /** What both update notices name. */
  const update = {
    plugin: INSTANCE.plugin,
    installed: '0.0.9+11111111',
    served: '0.1.0+00000000',
    name: INSTANCE.displayName,
  };
  const old = { ...check, version: update.installed };

  it(
    'gives the local update notice when the instance serves another version',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'An outdated plugin never says that a new version is out.',
      },
    },
    () => {
      expect(statusNotes(SERVED, old)).toEqual([
        filled(TEMPLATES.updateLocal, update),
      ]);
    },
  );
});
