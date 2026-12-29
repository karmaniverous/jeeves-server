import { describe, expect, it } from 'vitest';

import { pruned } from './sharingExpiry.js';
import type { SharingFile } from './sharingFile.js';
import { settingFor } from './sharingRules.js';

const ANN = 'ann@example.com';
const BOB = 'bob@example.com';
const TODAY = '2026-12-27';

type Session = SharingFile['sessions'][number];
const session = (id: string, over: Partial<Session> = {}): Session => ({
  insider: ANN,
  session: id,
  day: TODAY,
  ...over,
});
const file = (over: Partial<SharingFile> = {}): SharingFile => ({
  v: 1,
  people: [],
  projects: [],
  sessions: [],
  ...over,
});

describe('settingFor', () => {
  const place = { session: 'child', project: 'p' };
  const own = session('child', { sharing: 'on', parent: 'mother' });
  const child = session('child', { parent: 'mother' });
  const mother = session('mother', { parent: 'root' });
  const root = session('root', { sharing: 'off' });
  const project = { insider: ANN, project: 'p', sharing: 'on' as const };
  const person = { insider: ANN, sharing: 'off' as const };
  const waiting = session('mother', { waiting: true });

  it.each<[string, Partial<SharingFile>, string, string | null]>([
    [
      'its own setting, against every other',
      { sessions: [own, mother, root], people: [person] },
      'on',
      'session',
    ],
    [
      'the nearest parent with one, before the project',
      { sessions: [child, mother, root], projects: [project] },
      'off',
      'parent',
    ],
    [
      'the project, before the person',
      { sessions: [child], projects: [project], people: [person] },
      'on',
      'project',
    ],
    ['the person', { sessions: [child], people: [person] }, 'off', 'person'],
    ['nothing: the person is asked', {}, 'ask', null],
    [
      'nothing for a person set to ask',
      { people: [{ insider: ANN, sharing: 'ask' }] },
      'ask',
      null,
    ],
    [
      'nothing, while its parent is asked',
      { sessions: [child, waiting] },
      'wait',
      null,
    ],
    [
      'nothing, while its own question is open',
      { sessions: [session('child', { waiting: true })] },
      'ask',
      null,
    ],
    [
      'the person, whatever question is still open above',
      { sessions: [child, waiting], people: [person] },
      'off',
      'person',
    ],
  ])(
    'follows %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation is saved although the nearest setting says no.',
      },
    },
    (_name, over, sharing, level) => {
      expect(settingFor(file(over), ANN, place)).toEqual({ sharing, level });
    },
  );

  it(
    "never follows another person's session, project or setting",
    {
      meta: {
        harm: 'access',
        catches: "A person's conversations follow somebody else's setting.",
      },
    },
    () => {
      const others = file({
        sessions: [
          child,
          { ...session('mother', { sharing: 'on' }), insider: BOB },
        ],
        projects: [{ ...project, insider: BOB }],
        people: [{ insider: BOB, sharing: 'on' }],
      });
      expect(settingFor(others, ANN, place).sharing).toBe('ask');
    },
  );
});

describe('pruned', () => {
  const people = new Set([ANN]);
  const days = (n: number) =>
    new Date(Date.parse(TODAY) - n * 86_400_000).toISOString().slice(0, 10);
  const kept = (...sessions: Session[]) =>
    pruned(file({ sessions }), people, TODAY).sessions;

  it(
    'keeps a session that is off for good',
    {
      meta: {
        harm: 'access',
        catches:
          'The clean-up forgets that a session was switched off, so it is saved after all.',
      },
    },
    () => {
      const old = session('a', { sharing: 'off', day: days(4000) });
      expect(kept(old)).toEqual([old]);
    },
  );

  it(
    'keeps one that a session above made off, as off itself',
    {
      meta: {
        harm: 'access',
        catches:
          "A session that its parent switched off is saved again once the parent's entry has run out.",
      },
    },
    () => {
      const day = days(30);
      const child = session('a', { parent: 'b', day });
      const mother = session('b', { parent: 'c', day });
      const root = session('c', { sharing: 'off', day });
      expect(kept(child, mother, root)).toEqual([
        session('a', { sharing: 'off', day }),
        session('b', { sharing: 'off', day }),
        root,
      ]);
    },
  );
});
