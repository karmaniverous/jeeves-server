import { afterEach, describe, expect, it } from 'vitest';

import { filled } from '../../test/filled.js';
import { AGENT_ID, hookInputs, SESSION_ID } from '../../test/hookInputs.js';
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
const HERE: Says = { sharing: 'on', level: 'session' };
const NOT_HERE: Says = { sharing: 'off', level: 'session' };
const ASK: Says = { sharing: 'ask' };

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

  it('after a compaction only says how to change it', async () => {
    const it = await started();
    await it.answer(A, ON);
    const text = await it.start('compact');
    expect(text).toContain(standing(A));
    expect(text).not.toContain(check(A));
    expect((await it.file())?.instances[A.plugin].checking).toBe(false);
  });

  it('resumed keeps the answer it had, and asks whether it changed', async () => {
    const it = await started();
    await it.answer(A, ON);
    expect(await it.start('resume')).toContain(check(A, QUIETLY));
    expect((await it.file())?.chosen).toBe(A.plugin);
    await it.answer(A, OFF);
    expect((await it.file())?.chosen).toBeNull();
  });

  it('resumed weighs the answers together, not each beside an old one', async () => {
    const it = await started([A, B]);
    await it.answer(A, ON);
    await it.answer(B, OFF);
    await it.start('resume');
    // Changed over elsewhere.
    expect(await it.answer(B, ON)).toBeNull();
    expect(await it.answer(A, OFF)).toBeNull();
    expect((await it.file())?.chosen).toBe(B.plugin);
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

  it.each<[string, Instance, Says, Instance, Says]>([
    ['for the session', A, NOT_HERE, B, HERE],
    ['for the session, the other way round', B, HERE, A, NOT_HERE],
    ['always', A, OFF, B, ON],
    ['always, the other way round', B, ON, A, OFF],
  ])(
    'settle it once the person has chosen %s, and say no more',
    async (_, first, says, second, saysToo) => {
      const it = await started([A, B]);
      await it.answer(A, ASK);
      await it.answer(B, ASK);
      expect(await it.choose(first, { ...says, tell: true })).toBeNull();
      expect(await it.choose(second, { ...saysToo, tell: true })).toBeNull();
      expect((await it.file())?.chosen).toBe(B.plugin);
      expect(await it.stop('1')).toEqual([null, null]);
    },
  );

  it('to a subagent are noted, and bring the question at the end', async () => {
    const it = await started();
    expect(await it.answer(A, ASK, { agent_id: AGENT_ID })).toBeNull();
    expect(await it.stop('1')).toEqual([openQuestion(askOne(A))]);
    // Put once: the same answer again brings no other.
    expect(await it.answer(A, ASK)).toBeNull();
  });

  it('give a run that nobody watches no notice', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '0' });
    expect(await it.answer(A, { ...ON, tell: true })).toBeNull();
    expect((await it.file())?.chosen).toBe(A.plugin);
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
      CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
      JEEVES_TRANSCRIPT_PROJECTS: '/home/ann/**',
    });
    const settled = filled(TEMPLATES.sharingByMachine, {
      name: A.displayName,
    });
    expect(await it.answer(A, ASK)).toBe(settled);
    expect((await it.file())?.chosen).toBe(A.plugin);
    expect(await it.stop('1')).toEqual([null]);
    // Every check brings the same `ask`, a resumed session's too.
    await it.start('resume');
    expect(await it.answer(A, ASK)).toBe(settled);
    // The person's own no still goes before it.
    expect(await it.choose(A, NOT_HERE)).toBeNull();
    expect((await it.file())?.chosen).toBeNull();
  });

  it('put the question where that setting came after the session began', async () => {
    const it = await started();
    it.env({
      JEEVES_SHARE_TRANSCRIPTS: 'true',
      CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
      JEEVES_TRANSCRIPT_PROJECTS: '/home/ann/**',
    });
    await it.start('resume');
    expect(await it.answer(A, ASK)).toBe(askOne(A));
  });

  it('put no question where nobody is known to be there', async () => {
    const it = await started([A], { CLAUDE_CODE_SESSION_ATTENDED: '' });
    expect(await it.answer(A, ASK)).toBeNull();
    // At the end of the turn, when the work is done.
    expect(await it.stop('1')).toEqual([openQuestion(askOne(A))]);
  });
});
