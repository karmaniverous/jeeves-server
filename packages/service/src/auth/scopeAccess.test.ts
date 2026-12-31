import { describe, expect, it } from 'vitest';

import type { NormalizedScopes } from '../config/types.js';
import { scopedEntryFilter } from './resolvedScope.js';
import { canAccessPath, canNavigatePath } from './scopeAccess.js';

const scopes = (s: Partial<NormalizedScopes>): NormalizedScopes => ({
  allow: [],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
  ...s,
});

describe('scope lists', () => {
  const insider = scopes({
    allow: ['/j/**'],
    deny: ['/j/p/**'],
    explicitAllow: ['/j/p/jill/**'],
  });
  const other = scopes({ allow: ['/**'], deny: ['/j/p/jill/config.json'] });

  it(
    "every object must pass: one object's explicit allow can't punch through another's deny",
    {
      meta: {
        harm: 'access',
        catches:
          'Of several sets of rules only one has to allow a path, so a denied file opens.',
      },
    },
    () => {
      expect(canAccessPath('/j/p/jill/config.json', [insider, other])).toBe(
        false,
      );
      expect(canAccessPath('/j/p/jill/notes.md', [insider, other])).toBe(true);
      expect(canAccessPath('/k/a.md', [insider, other])).toBe(false);
    },
  );
});

describe('canNavigatePath', () => {
  it(
    'explicit deny wins over ancestry',
    {
      meta: {
        harm: 'access',
        catches:
          'A folder that is explicitly denied can be listed because something below it is allowed.',
      },
    },
    () => {
      const s = scopes({ allow: ['/j/p/x/**'], explicitDeny: ['/j/p/**'] });
      expect(canNavigatePath('/j/p', [s])).toBe(false);
    },
  );
});

describe('scopedEntryFilter', () => {
  it(
    'omits denied files and directories inside an allowed directory',
    {
      meta: {
        harm: 'access',
        catches:
          'An archive or a listing of an allowed folder contains denied files.',
      },
    },
    () => {
      const include = scopedEntryFilter(
        '/j/',
        [scopes({ allow: ['/j/**'], deny: ['/j/secrets/**'] })],
        [{ id: 'j', label: 'j', fsPath: '/j/' }],
      );
      expect(include('notes/a.md', false)).toBe(true);
      expect(include('notes\\b.md', false)).toBe(true);
      expect(include('secrets', true)).toBe(false);
      expect(include('secrets/key.pem', false)).toBe(false);
    },
  );
});
