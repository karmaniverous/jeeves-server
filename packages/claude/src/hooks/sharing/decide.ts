/**
 * What the instances' answers about one session mean together (server spec 3.23, Design 14): which one gets its transcript, whether the person has to choose, or what they are told. Pure.
 *
 * @packageDocumentation
 */

import type {
  SessionSharing,
  SharingInstance,
} from '../../contracts/sessionSharing.js';

/** An instance's plugin and what it is called. */
export interface Named {
  plugin: string;
  name: string;
}

/** What follows from the answers. */
export type Outcome =
  /** These haven't answered yet. */
  | { kind: 'incomplete'; missing: Named[] }
  /** The session that started this one has no answer yet. */
  | { kind: 'wait' }
  /** Saved there; with `byMachine`, because this machine's own setting stands in for a choice nobody has made. */
  | { kind: 'saved'; at: Named; tell: boolean; byMachine?: true }
  /** Saved nowhere: nobody was asked, or everybody said no. */
  | { kind: 'off'; at: Named[]; tell: boolean }
  /** Saved nowhere: the operators don't let this person send. */
  | { kind: 'denied'; at: Named[]; tell: boolean }
  /** The person has to choose one of these; with `first`, that one is their default. With nobody there, nothing is saved. */
  | { kind: 'ask'; choices: Named[]; first: boolean };

/** An instance that answered. */
interface Answered extends Named {
  sharing: NonNullable<SharingInstance['answer']>['sharing'];
  level: NonNullable<SharingInstance['answer']>['level'];
  tell: boolean;
  /** This machine's own setting stands in for the instance's answer. */
  byMachine?: true;
}

/** The levels nearer than the person's own setting, nearest first. */
const NEAR = ['session', 'parent', 'project'] as const;

/**
 * What an instance's answer comes to on this machine, whose own setting for
 * it, when on, stands in for a choice nobody has made.
 *
 * @param entry - The plugin's name and what the shared file says of it.
 * @returns The answer.
 */
const answered = ([plugin, { name, always, answer }]: [
  string,
  SharingInstance,
]): Answered[] => {
  if (answer === undefined) return [];
  const { sharing, level, tell } = answer;
  return always && (sharing === 'ask' || sharing === 'wait')
    ? [
        {
          plugin,
          name,
          sharing: 'on',
          level: 'person',
          tell: false,
          byMachine: true,
        },
      ]
    : [{ plugin, name, sharing, level, tell }];
};

/** What of an instance the outcome names. */
const named = ({ plugin, name }: Named): Named => ({ plugin, name });

/**
 * The outcome of a setting for the session, its parent or its project, on
 * whichever instance: the nearest decides.
 *
 * @param answers - The instances that answered.
 * @returns The outcome, or `null` when none has such a setting.
 */
const nearest = (answers: readonly Answered[]): Outcome | null => {
  for (const level of NEAR) {
    const set = answers.filter((a) => a.level === level);
    if (set.length === 0) continue;
    const on = set.filter((a) => a.sharing === 'on');
    if (on.length > 1)
      return { kind: 'ask', choices: on.map(named), first: false };
    return on.length === 1
      ? { kind: 'saved', at: named(on[0]), tell: false }
      : { kind: 'off', at: set.map(named), tell: false };
  }
  return null;
};

/**
 * The outcome of the person's own settings.
 *
 * @param answers - The instances that answered.
 * @returns The outcome.
 */
const byPerson = (answers: readonly Answered[]): Outcome => {
  const is = (sharing: Answered['sharing']) =>
    answers.filter((a) => a.sharing === sharing);
  const [on, off, ask, denied] = [is('on'), is('off'), is('ask'), is('denied')];
  const tell = (of: readonly Answered[]) => of.some((a) => a.tell);
  if (on.length === 1 && ask.length === 0)
    return {
      kind: 'saved',
      at: named(on[0]),
      tell: tell(on),
      ...(on[0].byMachine === true ? { byMachine: true } : {}),
    };
  if (on.length + ask.length > 0)
    return {
      kind: 'ask',
      choices: [...on, ...ask].map(named),
      first: on.length === 1,
    };
  return off.length > 0
    ? { kind: 'off', at: off.map(named), tell: tell(off) }
    : { kind: 'denied', at: denied.map(named), tell: tell(denied) };
};

/**
 * An instance that no connector reaches, on a machine set up to send there
 * with a key: that setting decides alone. With two of them nobody can choose,
 * so neither gets it.
 *
 * @param instances - The instances.
 * @returns The outcome, or `null` without exactly one.
 */
const byKey = (instances: SessionSharing['instances']): Outcome | null => {
  const silent = Object.entries(instances).flatMap(
    ([plugin, { name, always, answer }]) =>
      always && answer === undefined ? [{ plugin, name }] : [],
  );
  return silent.length === 1
    ? { kind: 'saved', at: silent[0], tell: false }
    : null;
};

/**
 * What the answers in the shared file come to.
 *
 * @param file - The shared file.
 * @returns The outcome. Once a turn has ended, an instance that hasn't
 *   answered is left out.
 */
export const decide = ({
  instances,
  turned,
}: Pick<SessionSharing, 'instances' | 'turned'>): Outcome => {
  const missing = Object.entries(instances).flatMap(
    ([plugin, { name, answer }]) =>
      answer === undefined ? [{ plugin, name }] : [],
  );
  if (missing.length > 0 && !turned) return { kind: 'incomplete', missing };
  const answers = Object.entries(instances).flatMap(answered);
  const near = nearest(answers);
  if (near !== null) return near;
  if (answers.some((a) => a.sharing === 'wait')) return { kind: 'wait' };
  const person = byPerson(answers);
  return person.kind === 'off' || person.kind === 'denied'
    ? (byKey(instances) ?? person)
    : person;
};
