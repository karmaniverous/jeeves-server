/**
 * The `SessionStart` hook of `jeeves-admin` (server spec 3.22 Design 10): in a cloud session, installs the jeeves-tools the plugin carries unless that version is there; on a person's computer, installs nothing and says what is wrong, with the command that fixes it. In both, compares the plugin with the one the instance serves. Reads `PATH`; may run `npm`; sends one request to the instance.
 *
 * @packageDocumentation
 */

import { join } from 'node:path';

import {
  type AdminInstanceFile,
  adminInstanceFileSchema,
} from '../contracts/instanceFile.js';
import { readInstanceFile, readPluginVersion } from '../hooks/instance.js';
import { isCloud, meetsMinimum } from '../hooks/nodeVersion.js';
import { contextOutput } from '../hooks/output.js';
import { fetchStatus, type ServerStatus } from '../hooks/status.js';
import { findCopies, type ToolsCopy } from './copies.js';
import type { AdminContext, AdminHook } from './run.js';
import { fill } from './text.js';

/**
 * The oldest Node jeeves-tools runs on, its `engines.node`. Higher than the
 * other plugins' hooks need.
 */
export const MIN_TOOLS_NODE = '24.22.2';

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
 * In a cloud session: the carried version is there, or is installed.
 *
 * @param context - The hook's context.
 * @param carried - The jeeves-tools the plugin carries.
 * @returns What to tell Claude, or `null` when it was there already.
 */
const cloudNote = async (
  { env, platform, nodeVersion, install }: AdminContext,
  { version, file }: Carried,
): Promise<string | null> => {
  const first = async () => (await findCopies(env.PATH ?? '', platform)).at(0);
  if ((await first())?.version === version) return null;
  if (!meetsMinimum(nodeVersion, MIN_TOOLS_NODE))
    return fill('nodeCloud', { min: MIN_TOOLS_NODE, version: nodeVersion });
  const reason = await install(file, env);
  if (reason !== null)
    return fill('installFailed', {
      version,
      reason,
      command: npmGlobal('install', file),
    });
  const now = await first();
  if (now?.version === version) return fill('installReady', { version });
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
 * On a person's computer: what is wrong with the jeeves-tools there. One copy
 * stays: the first of the plugin's version, else the first that npm can
 * replace; the others go. A copy is replaced or removed under its own npm
 * prefix, since the `npm` a shell runs may belong to another Node version.
 *
 * @param context - The hook's context.
 * @param carried - The jeeves-tools the plugin carries.
 * @returns What to tell Claude, or `null` with one copy, of that version.
 */
const localNote = async (
  { env, platform, nodeVersion }: AdminContext,
  { version, file }: Carried,
): Promise<string | null> => {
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
  if (findings.length === 0) return null;
  if (!meetsMinimum(nodeVersion, MIN_TOOLS_NODE))
    findings.unshift(
      fill('nodeLocal', { min: MIN_TOOLS_NODE, version: nodeVersion }),
    );
  return fill('local', { version, findings: findings.join('\n') });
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
 * Checks jeeves-tools and the plugin's version, whenever a session starts or
 * resumes: a resumed cloud session can get a fresh container. Not on
 * compaction, which changes neither.
 *
 * @param context - The hook's context.
 * @returns What Claude should know; nothing when all is well.
 */
export const startHook: AdminHook = async (context) => {
  const { input, env, hooksDir } = context;
  if (input.source === 'compact') return null;
  const instance = await readInstanceFile(hooksDir, adminInstanceFileSchema);
  if (instance === null) return null;
  const { version, file } = instance.tools;
  const carried = { version, file: join(hooksDir, '..', 'tools', file) };
  const [tools, status, own] = await Promise.all([
    (isCloud(env) ? cloudNote : localNote)(context, carried),
    fetchStatus(instance.publicUrl, context.fetch),
    readPluginVersion(hooksDir),
  ]);
  const notes = [tools, updateNote(status, instance, own)].filter(
    (note) => note !== null,
  );
  return notes.length === 0
    ? null
    : contextOutput('SessionStart', notes.join('\n\n'));
};
