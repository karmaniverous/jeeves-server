/**
 * The system status (`systemStatus`, Decision 76, #325): every part of the
 * Jeeves instance checked in parallel, each within {@link PROBE_TIMEOUT_MS}.
 * The Jeeves services answer their standard `/status` (`healthy`,
 * `degraded`, `unhealthy`); the watcher's also tells indexing health and
 * whether it can read the Qdrant collection; the OpenClaw gateway answers
 * `/readyz`.
 *
 * @packageDocumentation
 */

import { getServiceUrl } from '@karmaniverous/jeeves';
import type { ServerResponse } from '@karmaniverous/jeeves-server-core';

import { packageVersion } from '../util/packageVersion.js';

/** The `systemStatus` reply. */
export type SystemStatus = ServerResponse<'systemStatus'>;

/** One component of it. */
export type ComponentStatus = SystemStatus['components'][number];

/** Budget for each probe. */
export const PROBE_TIMEOUT_MS = 3000;

/** The gateway's URL when core's config names none. */
export const DEFAULT_OPENCLAW_URL = 'http://127.0.0.1:18789';

/** A fetch, injectable for tests. */
export type Fetch = typeof fetch;

/** What a probe got: a JSON body and its HTTP status, or why not. */
type Probe =
  | { ok: true; status: number; body: Record<string, unknown> }
  | { ok: false; problem: string };

/** A URL's origin for a problem text, or the URL itself when it has none. */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

/**
 * GET a JSON endpoint within the budget. Any answer with a JSON object body
 * counts (an unready gateway answers 503 with one). The base URL is resolved
 * here, so a service core can't resolve is only that component's problem.
 */
async function probe(
  fetchFn: Fetch,
  baseOf: () => string,
  path: string,
): Promise<Probe> {
  let base: string;
  try {
    base = baseOf();
  } catch (error) {
    return {
      ok: false,
      problem: `No URL configured: ${(error as Error).message}`,
    };
  }
  try {
    const res = await fetchFn(`${base}${path}`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as unknown;
    if (body === null || typeof body !== 'object' || Array.isArray(body))
      return { ok: false, problem: `Answered HTTP ${String(res.status)}` };
    return {
      ok: true,
      status: res.status,
      body: body as Record<string, unknown>,
    };
  } catch {
    return { ok: false, problem: `Not reachable at ${originOf(base)}` };
  }
}

/** The URL core resolves for a service, or `fallback` when it names none. */
function serviceUrl(name: string, fallback?: string): string {
  try {
    return getServiceUrl(name);
  } catch (error) {
    if (fallback) return fallback;
    throw error;
  }
}

/** A Jeeves service's component from its `/status`. */
function fromJeevesStatus(
  name: ComponentStatus['name'],
  result: Probe,
): ComponentStatus {
  if (!result.ok) return { name, state: 'down', problems: [result.problem] };
  const { body } = result;
  const version = typeof body.version === 'string' ? body.version : undefined;
  const health = (body.health ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  if (result.status >= 400)
    problems.push(`Answered HTTP ${String(result.status)}`);
  if (typeof health.error === 'string') problems.push(health.error);

  const embedding = health.embedding as
    { state?: unknown; failingSince?: unknown } | undefined;
  const failingSince =
    embedding?.state === 'failing' && typeof embedding.failingSince === 'string'
      ? embedding.failingSince
      : undefined;
  if (embedding?.state === 'failing') problems.push('Indexing is failing');
  const tripped = (health.vcs as { trippedRoots?: unknown } | undefined)
    ?.trippedRoots;
  if (typeof tripped === 'number' && tripped > 0)
    problems.push(`Version tracking stopped on ${String(tripped)} root(s)`);

  const state: ComponentStatus['state'] =
    result.status >= 400 || body.status === 'unhealthy'
      ? 'down'
      : body.status === 'degraded' || problems.length
        ? 'degraded'
        : 'up';
  if (state !== 'up' && !problems.length)
    problems.push(`Reports ${String(body.status)}`);
  return {
    name,
    state,
    ...(version ? { version } : {}),
    problems,
    ...(failingSince ? { failingSince } : {}),
  };
}

/** Qdrant, as the watcher reports reading its collection. */
function qdrantFrom(watcher: Probe): ComponentStatus {
  if (!watcher.ok || watcher.status >= 400)
    return {
      name: 'qdrant',
      state: 'unknown',
      problems: ['jeeves-watcher, which reports it, is down'],
    };
  const health = (watcher.body.health ?? {}) as Record<string, unknown>;
  return health.collection
    ? { name: 'qdrant', state: 'up', problems: [] }
    : {
        name: 'qdrant',
        state: 'down',
        problems: ['jeeves-watcher cannot read its Qdrant collection'],
      };
}

/** The OpenClaw gateway from `/readyz`. */
function openclawFrom(result: Probe): ComponentStatus {
  if (!result.ok)
    return { name: 'openclaw', state: 'down', problems: [result.problem] };
  const { ready, failing } = result.body;
  if (ready === true) return { name: 'openclaw', state: 'up', problems: [] };
  if (ready !== false)
    return {
      name: 'openclaw',
      state: 'down',
      problems: [`Answered HTTP ${String(result.status)}`],
    };
  const named = Array.isArray(failing)
    ? failing.map((item) =>
        typeof item === 'string' ? item : JSON.stringify(item),
      )
    : [];
  return {
    name: 'openclaw',
    state: 'degraded',
    problems: named.length
      ? named.map((item) => `Not ready: ${item}`)
      : ['Not ready'],
  };
}

/**
 * Check every component now.
 *
 * @param fetchFn - The fetch to probe with.
 * @returns The system status.
 */
export async function checkSystem(
  fetchFn: Fetch = fetch,
): Promise<SystemStatus> {
  const [watcher, runner, meta, openclaw] = await Promise.all([
    probe(fetchFn, () => serviceUrl('watcher'), '/status'),
    probe(fetchFn, () => serviceUrl('runner'), '/status'),
    probe(fetchFn, () => serviceUrl('meta'), '/status'),
    probe(
      fetchFn,
      () => serviceUrl('openclaw', DEFAULT_OPENCLAW_URL),
      '/readyz',
    ),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    components: [
      // Always up: it is answering this request.
      { name: 'server', state: 'up', version: packageVersion, problems: [] },
      fromJeevesStatus('watcher', watcher),
      qdrantFrom(watcher),
      fromJeevesStatus('runner', runner),
      fromJeevesStatus('meta', meta),
      openclawFrom(openclaw),
    ],
  };
}
