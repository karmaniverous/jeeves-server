/**
 * The `SessionStart` hook of `jeeves-admin` (server spec 3.22 Design 10): in a cloud session, installs the jeeves-tools the plugin carries unless that version is there; on a person's computer, installs nothing and says what is wrong, with the command that fixes it. In both, tells Claude which jeeves-tools the session has, or why it has none, and compares the plugin with the one the instance serves. Reads `PATH`; may run `npm`; sends one request to the instance.
 *
 * @packageDocumentation
 */

import { join } from 'node:path';

import {
  type AdminInstanceFile,
  adminInstanceFileSchema,
} from '../contracts/instanceFile.js';
import { readInstanceFile, readPluginVersion } from '../hooks/instance.js';
import {
  isCloud,
  meetsMinimum,
  MIN_TOOLS_NODE,
  OWN_NODE_ENV,
  ownNodeFailure,
} from '../hooks/nodeVersion.js';
import { contextOutput } from '../hooks/output.js';
import { fetchStatus, type ServerStatus } from '../hooks/status.js';
import { findCopies, type ToolsCopy } from './copies.js';
import type { AdminContext, AdminHook } from './run.js';
import { runOn, runOnCommand } from './runsOn.js';
import { fill } from './text.js';

/** The jeeves-tools a plugin carries. */
interface Carried {
  version: string;
  /** Its package file's path in the installed plugin. */
  file: string;
}

/**
 * A copy's version, for a message.
 *
 * @param copy - The copy.
 * @returns Its version in words.
 */
const versionText = ({ version }: ToolsCopy): string =>
  version === null ? 'a version that could not be read' : `version ${version}`;

/**
 * An `npm` command on the global installs.
 *
 * @param verb - `install` or `uninstall`.
 * @param what - The package file's path, or the package.
 * @param prefix - The global prefix to act on, when it isn't npm's own.
 * @returns The command.
 */
const npmGlobal = (
  verb: 'install' | 'uninstall',
  what: string,
  prefix: string | null = null,
): string =>
  `npm ${verb} -g${prefix === null ? '' : ` --prefix "${prefix}"`} "${what}"`;

/**
 * The jeeves-tools a shell runs.
 *
 * @param context - The hook's context.
 * @returns The first copy on `PATH`, if any.
 */
const firstCopy = async ({
  env,
  platform,
}: AdminContext): Promise<ToolsCopy | undefined> =>
  (await findCopies(env.PATH ?? '', platform)).at(0);

/**
 * Why the carried version isn't ready, and which copy runs instead.
 *
 * @param why - The reason.
 * @param there - The jeeves-tools a shell runs, if any.
 * @returns What to tell Claude.
 */
const notReady = (why: string, there: ToolsCopy | undefined): string =>
  there === undefined
    ? why
    : `${why}\n\n${fill('copyThere', { path: there.path, found: versionText(there) })}`;

/**
 * That the carried version is ready and, in a cloud session, how to sign in to
 * AWS there: the sign-in jeeves-tools starts or names needs a terminal or a
 * browser on the same machine.
 *
 * @param env - The hook's environment.
 * @param version - The carried version.
 * @returns What to tell Claude.
 */
const readyNote = (env: AdminContext['env'], version: string): string =>
  isCloud(env)
    ? `${fill('ready', { version })}\n\n${fill('signInCloud', {})}`
    : fill('ready', { version });

/**
 * In a cloud session: the carried version is there, or is installed. Where the
 * session's `node` is too old for it, its command is made to run on the hooks'
 * own Node, which runs this hook.
 *
 * @param context - The hook's context.
 * @param carried - The jeeves-tools the plugin carries.
 * @returns What to tell Claude.
 */
const cloudNote = async (
  context: AdminContext,
  { version, file }: Carried,
): Promise<string> => {
  const { env, nodeVersion, install } = context;
  const ownNode = env[OWN_NODE_ENV];
  const failed = (reason: string, now: ToolsCopy | undefined): string => {
    const command = npmGlobal('install', file);
    return notReady(
      fill('installFailed', {
        version,
        reason,
        command:
          ownNode === undefined
            ? command
            : `${command} && ${runOnCommand(ownNode)}`,
      }),
      now,
    );
  };
  const ready = async (copy: ToolsCopy): Promise<string> => {
    const reason =
      ownNode === undefined ? null : await runOn(copy.path, ownNode);
    return reason === null ? readyNote(env, version) : failed(reason, copy);
  };
  const there = await firstCopy(context);
  if (!meetsMinimum(nodeVersion, MIN_TOOLS_NODE))
    return notReady(
      fill('nodeCloud', {
        version,
        min: MIN_TOOLS_NODE,
        node: nodeVersion,
        reason: ownNodeFailure(env),
      }),
      there,
    );
  if (there?.version === version) return ready(there);
  const reason = await install(file, env);
  const now = await firstCopy(context);
  if (reason !== null) return failed(reason, now);
  if (now?.version === version) return ready(now);
  const found =
    now === undefined
      ? 'not on `PATH`'
      : `another copy, \`${now.path}\` (${versionText(now)})`;
  return fill('installShadowed', { version, found });
};

