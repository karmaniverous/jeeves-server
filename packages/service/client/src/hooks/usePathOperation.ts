/**
 * One file or folder operation in the web UI (Decision 44): `review` asks the server for the `dryRun` preview (every check runs, nothing changes), `confirm` runs it with `userConfirmed: true` after the user agreed, and a 409 offers the first free name the server reports missing (`linkInfo`). Calls the API.
 */
import type { PathOperationPreview } from '@karmaniverous/jeeves-server-core';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';
import { useCallback, useState } from 'react';

import {
  freeNameCandidates,
  joinPath,
  parentOf,
  type PathOperation,
} from '@/lib/pathOperations';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** Where a copy, move or rename puts the entry. */
export interface OperationTarget {
  /** Destination folder's browse path (copy, move; no leading slash). */
  folder: string;
  /** The entry's name there. */
  name: string;
}

/**
 * Call the operation's route.
 *
 * @param operation - The operation.
 * @param source - The entry's browse path (no leading slash).
 * @param target - Where it goes (not for a delete).
 * @param flags - `dryRun` or `userConfirmed`.
 * @returns The route's answer.
 */
function callOperation(
  operation: PathOperation,
  source: string,
  target: OperationTarget,
  flags: { dryRun: true } | { userConfirmed: true },
) {
  const base = { '*': source, ...flags };
  const to = { destination: `/${target.folder}`, name: target.name };
  switch (operation) {
    case 'delete':
      return server.pathDelete(base);
    case 'copy':
      return server.pathCopy({ ...base, ...to });
    case 'move':
      return server.pathMove({ ...base, ...to });
    case 'rename':
      return server.pathRename({ ...base, name: target.name });
  }
}

/**
 * The first name in a folder the server reports free.
 *
 * @param folder - The folder.
 * @param name - The taken name.
 * @returns A free name, or null when none of the candidates is.
 */
async function firstFreeName(
  folder: string,
  name: string,
): Promise<string | null> {
  for (const candidate of freeNameCandidates(name)) {
    const info = await server.linkInfo({ '*': joinPath(folder, candidate) });
    if (!info.exists) return candidate;
  }
  return null;
}

/** The state of one operation dialog. */
export interface PathOperationState {
  preview: PathOperationPreview | null;
  busy: boolean;
  error: string | null;
  /** A free name to offer after a 409. */
  suggestion: string | null;
}

const IDLE: PathOperationState = {
  preview: null,
  busy: false,
  error: null,
  suggestion: null,
};

/**
 * Review and run one operation on `source`.
 *
 * @param operation - The operation.
 * @param source - The entry's browse path (no leading slash).
 * @returns The state, `review`, `confirm` (resolves true when done) and
 *   `reset` (inputs changed: drop the preview).
 */
export function usePathOperation(operation: PathOperation, source: string) {
  const [state, setState] = useState<PathOperationState>(IDLE);

  const fail = useCallback(
    async (error: unknown, target: OperationTarget) => {
      const conflict = isServerError(error) && error.status === 409;
      const folder = operation === 'rename' ? parentOf(source) : target.folder;
      const suggestion = conflict
        ? await firstFreeName(folder, target.name).catch(() => null)
        : null;
      setState({
        ...IDLE,
        error: errorMessage(error, `${operation} failed.`),
        suggestion,
      });
    },
    [operation, source],
  );

  const review = useCallback(
    async (target: OperationTarget) => {
      setState({ ...IDLE, busy: true });
      try {
        const preview = await callOperation(operation, source, target, {
          dryRun: true,
        });
        if ('dryRun' in preview) setState({ ...IDLE, preview });
      } catch (error) {
        await fail(error, target);
      }
    },
    [fail, operation, source],
  );

  const confirm = useCallback(
    async (target: OperationTarget): Promise<boolean> => {
      setState((s) => ({ ...s, busy: true, error: null }));
      try {
        await callOperation(operation, source, target, {
          userConfirmed: true,
        });
        setState(IDLE);
        return true;
      } catch (error) {
        await fail(error, target);
        return false;
      }
    },
    [fail, operation, source],
  );

  const reset = useCallback(() => {
    setState(IDLE);
  }, []);

  return { ...state, review, confirm, reset };
}
