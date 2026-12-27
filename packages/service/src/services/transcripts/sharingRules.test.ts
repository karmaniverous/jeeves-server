/**
 * Which setting decides (server spec 3.23, Designs 5, 6 and 14): the session's, the nearest parent's, the project's, the person's, else the question, or the wait for a parent's answer; and what the sharing file drops, and when.
 */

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
  ])('follows %s', (_name, over, sharing, level) => {
    expect(settingFor(file(over), ANN, place)).toEqual({ sharing, level });
  });

  it("never follows another person's session, project or setting", () => {
    const others = file({
      sessions: [
        child,
        { ...session('mother', { sharing: 'on' }), insider: BOB },
      ],
      projects: [{ ...project, insider: BOB }],
      people: [{ insider: BOB, sharing: 'on' }],
    });
    expect(settingFor(others, ANN, place).sharing).toBe('ask');
  });

  it('ends where sessions name each other as parents', () => {
    const ring = [child, session('mother', { parent: 'child' })];
    expect(settingFor(file({ sessions: ring }), ANN, place).sharing).toBe(
      'ask',
    );
  });
});

describe('pruned', () => {
  const people = new Set([ANN]);
  const days = (n: number) =>
    new Date(Date.parse(TODAY) - n * 86_400_000).toISOString().slice(0, 10);
  const kept = (...sessions: Session[]) =>
    pruned(file({ sessions }), people, TODAY).sessions;

  it.each<[string, Partial<Session>, number]>([
    ['on', { sharing: 'on' }, 90],
    ['a child', { parent: 'x' }, 30],
    ['waiting', { waiting: true }, 30],
  ])(
    'drops a session that is %s once idle for its time',
    (_name, over, limit) => {
      expect(
        kept(session('a', { ...over, day: days(limit - 1) })),
      ).toHaveLength(1);
      expect(kept(session('a', { ...over, day: days(limit) }))).toEqual([]);
    },
  );

  it('keeps a session that is off for good', () => {
    const old = session('a', { sharing: 'off', day: days(4000) });
    expect(kept(old)).toEqual([old]);
  });

  it('keeps one that a session above made off, as off itself', () => {
    const day = days(30);
    const child = session('a', { parent: 'b', day });
    const mother = session('b', { parent: 'c', day });
    const root = session('c', { sharing: 'off', day });
    expect(kept(child, mother, root)).toEqual([
      session('a', { sharing: 'off', day }),
      session('b', { sharing: 'off', day }),
      root,
    ]);
  });

  it('drops one whose nearest setting above is on', () => {
    const child = session('a', { parent: 'b', day: days(30) });
    const mother = session('b', { sharing: 'on', parent: 'c' });
    const root = session('c', { sharing: 'off' });
    expect(kept(child, mother, root)).toEqual([mother, root]);
  });

  it('forgets the setting of someone who left, and keeps what they turned off', () => {
    const off = { ...session('a', { sharing: 'off' }), insider: BOB };
    const before = file({
      people: [{ insider: BOB, sharing: 'on' }, { insider: ANN }],
      sessions: [off],
    });
    expect(pruned(before, people, TODAY)).toEqual(
      file({ people: [{ insider: ANN }], sessions: [off] }),
    );
  });
});
