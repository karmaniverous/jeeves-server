import { describe, expect, it } from 'vitest';

import type { SharingInstance } from '../../contracts/sessionSharing.js';
import { decide, type Outcome } from './decide.js';

type Answer = NonNullable<SharingInstance['answer']>;
/** An answer: `sharing`, the level, `tell`. */
type Said = [Answer['sharing'], Answer['level']?, boolean?];

const at = (plugin: string) => ({ plugin, name: plugin.toUpperCase() });
const [a, b, c] = ['a', 'b', 'c'].map(at);

/** The instances a, b, c by what they said; `always` for a machine's own setting. */
const instances = (said: readonly (Said | null)[], always: readonly string[]) =>
  Object.fromEntries(
    said.map((answer, i) => {
      const { plugin, name } = [a, b, c][i];
      return [
        plugin,
        {
          name,
          always: always.includes(plugin),
          ...(answer === null
            ? {}
            : {
                answer: {
                  sharing: answer[0],
                  level: answer[1] ?? null,
                  tell: answer[2] ?? false,
                },
              }),
        },
      ];
    }),
  );

const outcome = (
  said: readonly (Said | null)[],
  { always = [] as string[], turned = false } = {},
) => decide({ instances: instances(said, always), turned });

const ON: Said = ['on', 'person'];
const OFF: Said = ['off', 'person'];
const ASK: Said = ['ask'];
const WAIT: Said = ['wait'];
const DENIED: Said = ['denied'];

const saved = (which: typeof a, tell = false): Outcome => ({
  kind: 'saved',
  at: which,
  tell,
});
/** Saved because this machine is set up to. */
const byMachine = (at: typeof a): Outcome => ({
  kind: 'saved',
  at,
  tell: false,
  byMachine: true,
});
const ask = (first: boolean, ...choices: (typeof a)[]): Outcome => ({
  kind: 'ask',
  choices,
  first,
});
const off = (tell: boolean, ...of: (typeof a)[]): Outcome => ({
  kind: 'off',
  at: of,
  tell,
});

describe("decide, by the person's own settings", () => {
  it.each<[string, Said[], Outcome]>([
    ['one, always on: saved', [ON], saved(a)],
    ['one, always on, not told yet', [['on', 'person', true]], saved(a, true)],
    ['one, always off', [OFF], off(false, a)],
    ['one, always off, not told yet', [['off', 'person', true]], off(true, a)],
    ['one, to ask', [ASK], ask(false, a)],
    ['one on, the rest off: saved there', [OFF, ON], saved(b)],
    [
      'one on, the rest off: only its own notice counts',
      [['off', 'person', true], ON],
      saved(b),
    ],
    ['one on, another to ask: that one first', [ASK, ON], ask(true, b, a)],
    ['two on: which one', [ON, ON], ask(false, a, b)],
    ['two to ask, one off: not that one', [ASK, OFF, ASK], ask(false, a, c)],
    [
      'all off, one not told of yet',
      [OFF, ['off', 'person', true]],
      off(true, a, b),
    ],
    ['one denied beside one to ask', [DENIED, ASK], ask(false, b)],
    ['one denied beside one on', [DENIED, ON], saved(b)],
    ['one denied beside one off', [DENIED, OFF], off(false, b)],
    [
      'all denied, not told yet',
      [DENIED, ['denied', null, true]],
      { kind: 'denied', at: [a, b], tell: true },
    ],
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          'A conversation is sent to an instance that is off, or to two at once.',
      },
    },
    (_, said, expected) => {
      expect(outcome(said)).toEqual(expected);
    },
  );
});

describe('decide, by a nearer setting', () => {
  it.each<[string, Said[], Outcome]>([
    ['the session before all', [['on', 'session'], ON], saved(a)],
    ['the session, off', [['off', 'session'], ON], off(false, a)],
    [
      "the session's before its parent's",
      [
        ['on', 'parent'],
        ['off', 'session'],
      ],
      off(false, b),
    ],
    [
      "the parent's before its project's",
      [
        ['on', 'project'],
        ['on', 'parent'],
      ],
      saved(b),
    ],
    ["the project's before the person's", [ON, ['on', 'project']], saved(b)],
    [
      'on at one and off at the other: the one',
      [
        ['off', 'project'],
        ['on', 'project'],
      ],
      saved(b),
    ],
    [
      'on at two: never both',
      [
        ['on', 'session'],
        ['on', 'session'],
      ],
      ask(false, a, b),
    ],
    [
      'one that waits is passed over',
      [WAIT, ['off', 'project']],
      off(false, b),
    ],
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          'A setting made for the session or project is overruled by a wider one, so a conversation switched off is sent.',
      },
    },
    (_, said, expected) => {
      expect(outcome(said)).toEqual(expected);
    },
  );
});

describe("decide, with this machine's own setting on", () => {
  it.each<[string, Said[], Outcome]>([
    ['stands in for a choice nobody made', [ASK], byMachine(a)],
    ['stands in for a parent without one', [WAIT], byMachine(a)],
    ["doesn't undo the person's off", [OFF], off(false, a)],
    ['is one to choose from beside another', [ASK, ASK], ask(true, a, b)],
  ])(
    '%s',
    {
      meta: {
        harm: 'access',
        catches:
          "A setting on this computer overrules the person's off, so the conversation is sent.",
      },
    },
    (_, said, expected) => {
      expect(outcome(said, { always: ['a'] })).toEqual(expected);
    },
  );

  it.each<[string, (Said | null)[], string[], Outcome]>([
    ['one that no connector reaches', [null], ['a'], saved(a)],
    ['it beside an off elsewhere', [null, OFF], ['a'], saved(a)],
    [
      'neither of two',
      [null, null],
      ['a', 'b'],
      { kind: 'denied', at: [], tell: false },
    ],
    ['not one without that setting', [null, OFF], [], off(false, b)],
    ['not one beside a choice still open', [null, ASK], ['a'], ask(false, b)],
  ])(
    'lets a key decide alone: %s',
    {
      meta: {
        harm: 'access',
        catches:
          "A key set up on this computer sends the conversation although another instance's question is still open.",
      },
    },
    (_, said, always, expected) => {
      expect(outcome(said, { always, turned: true })).toEqual(expected);
    },
  );
});
