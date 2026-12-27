import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  B,
  type Instance,
  type Says,
  type SharingSession,
  sharingSession,
} from '../../test/sharingSession.js';
import {
  askedAgain,
  askMany,
  askOne,
  check,
  choice,
  QUIETLY,
} from '../../test/sharingTexts.js';
import { TEMPLATES } from '../text.js';

const OFF: Says = { sharing: 'off', level: 'person' };
const ASK: Says = { sharing: 'ask' };
const WAIT: Says = { sharing: 'wait' };

let session: SharingSession | undefined;
afterEach(async () => {
  await session?.remove();
  session = undefined;
});

const open = async (...args: Parameters<typeof sharingSession>) => {
  session = await sharingSession(...args);
  return session;
};

/** Started, on a person's computer. */
const started = async (...args: Parameters<typeof sharingSession>) => {
  const it = await open(...args);
  await it.start();
  return it;
};

describe('a later message of the person', () => {
  /** A question put in a turn that has ended. */
  const unanswered = async (instances: readonly Instance[] = [A]) => {
    const it = await started(instances);
    for (const at of instances) await it.answer(at, ASK);
    await it.stop('1');
    await it.stop('1', true);
    return it;
  };

  it('brings an unanswered question up once more, by one plugin', async () => {
    const it = await unanswered([A, B]);
    const question = askMany(choice(A), choice(B));
    expect(await it.prompt()).toEqual([askedAgain(question), null]);
    expect(await it.prompt()).toEqual([null, null]);
  });

  it.each([
    '<task-notification>done</task-notification>',
    '<agent-message from="x">hi</agent-message>',
    '<coordinator-relay><relay from="coordinator">hi</relay></coordinator-relay>',
    '<wake reason="external-event"><event source="github"/></wake>',
  ])('is not one that a machine wrote: %s', async (text) => {
    const it = await unanswered();
    expect(await it.prompt(text)).toEqual([null]);
    expect(await it.prompt()).toEqual([askedAgain(askOne(A))]);
  });

  it("is one that arrives in a project's envelope", async () => {
    const it = await unanswered();
    const text =
      '<wake reason="mention"><message trigger="true" from="human">go on</message></wake>';
    expect(await it.prompt(text)).toEqual([askedAgain(askOne(A))]);
  });

  it('brings nothing up before the first turn has ended', async () => {
    const it = await started();
    await it.answer(A, ASK);
    expect(await it.prompt()).toEqual([null]);
  });

  it('brings nothing up once it is settled, or where nobody is there', async () => {
    const it = await unanswered();
    it.env({ CLAUDE_CODE_SESSION_ATTENDED: '0' });
    expect(await it.prompt()).toEqual([null]);
    it.env({ CLAUDE_CODE_SESSION_ATTENDED: '1' });
    await it.answer(A, { sharing: 'off', level: 'session' });
    expect(await it.prompt()).toEqual([null]);
  });

  it('asks again where the session that started this one had no answer', async () => {
    const it = await started([A, B]);
    await it.answer(A, OFF);
    expect(await it.answer(B, WAIT)).toBeNull();
    expect(await it.stop('1')).toEqual([null, null]);
    // Every time, until there is one.
    for (let i = 0; i < 2; i += 1)
      expect(await it.prompt()).toEqual([null, check(B, QUIETLY)]);
    await it.answer(B, { sharing: 'on', level: 'parent' });
    expect(await it.prompt()).toEqual([null, null]);
    expect((await it.file())?.chosen).toBe(B.plugin);
  });

  it('in a claude.ai project then checks for an answer from another thread', async () => {
    const it = await started([A], { CLAUDE_CODE_PROJECTS_SESSION: '1' });
    await it.answer(A, ASK);
    await it.stop('1');
    await it.stop('1', true);
    const args = filled(TEMPLATES.sharingArgsClaude, { session: SESSION_ID });
    expect(await it.prompt()).toEqual([askedAgain(askOne(A, args, 'project'))]);
    for (let i = 0; i < 2; i += 1) {
      expect(await it.prompt()).toEqual([check(A, QUIETLY, args)]);
      // Still open: no second question.
      expect(await it.answer(A, ASK)).toBeNull();
    }
    await it.answer(A, { sharing: 'on', level: 'project' });
    expect(await it.prompt()).toEqual([null]);
    expect((await it.file())?.chosen).toBe(A.plugin);
  });
});
