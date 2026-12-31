/**
 * Search API route — proxies to jeeves-watcher (through its SDK) for semantic search.
 *
 * Handles: POST /api/search, GET /api/search/facets.
 * Insider-only. Results filtered by insider's scope.
 *
 * @packageDocumentation
 */

import { stat } from 'node:fs/promises';

import {
  capArg,
  InvalidRequest,
  WatcherUnavailable,
} from '../../api/errors.js';
import { type HandlersFor, ok } from '../../api/handlerTypes.js';
import { addressesFor } from '../../auth/listedRoots.js';
import { canAccessResolved } from '../../auth/resolvedScope.js';
import { getConfig } from '../../config/index.js';
import {
  WATCHER_TIMEOUT_MS,
  watcherAnswered,
  watcherClient,
} from '../../services/watcher.js';
import { getRoots, urlPathToFs } from '../../util/platform.js';
import { hasTempSiblingName } from '../../util/tempSibling.js';
import { requireInsider } from './scopeGuard.js';

/** The facets manifest, as the watcher sends it. */
type SearchFacets = Awaited<
  ReturnType<ReturnType<typeof watcherClient>['listFacets']>
>;

/**
 * The `SERVER_WATCHER_UNAVAILABLE` error for a failed watcher call. When
 * the watcher answered (or the SDK refused the request), the message names
 * the call and gives the SDK's message; when it wasn't reached, only that.
 * The SDK error is the `cause` (logged, never sent).
 *
 * @param call - The call, for the message (`search`, `facets`).
 * @param err - What the call threw.
 * @returns The error to throw.
 */
export function watcherFailure(call: string, err: unknown): Error {
  const message = !watcherAnswered(err)
    ? 'Watcher unreachable'
    : `Watcher ${call} failed: ${capArg(err.message)}`;
  return Object.assign(new WatcherUnavailable(message), { cause: err });
}

interface WatcherResult {
  id: string;
  score: number;
  payload: {
    file_path?: string;
    chunk_text?: string;
    chunk_index?: number;
    total_chunks?: number;
    domains?: string[];
    title?: string;
    author?: string;
    participants?: string;
    content_hash?: string;
    [key: string]: unknown;
  };
}

interface GroupedResult {
  filePath: string;
  browsePath: string;
  fileName: string;
  bestScore: number;
  mtime?: string;
  domains: string[];
  title?: string;
  author?: string;
  participants?: string;
  metadata: Record<string, unknown>;
  chunks: {
    text: string;
    index: number;
    score: number;
  }[];
}

/** How long a fetched facets manifest is served from cache. */
const FACETS_CACHE_TTL_MS = 60_000;

/**
 * The search handlers: `search` (scope-filtered, grouped by file) and
 * `searchFacets` (the watcher's facets manifest, cached for a minute with
 * one fetch in flight).
 *
 * @returns The handlers (each call has its own facets cache).
 */
