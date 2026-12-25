/**
 * Who may have jeeves-tools (spec 3.22 Design 3): the scope of `/jeeves-tools` itself decides for every kind of caller but `_internal`; and which `downloadLink` paths name one of its files.
 */

import { describe, expect, it } from 'vitest';

import { INTERNAL_KEY_NAME } from '../config/types.js';
import { makeRuntimeConfig } from '../testing/authFixture.js';
import { getRoots } from '../util/platform.js';
import type { Identity } from './credentials.js';
import { scopeListOf } from './scopeAccess.js';
import {
  canAccessTools,
  hasToolsRoot,
  toolsFileOf,
  toolsUrlPath,
} from './toolsAccess.js';

const scopes = (over: object) =>
  scopeListOf({
    allow: ['/**'],
    deny: [],
    explicitAllow: [],
    explicitDeny: [],
    ...over,
  });

const KINDS: Identity['kind'][] = [
  'session',
  'machineKey',
  'loginSeedKey',
  'mcpKey',
  'grant',
];

describe('canAccessTools', () => {
  it.each([
    ['no scopes', [], true],
    ['/jeeves-tools/**', scopes({ allow: ['/jeeves-tools/**'] }), true],
    ['/jeeves-tools', scopes({ allow: ['/jeeves-tools'] }), true],
    [
      '/jeeves-tools/*, not the path itself',
      scopes({ allow: ['/jeeves-tools/*'] }),
      false,
    ],
    ['another path', scopes({ allow: ['/j/**'] }), false],
    ['only another path denied', scopes({ deny: ['/j/**'] }), true],
    ['/jeeves-tools/** denied', scopes({ deny: ['/jeeves-tools/**'] }), false],
  ])('%s: the same for every kind of caller', (_what, list, allowed) => {
    const by = KINDS.map((kind) =>
      canAccessTools({ kind, name: 'x', scopes: list }),
    );
    expect(by).toEqual(KINDS.map(() => allowed));
  });

  it('refuses the server’s own key only', () => {
    const name = INTERNAL_KEY_NAME;
    expect(canAccessTools({ kind: 'machineKey', name, scopes: [] })).toBe(
      false,
    );
    expect(canAccessTools({ kind: 'session', name, scopes: [] })).toBe(true);
  });
});

describe('toolsFileOf', () => {
  const roots = () => getRoots(makeRuntimeConfig().roots);
  const toolsRoots = () => getRoots({ 'JEEVES-tools': '/x' });

  it('names the file of a path under /jeeves-tools', () => {
    expect(toolsFileOf('/jeeves-tools/jeeves-tools.tgz', roots)).toBe(
      'jeeves-tools.tgz',
    );
  });

  it.each(['/jeeves-tools', '/jeeves-tools/', '/jeeves-tools/a/b', '/x/y'])(
    'leaves %s to the roots',
    (path) => {
      expect(toolsFileOf(path, roots)).toBeUndefined();
    },
  );

  it('leaves every path to a root of that name', () => {
    expect(hasToolsRoot(toolsRoots())).toBe(true);
    expect(hasToolsRoot(roots())).toBe(false);
    expect(toolsFileOf('/jeeves-tools/a.md', toolsRoots)).toBeUndefined();
  });
});

it('encodes a version’s + in an address', () => {
  expect(toolsUrlPath('jeeves-admin-1.0.0+ab.zip')).toBe(
    '/jeeves-tools/jeeves-admin-1.0.0%2Bab.zip',
  );
});
