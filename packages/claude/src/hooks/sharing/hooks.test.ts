import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { hookInputs, SESSION_ID } from '../../test/hookInputs.js';
import {
  A,
  B,
  type Instance,
  type Says,
  sharingResponse,
  type SharingSession,
  sharingSession,
  sharingTool,
} from '../../test/sharingSession.js';
import {
  askedAgain,
  askMany,
  askOne,
  check,
  choice,
  CONNECT,
  openQuestion,
  QUIETLY,
  standing,
} from '../../test/sharingTexts.js';
import { TEMPLATES } from '../text.js';

const ON: Says = { sharing: 'on', level: 'person' };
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

describe('the start of a session', () => {
  it('has Claude ask every instance about this session', async () => {
    const it = await open([A, B]);
    const text = await it.start();
    for (const at of [A, B])
      expect(text).toContain(`${standing(at)}\n\n${check(at)}`);
    expect(await it.file()).toMatchObject({
      instances: {
        [A.plugin]: { name: A.displayName, always: false },
        [B.plugin]: { name: B.displayName, always: false },
      },
      chosen: null,
    });
  });

  it('in a claude.ai project names the project, not the folder', async () => {
    const it = await open([A], { CLAUDE_CODE_PROJECTS_SESSION: '1' });
    const args = filled(TEMPLATES.sharingArgsClaude, { session: SESSION_ID });
    expect(await it.start()).toContain(standing(A, args, 'project'));
  });

  it('in a cloud session without a repository names no project, and never how to connect', async () => {
    const it = await open([A], { CLAUDE_CODE_REMOTE: 'true' });
    const text = await it.start();
    const args = filled(TEMPLATES.sharingArgs, { session: SESSION_ID });
    expect(text).toContain(`${args}.`);
    expect(text).toContain(QUIETLY);
    expect(text).not.toContain(CONNECT(A));
  });

  it.each([
    ['after a compaction', 'compact', false],
    ['resumed with an answer', 'resume', true],
  ])('%s only says how to change it', async (_, source, answered) => {
    const it = await started();
    if (answered) await it.answer(A, ON);
    const text = await it.start(source);
    expect(text).toContain(standing(A));
    expect(text).not.toContain(check(A));
  });

  it('resumed keeps the answer it had', async () => {
    const it = await started();
    await it.answer(A, ON);
    await it.start('resume');
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it.each<[string, Parameters<typeof sharingSession>]>([
    ['a server without the tool', [[{ ...A, sharing: undefined } as never]]],
    [
      'sharing switched off on this machine',
      [[A], { JEEVES_SHARE_TRANSCRIPTS: 'false' }],
    ],
    [
      'a folder that is not a listed one',
      [[A], { JEEVES_TRANSCRIPT_PROJECTS: '/srv/**' }],
    ],
  ])('says nothing of it with %s', async (_, args) => {
    const it = await open(...args);
    const text = await it.start();
    expect(text).not.toContain('server_sharing');
    expect(await it.answer(A, ASK)).toBeNull();
    expect(await it.stop('1')).toEqual([null]);
    expect(await it.file()).toBeNull();
  });

  it('takes out an instance that was switched off since', async () => {
    const it = await started([A, B]);
    it.env({ JEEVES_SHARE_TRANSCRIPTS: 'false' });
    await it.hook(A, 'session-start', hookInputs.sessionResume);
    expect(Object.keys((await it.file())?.instances ?? {})).toEqual([B.plugin]);
  });
});

describe('the answers', () => {
  it('have Claude put the question for one instance', async () => {
    const it = await started();
    expect(await it.answer(A, ASK)).toBe(askOne(A));
    expect((await it.file())?.chosen).toBeNull();
  });

  it('name the folder the session started in, wherever it is now', async () => {
    const it = await started();
    const output = await it.hook(
      A,
      'post-tool-use',
      hookInputs.postToolUseMcp,
      {
        cwd: '/tmp',
        tool_name: sharingTool(A),
        tool_input: { session: SESSION_ID },
        tool_response: sharingResponse(A, { ...ASK, level: null, tell: false }),
      },
    );
    expect(output?.hookSpecificOutput?.additionalContext).toBe(askOne(A));
  });

  it('ask for a whole claude.ai project at once', async () => {
    const it = await started([A], {
      CLAUDE_CODE_ENTRYPOINT: 'remote_projects',
    });
    const args = filled(TEMPLATES.sharingArgsClaude, { session: SESSION_ID });
    expect(await it.answer(A, ASK)).toBe(askOne(A, args, 'project'));
  });

  it('give one question for two instances, with the last one', async () => {
    const it = await started([A, B]);
    expect(await it.answer(A, ASK)).toBeNull();
    expect(await it.answer(B, ASK)).toBe(askMany(choice(A), choice(B)));
  });

  it('put the one that is always on first', async () => {
    const it = await started([A, B]);
    await it.answer(A, ASK);
    expect(await it.answer(B, ON)).toBe(askMany(choice(B, true), choice(A)));
  });

  it('settle it once the person has chosen, and say no more', async () => {
    const it = await started([A, B]);
    await it.answer(A, ASK);
    await it.answer(B, ASK);
    expect(await it.answer(A, { sharing: 'off', level: 'session' })).toBeNull();
    expect(await it.answer(B, { sharing: 'on', level: 'session' })).toBeNull();
    expect((await it.file())?.chosen).toBe(B.plugin);
  });

  it('are taken once: the same answer brings no second question', async () => {
    const it = await started();
    await it.answer(A, ASK);
    expect(await it.answer(A, ASK)).toBeNull();
  });

  it.each<[string, Says, string]>([
    [
      'saved by default',
      ON,
      filled(TEMPLATES.sharingOn, { name: A.displayName }),
    ],
    [
      'never saved',
      OFF,
      filled(TEMPLATES.sharingOff, { names: A.displayName }),
    ],
    [
      'refused by the operator',
      { sharing: 'denied' },
      filled(TEMPLATES.sharingDenied, { names: A.displayName }),
    ],
  ])('give a notice when there is no choice: %s', async (_, says, notice) => {
    const it = await started();
    expect(await it.answer(A, { ...says, tell: true })).toBe(notice);
  });

  it('give no notice of what the person was told before', async () => {
    const it = await started();
    expect(await it.answer(A, ON)).toBeNull();
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it("follow this machine's own setting where nobody chose", async () => {
    const it = await started([A], {
      JEEVES_SHARE_TRANSCRIPTS: 'true',
      JEEVES_TRANSCRIPT_PROJECTS: '/home/ann/**',
    });
    expect(await it.answer(A, ASK)).toBeNull();
    expect((await it.file())?.chosen).toBe(A.plugin);
  });

  it('put no question where nobody is known to be there', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '' });
    expect(await it.answer(A, ASK)).toBeNull();
    // At the end of the turn, when the work is done.
    expect(await it.stop('1')).toEqual([openQuestion(askOne(A))]);
  });
});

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
});
