/**
 * Tests for path-level insider scope decisions.
 *
 * @packageDocumentation
 */

import { describe, expect, it } from 'vitest';

import type { NormalizedScopes } from '../config/types.js';
import {
  canAccessPath,
  canNavigatePath,
  deniesAccess,
  deniesNavigation,
  isAncestorOfPattern,
  scopedEntryFilter,
  scopeListOf,
} from './scopeAccess.js';

const scopes = (s: Partial<NormalizedScopes>): NormalizedScopes => ({
  allow: [],
  deny: [],
  explicitAllow: [],
  explicitDeny: [],
  ...s,
});

const content = scopes({ allow: ['/jeeves/content/**'] });
const jeeves = scopes({ allow: ['/j/domains/projects/jeeves-*/**'] });

describe('canAccessPath', () => {
  it('treats an empty list as unrestricted', () => {
    expect(canAccessPath('/jeeves/config/secret.json', [])).toBe(true);
  });

  it('allows in-scope paths and denies others, including ancestors', () => {
    expect(canAccessPath('/jeeves/content/a/b.md', [content])).toBe(true);
    expect(canAccessPath('/jeeves/config/x.json', [content])).toBe(false);
    expect(canAccessPath('/jeeves', [content])).toBe(false);
  });
});

describe('scope lists (Decision 71)', () => {
  const insider = scopes({
    allow: ['/j/**'],
    deny: ['/j/p/**'],
    explicitAllow: ['/j/p/jill/**'],
  });
  const fence = scopes({ allow: ['/**'], deny: ['/j/p/jill/config.json'] });

  it('scopeListOf: none configured is empty, one object is a one-element list', () => {
    expect(scopeListOf(null)).toEqual([]);
    expect(scopeListOf(undefined)).toEqual([]);
    expect(scopeListOf(content)).toEqual([content]);
  });

  it('a one-element list decides as that object alone', () => {
    expect(canAccessPath('/j/p/jill/config.json', [insider])).toBe(true);
    expect(canAccessPath('/j/p/other.md', [insider])).toBe(false);
  });

  it("every object must pass: one object's explicit allow can't punch through another's deny", () => {
    expect(canAccessPath('/j/p/jill/config.json', [insider, fence])).toBe(
      false,
    );
    expect(canAccessPath('/j/p/jill/notes.md', [insider, fence])).toBe(true);
    expect(canAccessPath('/k/a.md', [insider, fence])).toBe(false);
  });

  it('navigation and entry filters need every object too', () => {
    const fenceDir = scopes({ allow: ['/**'], deny: ['/j/p/jill/cache/**'] });
    expect(canNavigatePath('/j/p/jill/cache', [insider])).toBe(true);
    expect(canNavigatePath('/j/p/jill/cache', [insider, fenceDir])).toBe(false);
    expect(canNavigatePath('/j/p/jill', [insider, fenceDir])).toBe(true);
    const include = scopedEntryFilter('/j/p/jill', [insider, fence]);
    expect(include('config.json', false)).toBe(false);
    expect(include('notes.md', false)).toBe(true);
  });
});

describe('isAncestorOfPattern', () => {
  it.each([
    ['/', '/jeeves/content/**', true],
    ['/jeeves', '/jeeves/content/**', true],
    ['/jeeves/content', '/jeeves/content/**', true],
    ['/jeeves/config', '/jeeves/content/**', false],
    [
      '/j/domains/projects/jeeves-server',
      '/j/domains/projects/jeeves-*/**',
      true,
    ],
    ['/j/domains/projects/other', '/j/domains/projects/jeeves-*/**', false],
    ['/j/anything/deep', '/j/**/x.md', true],
    ['/j/a/b/c', '/j/a', false],
    ['/J/Domains', '/j/domains/**', true],
  ])('%s under %s → %s', (dir, pattern, expected) => {
    expect(isAncestorOfPattern(dir, pattern)).toBe(expected);
  });
});