export function createSearchHandlers(): HandlersFor<'search' | 'searchFacets'> {
  let facetsCache: { data: SearchFacets; fetchedAt: number } | null = null;
  let facetsFetchPromise: Promise<SearchFacets> | null = null;

  return {
    search: async ({ body }, request) => {
      // Insider-only
      requireInsider(request);

      const config = getConfig();

      const { query, limit = 20, filter } = body;
      // The catalog admits an empty string.
      if (!query) throw new InvalidRequest('query is required');

      const scopes = request.scopes ?? [];
      const roots = getRoots(config.roots);
      const addressOf = addressesFor(roots, scopes);

      // Over-fetch to account for scope filtering
      const fetchLimit = Math.min(limit * 5, 200);

      let rawResults: WatcherResult[];
      try {
        rawResults = await watcherClient(WATCHER_TIMEOUT_MS.search).search({
          query,
          limit: fetchLimit,
          filter,
        });
      } catch (err) {
        throw watcherFailure('search', err);
      }

      // Filter by insider scope and map paths
      const permitted: (WatcherResult & { browsePath: string })[] = [];
      for (const r of rawResults) {
        const fp = r.payload.file_path;
        if (!fp) continue;

        // A hit under no root has no URL: its raw path could read as
        // another root's id, so it is never shown.
        const urlPath = addressOf(fp);
        if (urlPath === null) continue;
        const browsePath = urlPath.replace(/^\//, '');

        // Check insider scope
        // Same matcher as content routes (dot paths, explicit overrides).
        if (!canAccessResolved(urlPath, scopes, () => roots)) continue;
        // Never a temporary sibling, whatever a watcher indexed (Decision 118).
        if (hasTempSiblingName(urlPath)) continue;

        permitted.push({ ...r, browsePath });
      }

      // Group by file path, take top `limit` files
      const fileMap = new Map<string, GroupedResult>();
      for (const r of permitted) {
        const key = r.browsePath;
        let group = fileMap.get(key);
        if (!group) {
          const parts = key.split('/');
          // Extract all non-internal payload fields as metadata
          const meta: Record<string, unknown> = {};
          const internalKeys = new Set([
            'file_path',
            'chunk_text',
            'chunk_index',
            'total_chunks',
            'content_hash',
            'embedded_at',
          ]);
          for (const [k, v] of Object.entries(r.payload)) {
            if (internalKeys.has(k) || v == null || v === '') continue;
            // Normalize singular 'domain' to 'domains' array to match facet field name
            if (k === 'domain') {
              meta.domains = Array.isArray(v) ? v : [v];
            } else {
              meta[k] = v;
            }
          }
          group = {
            filePath: r.payload.file_path ?? key,
            browsePath: key,
            fileName: parts[parts.length - 1],
            bestScore: r.score,
            domains: Array.isArray(r.payload.domains)
              ? r.payload.domains
              : r.payload.domain
                ? [r.payload.domain as string]
                : [],
            title: r.payload.title,
            author: r.payload.author,
            participants: r.payload.participants,
            metadata: meta,
            chunks: [],
          };
          fileMap.set(key, group);
        }
        if (r.score > group.bestScore) group.bestScore = r.score;
        group.chunks.push({
          text: r.payload.chunk_text ?? '',
          index: r.payload.chunk_index ?? 0,
          score: r.score,
        });
      }

      // Sort by best score, limit
      const grouped = [...fileMap.values()]
        .sort((a, b) => b.bestScore - a.bestScore)
        .slice(0, limit);

      // Sort chunks within each group by index, and fetch mtime
      await Promise.all(
        grouped.map(async (g) => {
          g.chunks.sort((a, b) => a.index - b.index);
          const fsPath = urlPathToFs(g.browsePath, roots);
          if (fsPath) {
            try {
              const s = await stat(fsPath);
              g.mtime = s.mtime.toISOString();
            } catch {
              /* file may not be accessible */
            }
          }
        }),
      );

      // Extract distinct metadata values for filter chips
      const metadata = {
        domains: [
          ...new Set(grouped.flatMap((g) => g.domains).filter(Boolean)),
        ],
        authors: [...new Set(grouped.map((g) => g.author).filter(Boolean))],
        participants: [
          ...new Set(
            grouped.flatMap((g) => {
              try {
                const p = JSON.parse(g.participants ?? '[]') as string[];
                return Array.isArray(p) ? p : [];
              } catch {
                return g.participants ? [g.participants] : [];
              }
            }),
          ),
        ].filter(Boolean),
      };

      return ok({ results: grouped, metadata });
    },
    searchFacets: async (_input, request) => {
      requireInsider(request);

      // Return cached if fresh
      if (
        facetsCache &&
        Date.now() - facetsCache.fetchedAt < FACETS_CACHE_TTL_MS
      ) {
        return ok(facetsCache.data);
      }

      try {
        // Guard against cache stampede: reuse in-flight fetch
        facetsFetchPromise ??= (async () => {
          const data = await watcherClient(
            WATCHER_TIMEOUT_MS.facets,
          ).listFacets({});
          facetsCache = { data, fetchedAt: Date.now() };
          return data;
        })().finally(() => {
          facetsFetchPromise = null;
        });

        const data = await facetsFetchPromise;
        return ok(data);
      } catch (err) {
        throw watcherFailure('facets', err);
      }
    },
  };
}
