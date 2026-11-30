/**
 * The one probe of another service's JSON endpoint, shared by the system
 * status (`systemStatus`, Decision 76) and the `/status` background service
 * check: a GET within {@link PROBE_TIMEOUT_MS}, where any answer with a JSON
 * object body counts and anything else is a problem text.
 *
 * @packageDocumentation
 */

/** Budget for each probe. */
export const PROBE_TIMEOUT_MS = 3000;

/** A fetch, injectable for tests. */
export type Fetch = typeof fetch;

/** What a probe got: a JSON body and its HTTP status, or why not. */
export type Probe =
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
 *
 * @param fetchFn - The fetch to probe with.
 * @param baseOf - The service's base URL (may throw).
 * @param path - The endpoint, e.g. `/status`.
 * @returns What the probe got.
 */
export async function probe(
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

/** A downstream service as `/status` reports it. */
export interface ServiceStatus {
  url: string;
  reachable: boolean;
  version?: string;
}

/**
 * Whether a service answers: its `/status`, else its `/health`, counts when
 * it is a 2xx with a JSON object body; the version is taken from that body.
 *
 * @param fetchFn - The fetch to probe with.
 * @param url - The service's base URL.
 * @returns The service's status.
 */
export async function checkService(
  fetchFn: Fetch,
  url: string,
): Promise<ServiceStatus> {
  for (const endpoint of ['/status', '/health']) {
    const result = await probe(fetchFn, () => url, endpoint);
    if (result.ok && result.status < 300) {
      const { version } = result.body;
      return {
        url,
        reachable: true,
        ...(typeof version === 'string' ? { version } : {}),
      };
    }
  }
  return { url, reachable: false };
}