/**
 * What to do about a copy that shouldn't stay.
 *
 * @param copy - The copy.
 * @returns The finding, with the command that removes it where npm can.
 */
const extraFinding = (copy: ToolsCopy): string => {
  const values = { path: copy.path, found: versionText(copy) };
  return copy.prefix === null
    ? fill('copyExtraManual', values)
    : fill('copyExtra', {
        ...values,
        command: npmGlobal(
          'uninstall',
          '@karmaniverous/jeeves-tools',
          copy.prefix,
        ),
      });
};

/**
 * On a person's computer: whether the carried version is ready, and what is
 * wrong with the jeeves-tools there. One copy stays: the first of the plugin's
 * version, else the first that npm can replace; the others go. A copy is
 * replaced or removed under its own npm prefix, since the `npm` a shell runs
 * may belong to another Node version.
 *
 * @param context - The hook's context.
 * @param carried - The jeeves-tools the plugin carries.
 * @returns What to tell Claude.
 */
const localNote = async (
  { env, platform, nodeVersion }: AdminContext,
  { version, file }: Carried,
): Promise<string> => {
  const copies = await findCopies(env.PATH ?? '', platform);
  const kept =
    copies.find((copy) => copy.version === version) ??
    copies.find((copy) => copy.prefix !== null);
  // Removals first: npm won't install over a command that isn't its own.
  const findings = copies.filter((copy) => copy !== kept).map(extraFinding);
  if (kept === undefined)
    findings.push(
      fill('copyMissing', { version, command: npmGlobal('install', file) }),
    );
  else if (kept.version !== version)
    findings.push(
      fill('copyOther', {
        path: kept.path,
        found: versionText(kept),
        version,
        command: npmGlobal('install', file, kept.prefix),
      }),
    );
  const nodeFits = meetsMinimum(nodeVersion, MIN_TOOLS_NODE);
  if (!nodeFits)
    findings.unshift(
      fill('nodeLocal', { min: MIN_TOOLS_NODE, version: nodeVersion }),
    );
  const first = copies.at(0);
  const state =
    nodeFits && first?.version === version
      ? fill('ready', { version })
      : notReady(fill('notReadyLocal', { version }), first);
  return findings.length === 0
    ? state
    : `${state}\n\n${fill('local', { findings: findings.join('\n') })}`;
};

/**
 * The update notice.
 *
 * @param status - The instance's status, or `null` when it can't be reached.
 * @param instance - The plugin's instance file.
 * @param version - The plugin's version, or `null` when it has none.
 * @returns What to tell Claude, or `null` when the instance offers this
 *   version, or no `jeeves-admin`.
 */
const updateNote = (
  status: ServerStatus | null,
  instance: AdminInstanceFile,
  version: string | null,
): string | null => {
  const served = status?.claude?.admin;
  if (served === undefined || version === null || served.version === version)
    return null;
  const note = fill('update', {
    name: instance.displayName,
    installed: version,
    served: served.version,
    url: instance.publicUrl,
  });
  const policy = served.tools.policyVersion;
  const own = instance.tools.policyVersion;
  return policy === undefined || own === undefined || policy <= own
    ? note
    : `${note} ${fill('updatePolicy', { served: String(policy), installed: String(own) })}`;
};

/**
 * After a compaction, which can drop what the session's start said: which
 * version is ready. Installs nothing, and repeats no problem.
 *
 * @param context - The hook's context.
 * @param carried - The jeeves-tools the plugin carries.
 * @returns What to tell Claude, or `null` when that version isn't ready.
 */
const compactNote = async (
  context: AdminContext,
  { version }: Carried,
): Promise<string | null> =>
  meetsMinimum(context.nodeVersion, MIN_TOOLS_NODE) &&
  (await firstCopy(context))?.version === version
    ? readyNote(context.env, version)
    : null;

/**
 * Tells Claude which jeeves-tools the session has, whenever one starts,
 * resumes, is cleared or is compacted. Except on compaction, which changes
 * neither, it first installs or checks it, and compares the plugin's version:
 * a resumed cloud session can get a fresh container.
 *
 * @param context - The hook's context.
 * @returns What Claude should know.
 */
export const startHook: AdminHook = async (context) => {
  const { input, env, hooksDir } = context;
  const instance = await readInstanceFile(hooksDir, adminInstanceFileSchema);
  if (instance === null) return null;
  const { version, file } = instance.tools;
  const carried = { version, file: join(hooksDir, '..', 'tools', file) };
  const [tools, update] =
    input.source === 'compact'
      ? [await compactNote(context, carried), null]
      : await Promise.all([
          (isCloud(env) ? cloudNote : localNote)(context, carried),
          Promise.all([
            fetchStatus(instance.publicUrl, context.fetch),
            readPluginVersion(hooksDir),
          ]).then(([status, own]) => updateNote(status, instance, own)),
        ]);
  if (tools === null) return null;
  const notes = [tools, fill('asked', {}), update];
  return contextOutput(
    'SessionStart',
    notes.filter((note) => note !== null).join('\n\n'),
  );
};
