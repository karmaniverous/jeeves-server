import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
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
  openQuestion,
  QUIETLY,
} from '../../test/sharingTexts.js';
import { TEMPLATES } from '../text.js';

const OFF: Says = { sharing: 'off', level: 'person' };
const ON: Says = { sharing: 'on', level: 'person' };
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
    expect(await it.prompt()).toEqual([
      askedAgain(check(A, QUIETLY), check(B, QUIETLY)),
      null,
    ]);
    await it.stop('2');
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
    expect(await it.prompt()).toEqual([askedAgain(check(A, QUIETLY))]);
  });

  it("is one that arrives in a project's envelope", async () => {
    const it = await unanswered();
    const text =
      '<wake reason="mention"><message trigger="true" from="human">go on</message></wake>';
    expect(await it.prompt(text)).toEqual([askedAgain(check(A, QUIETLY))]);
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

  it('has Claude ask once more where it never asked, and then put the question', async () => {
    const it = await started([A, B]);
    await it.stop('1');
    await it.stop('1', true);
    expect(await it.prompt()).toEqual([
      `${check(A, QUIETLY)}\n\n${check(B, QUIETLY)}`,
      null,
    ]);
    await it.answer(A, ASK);
    expect(await it.answer(B, ASK)).toBe(askMany(choice(A), choice(B)));
    // The question, left unanswered, comes up once more as any other does.
    await it.stop('2');
    await it.stop('2', true);
    expect(await it.prompt()).toEqual([
      askedAgain(check(A, QUIETLY), check(B, QUIETLY)),
      null,
    ]);
  });

  it('says nothing beside the checks of a resumed session', async () => {
    const it = await started();
    await it.stop('1');
    await it.stop('1', true);
    await it.start('resume');
    expect(await it.prompt()).toEqual([null]);
  });

  it('leaves it at that where Claude still asks nobody', async () => {
    const it = await started();
    for (const turn of ['1', '2']) {
      await it.stop(turn);
      await it.stop(turn, true);
      expect(await it.prompt()).toEqual([
        turn === '1' ? check(A, QUIETLY) : null,
      ]);
    }
  });

  it('asks again where the session that started this one had no answer', async () => {
    const it = await started([A, B]);
    await it.answer(A, OFF);
    expect(await it.answer(B, WAIT)).toBeNull();
    expect(await it.stop('1')).toEqual([null, null]);
    // Every time, until there is one.
    for (let i = 0; i < 2; i += 1) {
      // One plugin has Claude ask both.
      expect(await it.prompt()).toEqual([
        `${check(A, QUIETLY)}\n\n${check(B, QUIETLY)}`,
        null,
      ]);
      await it.answer(A, OFF);
      expect(await it.answer(B, WAIT)).toBeNull();
    }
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
    expect(await it.prompt()).toEqual([askedAgain(check(A, QUIETLY, args))]);
    expect(await it.answer(A, ASK)).toBe(askOne(A, args, 'project'));
    for (let i = 0; i < 2; i += 1) {
      expect(await it.prompt()).toEqual([check(A, QUIETLY, args)]);
      // Still open: no second question. Nor does Claude have to ask.
      if (i === 0) await it.stop('3');
      else await it.answer(A, ASK);
    }
    await it.answer(A, { sharing: 'on', level: 'project' });
    expect(await it.prompt()).toEqual([null]);
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it.each<[string, Parameters<typeof sharingSession>[1], Says, Says]>([
    [
      'another thread of the project',
      { CLAUDE_CODE_PROJECTS_SESSION: '1' },
      ASK,
      { sharing: 'on', level: 'project' },
    ],
    [
      'the session that started this one',
      {},
      WAIT,
      { sharing: 'on', level: 'parent' },
    ],
  ])(
    'follows a choice of the one that is always on, made in %s',
    async (_, env, open, chosen) => {
      const it = await started([A, B], env);
      await it.answer(A, ON);
      await it.answer(B, open);
      await it.stop('1');
      await it.stop('1', true);
      // The question once more, or the checks; then the checks.
      await it.prompt();
      expect(await it.answer(B, { ...chosen, sharing: 'off' })).toBeNull();
      expect(await it.answer(A, chosen)).toBeNull();
      expect((await it.file())?.chosen).toBe(A.plugin);
    },
  );

  it('has the question again once every answer leaves it open', async () => {
    const it = await unanswered([A, B]);
    await it.prompt();
    expect(await it.answer(A, ASK)).toBeNull();
    expect(await it.answer(B, ASK)).toBe(askMany(choice(A), choice(B)));
    expect(await it.stop('2')).toEqual([null, null]);
  });

  it('leaves out an instance that never answered', async () => {
    const it = await started([A, B]);
    await it.answer(A, WAIT);
    await it.stop('1');
    await it.stop('1', true);
    expect(await it.prompt()).toEqual([check(A, QUIETLY), null]);
  });

  it('has the question at the end of the turn when a check failed', async () => {
    const it = await unanswered([A, B]);
    await it.hook(A, 'pre-tool-use', hookInputs.preToolUseGrep, {
      tool_name: 'AskUserQuestion',
      tool_input: { question: `Save to ${A.displayName}?` },
    });
    await it.prompt();
    await it.answer(A, ASK);
    const question = openQuestion(askMany(choice(A), choice(B)));
    expect(await it.stop('2')).toEqual([question, null]);
    expect(await it.stop('2', true)).toEqual([null, null]);
    expect(await it.stop('3')).toEqual([null, null]);
  });

  it('that has the answer brings no question, though a call fails', async () => {
    const it = await unanswered([A, B]);
    await it.prompt('To the first one, please.');
    await it.choose(A, { sharing: 'on', level: 'person' });
    expect(await it.stop('2')).toEqual([null, null]);
  });

  it('that resumes the session has the question with the last answer', async () => {
    const it = await unanswered([A, B]);
    await it.start('resume');
    expect(await it.prompt()).toEqual([
      filled(TEMPLATES.sharingAnswered),
      null,
    ]);
    expect(await it.answer(A, ASK)).toBeNull();
    expect(await it.answer(B, ASK)).toBe(askMany(choice(A), choice(B)));
  });

  it('follows a choice of one that was off, made in another thread', async () => {
    const it = await started([A, B], { CLAUDE_CODE_PROJECTS_SESSION: '1' });
    await it.answer(A, OFF);
    await it.answer(B, ASK);
    await it.stop('1');
    await it.stop('1', true);
    const args = filled(TEMPLATES.sharingArgsClaude, { session: SESSION_ID });
    expect((await it.prompt())[0]).toContain(check(A, QUIETLY, args));
    expect(await it.answer(B, { sharing: 'off', level: 'project' })).toBeNull();
    await it.answer(A, { sharing: 'on', level: 'project' });
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it('brings nothing up once sharing is switched off on this machine', async () => {
    const it = await unanswered();
    it.env({ JEEVES_SHARE_TRANSCRIPTS: 'false' });
    expect(await it.prompt()).toEqual([null]);
  });

  it('has none where it was always B in another session', async () => {
    const it = await unanswered([A, B]);
    await it.prompt();
    expect(await it.answer(A, OFF)).toBeNull();
    expect(await it.answer(B, ON)).toBeNull();
    expect((await it.file())?.chosen).toBe(B.plugin);
  });

  it('has the question also where nobody can say who is there', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '' });
    await it.answer(A, ASK);
    await it.stop('1');
    await it.prompt();
    expect(await it.answer(A, ASK)).toBe(askOne(A));
  });
});
