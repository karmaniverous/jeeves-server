/**
 * One session in which one or two instances' plugins ask before a transcript is saved: runs each plugin's hooks on one home folder, as Claude Code does, and plays the instances' `server_sharing`. Writes under the OS temp folder. Test support only.
 *
 * @packageDocumentation
 */

import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  type SessionSharing,
  sessionSharingSchema,
} from '../contracts/sessionSharing.js';
import type { SharingAnswer } from '../contracts/sharing.js';
import type { HookRun } from '../hooks/context.js';
import type { HookOutput } from '../hooks/output.js';
import { runHook } from '../hooks/run.js';
import type { HookEnv } from '../hooks/settings.js';
import { toolPrefixes } from '../hooks/toolNames.js';
import { hookInputs, SESSION_ID, stdinOf } from './hookInputs.js';
import {
  hookRun,
  INSTANCE,
  type TempPlugin,
  tempPlugin,
} from './hookPlugin.js';

/** The instance most tests ask. */
export const A = { ...INSTANCE, sharing: true } as const;

/** A second one. */
export const B = {
  ...A,
  plugin: 'jeeves-other-org',
  publicUrl: 'https://other.org',
  publicHost: 'other.org',
  displayName: 'Jeeves (other.org)',
} as const;

/** An instance of the session. */
export type Instance = typeof A | typeof B;

/** The full name of an instance's `server_sharing` on a person's computer. */
export const sharingTool = ({ plugin }: Instance): string =>
  `${toolPrefixes(plugin).local}server_sharing`;

/** What an instance says of the session, without what is the same every time. */
export type Says = Pick<SharingAnswer, 'sharing'> &
  Partial<Pick<SharingAnswer, 'level' | 'tell' | 'ticket'>>;

/** A session. */
export interface SharingSession {
  /** Runs one plugin's hook. */
  hook: (
    at: Instance,
    event: string,
    input: object,
    changes?: Record<string, unknown>,
  ) => Promise<HookOutput | null>;
  /** The texts Claude gets at the start, from every plugin. */
  start: (source?: string) => Promise<string>;
  /** An instance answers; gives what Claude is told after it. */
  answer: (
    at: Instance,
    says: Says,
    changes?: Record<string, unknown>,
  ) => Promise<string | null>;
  /** The person chose, and Claude passes it on; gives what Claude is told. */
  choose: (at: Instance, says: Says) => Promise<string | null>;
  /** The turn ends; gives why Claude may not end it, by plugin. */
  stop: (turn: string, active?: boolean) => Promise<(string | null)[]>;
  /** The person writes; gives what Claude is told, by plugin. */
  prompt: (text?: string) => Promise<(string | null)[]>;
  /** The file the plugins share, or `null`. */
  file: () => Promise<SessionSharing | null>;
  /** The home folder's `.claude/jeeves`. */
  jeevesDir: string;
  /** Changes the environment of the hooks to come. */
  env: (env: HookEnv) => void;
  /** Changes what every hook's input to come holds. */
  input: (changes: Record<string, unknown>) => void;
  /** Removes everything. */
  remove: () => Promise<void>;
}

/**
 * Starts nothing yet: a home folder and the plugins.
 *
 * @param instances - The instances whose plugins are installed.
 * @param env - The hooks' environment; somebody is there unless it says so.
 * @param cwd - The session's folder.
 * @param more - What else the hooks run with, read at each run.
 * @returns The session.
 */
export const sharingSession = async (
  instances: readonly Instance[] = [A],
  env: HookEnv = {},
  cwd = '/home/ann/work',
  more: Partial<HookRun> = {},
): Promise<SharingSession> => {
  const first = await tempPlugin({ instance: instances[0] });
  const plugins = new Map<string, TempPlugin>();
  for (const at of instances) {
    const hooksDir = join(dirname(dirname(first.hooksDir)), at.plugin, 'hooks');
    await cp(dirname(first.hooksDir), dirname(hooksDir), { recursive: true });
    await writeFile(join(hooksDir, 'instance.json'), JSON.stringify(at));
    plugins.set(at.plugin, { ...first, hooksDir });
  }
  const jeevesDir = join(first.home, '.claude', 'jeeves');
  let environment: HookEnv = { CLAUDE_CODE_SESSION_ATTENDED: '1', ...env };
  let always: Record<string, unknown> = { cwd };
  const hook: SharingSession['hook'] = (at, event, input, changes = {}) =>
    runHook(
      event,
      hookRun(
        plugins.get(at.plugin) ?? first,
        stdinOf(input, { ...always, ...changes }),
        { env: environment, ...more },
      ),
    );
  const each = async (
    run: (at: Instance) => Promise<string | null | undefined>,
  ) => {
    const texts: (string | null)[] = [];
    for (const at of instances) texts.push((await run(at)) ?? null);
    return texts;
  };
  const told = (output: HookOutput | null) =>
    output?.hookSpecificOutput?.additionalContext;
  const answer: SharingSession['answer'] = async (
    at,
    {
      sharing,
      level = null,
      tell = false,
      ticket = sharing === 'on' ? 'ticket-1' : undefined,
    },
    changes = {},
  ) =>
    told(
      await hook(at, 'post-tool-use', hookInputs.postToolUseMcp, {
        tool_name: sharingTool(at),
        tool_input: { session: SESSION_ID },
        tool_response: sharingResponse(at, { sharing, level, tell, ticket }),
        ...changes,
      }),
    ) ?? null;
  return {
    hook,
    answer,
    choose: (at, says) =>
      answer(at, says, {
        tool_input: {
          session: SESSION_ID,
          set: { sharing: says.sharing, level: says.level },
        },
      }),
    jeevesDir,
    remove: first.remove,
    env: (next) => {
      environment = { ...environment, ...next };
    },
    input: (changes) => {
      always = { ...always, ...changes };
    },
    start: async (source = 'startup') =>
      (
        await each(async (at) =>
          told(
            await hook(at, 'session-start', hookInputs.sessionStart, {
              source,
            }),
          ),
        )
      ).join('\n\n'),
    stop: (turn, active = false) =>
      each(
        async (at) =>
          (
            await hook(at, 'stop-sharing', hookInputs.stop, {
              prompt_id: turn,
              stop_hook_active: active,
            })
          )?.reason,
      ),
    prompt: (text = 'And now the tests, please.') =>
      each(async (at) =>
        told(
          await hook(at, 'user-prompt-submit', hookInputs.userPromptSubmit, {
            prompt: text,
          }),
        ),
      ),
    file: async () => {
      const path = join(jeevesDir, 'sessions', `${SESSION_ID}.json`);
      const text = await readFile(path, 'utf8').catch(() => null);
      return text === null
        ? null
        : sessionSharingSchema.parse(JSON.parse(text));
    },
  };
};

/**
 * An answer of `server_sharing` as a hook gets it.
 *
 * @param at - The instance.
 * @param says - What it says.
 * @returns The tool's response.
 */
export const sharingResponse = (at: Instance, says: object): unknown => ({
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        instance: at.displayName,
        publicUrl: at.publicUrl,
        ...says,
      }),
    },
  ],
});

/**
 * Writes a file into the home folder's `.claude/jeeves`.
 *
 * @param session - The session.
 * @param path - Its path there.
 * @param text - Its text.
 * @returns The full path.
 */
export const jeevesFile = async (
  session: SharingSession,
  path: string,
  text = '',
): Promise<string> => {
  const full = join(session.jeevesDir, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, text);
  return full;
};
