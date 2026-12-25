/**
 * The `SessionStart` status check (Claude plugin spec §4.6, Decisions 6, 40): `GET <instance>/status`, public and within two seconds, then a line when the server's version is outside the plugin's range and a once-per-session notice when the instance serves a different version of the plugin. Sends one request; silent on any failure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import type { InstanceFile } from '../contracts/instanceFile.js';
import type { HookFetch } from './context.js';
import { inRange } from './semverRange.js';
import { fill } from './text.js';

/** How long the check waits for the instance. */
export const STATUS_TIMEOUT_MS = 2000;

/** The parts of `/status` the check reads; anything else may be there. */
const statusSchema = z.looseObject({
  version: z.string().optional(),
  claude: z
    .looseObject({
      plugin: z.looseObject({ name: z.string(), version: z.string() }),
      /** Where the instance offers `jeeves-admin`; read by its hooks alone. */
      admin: z
        .looseObject({
          version: z.string(),
          tools: z.looseObject({ policyVersion: z.number().optional() }),
        })
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
});

/** What the check read. */
export type ServerStatus = z.infer<typeof statusSchema>;

/**
 * Reads the instance's status.
 *
 * @param publicUrl - The instance's URL.
 * @param fetchImpl - Sends the request.
 * @param timeoutMs - How long to wait.
 * @returns The status, or `null` when it couldn't be read in time.
 */
export const fetchStatus = async (
  publicUrl: string,
  fetchImpl: HookFetch,
  timeoutMs = STATUS_TIMEOUT_MS,
): Promise<ServerStatus | null> => {
  try {
    const response = await fetchImpl(`${publicUrl}/status`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const parsed = statusSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

/** The plugin's side of the check. */
export interface StatusCheck {
  instance: InstanceFile;
  /** This copy's version, from its manifest; `null` when it has none. */
  version: string | null;
  /** A cloud session: the plugin came from a claude.ai upload. */
  remote: boolean;
}

/**
 * What the status says to Claude: the range line and the update notice,
 * each only when it applies.
 *
 * @param status - The instance's status.
 * @param check - The plugin's side.
 * @returns The texts, none when all is well.
 */
export const statusNotes = (
  status: ServerStatus,
  { instance, version, remote }: StatusCheck,
): string[] => {
  const notes: string[] = [];
  if (
    status.version !== undefined &&
    inRange(status.version, instance.serverRange) === false
  )
    notes.push(
      fill('serverRange', {
        name: instance.displayName,
        server: status.version,
        range: instance.serverRange,
      }),
    );
  const served = status.claude?.plugin;
  if (
    version !== null &&
    served?.name === instance.plugin &&
    served.version !== version
  )
    notes.push(
      fill(remote ? 'updateCloud' : 'updateLocal', {
        plugin: instance.plugin,
        installed: version,
        served: served.version,
        name: instance.displayName,
        url: instance.publicUrl,
      }),
    );
  return notes;
};