describe('canNavigatePath', () => {
  it('treats an empty list as unrestricted', () => {
    expect(canNavigatePath('/anything', [])).toBe(true);
  });

  it('allows ancestors of allowed paths', () => {
    expect(canNavigatePath('/jeeves', [content])).toBe(true);
    expect(canNavigatePath('/j/domains/projects', [jeeves])).toBe(true);
  });

  it('allows wildcard-matched directories (picomatch alone misses these)', () => {
    expect(canNavigatePath('/j/domains/projects/jeeves-server', [jeeves])).toBe(
      true,
    );
  });

  it('denies unrelated directories', () => {
    expect(canNavigatePath('/openclaw', [content])).toBe(false);
    expect(canNavigatePath('/j/domains/projects/vc', [jeeves])).toBe(false);
  });

  it('denies ancestors matched by deny', () => {
    const s = scopes({ allow: ['/j/x/y/**'], deny: ['/j/x/**'] });
    expect(canNavigatePath('/j/x', [s])).toBe(false);
    expect(canNavigatePath('/j', [s])).toBe(true);
  });

  it('explicit allow re-opens navigation through a named deny', () => {
    const s = scopes({
      allow: ['/j/**', '/j/p/jill/**'],
      deny: ['/j/p/**'],
      explicitAllow: ['/j/p/jill/**'],
    });
    expect(canNavigatePath('/j/p', [s])).toBe(true);
    expect(canNavigatePath('/j/p/jill', [s])).toBe(true);
    expect(canNavigatePath('/j/p/other', [s])).toBe(false);
  });

  it('explicit deny wins over ancestry', () => {
    const s = scopes({ allow: ['/j/p/x/**'], explicitDeny: ['/j/p/**'] });
    expect(canNavigatePath('/j/p', [s])).toBe(false);
  });
});

describe('scopedEntryFilter', () => {
  it('includes everything when unscoped', () => {
    expect(scopedEntryFilter('/j', [])('config/secret.json', false)).toBe(true);
  });

  it('omits denied files and directories inside an allowed directory', () => {
    const include = scopedEntryFilter('/j/', [
      scopes({ allow: ['/j/**'], deny: ['/j/secrets/**'] }),
    ]);
    expect(include('notes/a.md', false)).toBe(true);
    expect(include('notes\\b.md', false)).toBe(true);
    expect(include('secrets', true)).toBe(false);
    expect(include('secrets/key.pem', false)).toBe(false);
  });

  it('keeps navigable directories that lead to allowed content', () => {
    const include = scopedEntryFilter('/j', [jeeves]);
    expect(include('domains/projects', true)).toBe(true);
    expect(include('domains/top.md', false)).toBe(false);
  });
});

describe('deniesAccess and deniesNavigation (drift guard)', () => {
  // Every combination of explicit deny, explicit allow and named deny over
  // the folder /j/p, its file and a folder below it, against paths around
  // them: a spelled pass must never be denied (they are its deny halves).
  const SETS = [[], ['/j/p/**'], ['/j/p/x/**'], ['/j/p/f.md']];
  const OBJECTS = SETS.flatMap((explicitDeny) =>
    SETS.flatMap((explicitAllow) =>
      SETS.map((deny) => ({
        allow: ['/j/**', ...explicitAllow],
        deny,
        explicitAllow,
        explicitDeny,
      })),
    ),
  );
  const PATHS = ['/j', '/j/p', '/j/p/f.md', '/j/p/x', '/j/p/x/y.md', '/j/q'];

  /** Every (object, path) where a check and its deny half disagree. */
  const disagreements = (
    allowed: (p: string, s: NormalizedScopes) => boolean,
    denied: (p: string, s: NormalizedScopes) => boolean,
  ) =>
    OBJECTS.flatMap((s) =>
      PATHS.filter((p) => allowed(p, s) && denied(p, s)).map((p) => ({ p, s })),
    );

  it('a path canAccessPath allows is never denied by deniesAccess', () => {
    expect(
      disagreements((p, s) => canAccessPath(p, [s]), deniesAccess),
    ).toEqual([]);
  });

  it('a folder canNavigatePath allows is never denied by deniesNavigation', () => {
    expect(
      disagreements((p, s) => canNavigatePath(p, [s]), deniesNavigation),
    ).toEqual([]);
  });

  it('denies something: the guard is not vacuous', () => {
    const denied = OBJECTS.flatMap((s) =>
      PATHS.filter((p) => deniesAccess(p, s)),
    );
    const navDenied = OBJECTS.flatMap((s) =>
      PATHS.filter((p) => deniesNavigation(p, s)),
    );
    expect(denied.length).toBeGreaterThan(0);
    expect(navDenied.length).toBeGreaterThan(0);
  });
});
